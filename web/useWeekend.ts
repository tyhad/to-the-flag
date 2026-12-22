import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  pickDefaultPracticeSession,
  pickDefaultRaceSession,
  pickDefaultRound,
  pickQualifyingSession,
  type PracticeResponse,
  type QualifyingResponse,
  type RaceResponse,
  type SeasonH2hResponse,
  type SeasonStandingsResponse,
  type StrategyResponse,
  type WeekendIndexResponse,
  type WeekendTab,
} from "./viewModel/weekend";

export interface AsyncState<T> {
  status: "idle" | "loading" | "ready" | "error";
  data: T | null;
  error: string | null;
  retry?: () => void;
}

const IDLE: AsyncState<never> = { status: "idle", data: null, error: null };

function useAsyncJson<T>(url: string | null, onReady?: (data: T) => void): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>(() =>
    url ? { status: "loading", data: null, error: null } : IDLE,
  );
  const [nonce, setNonce] = useState(0);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const loadedRef = useRef<{ url: string; nonce: number } | null>(null);
  const retry = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!url) return;
    if (loadedRef.current?.url === url && loadedRef.current.nonce === nonce) return;
    const controller = new AbortController();
    setState({ status: "loading", data: null, error: null });
    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as T;
      })
      .then((data) => {
        loadedRef.current = { url, nonce };
        setState({ status: "ready", data, error: null });
        onReadyRef.current?.(data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setState({ status: "error", data: null, error: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, [url, nonce]);

  return useMemo(
    () => (url ? { ...state, retry } : { ...IDLE, retry }),
    [url, state, retry],
  );
}

export function useWeekend() {
  const [season, setSeasonState] = useState<number | null>(null);
  const [roundNo, setRoundNoState] = useState<number | null>(null);
  const [tab, setTab] = useState<WeekendTab>("practice");
  const [practiceSessionKey, setPracticeSessionKey] = useState<number | null>(null);
  const [raceSessionKey, setRaceSessionKey] = useState<number | null>(null);
  const [compareStrategyOpen, setCompareStrategyOpen] = useState(false);

  const indexUrl = season !== null ? `/api/weekend?season=${season}` : "/api/weekend";
  const index = useAsyncJson<WeekendIndexResponse>(indexUrl, (data) => {
    if (season === null && data.selectedSeason !== null) {
      setSeasonState(data.selectedSeason);
    }
    const defRound = pickDefaultRound(data.rounds);
    setRoundNoState((prev) =>
      prev !== null && data.rounds.some((r) => r.round === prev) ? prev : defRound?.round ?? null,
    );
  });

  const selectedRound = useMemo(() => {
    const rounds = index.data?.rounds ?? [];
    if (roundNo === null) return pickDefaultRound(rounds);
    return rounds.find((r) => r.round === roundNo) ?? pickDefaultRound(rounds);
  }, [index.data, roundNo]);

  useEffect(() => {
    if (!selectedRound) {
      setPracticeSessionKey(null);
      setRaceSessionKey(null);
      return;
    }
    const defPractice = pickDefaultPracticeSession(selectedRound);
    setPracticeSessionKey((prev) =>
      prev !== null && selectedRound.sessions.some((s) => s.sessionKey === prev)
        ? prev
        : defPractice?.sessionKey ?? null,
    );
    const defRace = pickDefaultRaceSession(selectedRound);
    setRaceSessionKey((prev) =>
      prev !== null &&
      selectedRound.sessions.some(
        (s) => s.sessionKey === prev && (s.sessionType === "Race" || s.sessionType === "Sprint"),
      )
        ? prev
        : defRace?.sessionKey ?? null,
    );
  }, [selectedRound]);

  const qualiSession = useMemo(() => pickQualifyingSession(selectedRound), [selectedRound]);
  const gpRaceSession = useMemo(
    () => selectedRound?.sessions.find((s) => s.sessionType === "Race") ?? null,
    [selectedRound],
  );
  const activeSeason = season ?? index.data?.selectedSeason ?? null;

  const practice = useAsyncJson<PracticeResponse>(
    tab === "practice" && practiceSessionKey !== null
      ? `/api/weekend/${practiceSessionKey}/practice`
      : null,
  );
  const qualifying = useAsyncJson<QualifyingResponse>(
    tab === "qualifying" && qualiSession
      ? `/api/weekend/${qualiSession.sessionKey}/qualifying`
      : null,
  );
  const needsStrategy =
    selectedRound !== null && (tab === "strategy" || (tab === "race" && compareStrategyOpen));
  const strategy = useAsyncJson<StrategyResponse>(
    needsStrategy && selectedRound
      ? `/api/weekend/round/${selectedRound.round}/strategy?season=${selectedRound.season}`
      : null,
  );
  const race = useAsyncJson<RaceResponse>(
    tab === "race" && raceSessionKey !== null
      ? `/api/weekend/${raceSessionKey}/race`
      : null,
  );
  const needsGpRaceFetch =
    tab === "strategy" &&
    gpRaceSession !== null &&
    !(race.status === "ready" && race.data?.session.sessionKey === gpRaceSession.sessionKey);
  const gpRace = useAsyncJson<RaceResponse>(
    needsGpRaceFetch && gpRaceSession ? `/api/weekend/${gpRaceSession.sessionKey}/race` : null,
  );
  const seasonH2h = useAsyncJson<SeasonH2hResponse>(
    tab === "season" && activeSeason !== null ? `/api/weekend/season/${activeSeason}/h2h` : null,
  );
  const seasonStandings = useAsyncJson<SeasonStandingsResponse>(
    tab === "season" && activeSeason !== null
      ? `/api/weekend/season/${activeSeason}/standings`
      : null,
  );

  const setSeason = useCallback((next: number) => {
    setSeasonState(next);
    setRoundNoState(null);
    setPracticeSessionKey(null);
    setRaceSessionKey(null);
  }, []);

  const setRound = useCallback((nextRound: number) => {
    setRoundNoState(nextRound);
  }, []);

  const effectiveGpRace = useMemo(() => {
    if (!gpRaceSession) return IDLE;
    if (race.status === "ready" && race.data?.session.sessionKey === gpRaceSession.sessionKey) {
      return race;
    }
    return gpRace;
  }, [gpRaceSession, race, gpRace]);

  return {
    index,
    practice,
    qualifying,
    strategy,
    race,
    gpRace: effectiveGpRace,
    seasonH2h,
    seasonStandings,
    compareStrategyOpen,
    setCompareStrategyOpen,
    selection: {
      season,
      activeSeason,
      selectedRound,
      tab,
      practiceSessionKey,
      raceSessionKey,
      qualiSession,
    },
    setSeason,
    setRound,
    setTab,
    setPracticeSessionKey,
    setRaceSessionKey,
  };
}
