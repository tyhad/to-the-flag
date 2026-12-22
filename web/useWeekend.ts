import { useCallback, useEffect, useMemo, useState } from "react";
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
}

const IDLE: AsyncState<never> = { status: "idle", data: null, error: null };

export function useWeekend() {
  const [season, setSeasonState] = useState<number | null>(null);
  const [roundNo, setRoundNoState] = useState<number | null>(null);
  const [tab, setTab] = useState<WeekendTab>("practice");
  const [practiceSessionKey, setPracticeSessionKey] = useState<number | null>(null);
  const [raceSessionKey, setRaceSessionKey] = useState<number | null>(null);

  const [index, setIndex] = useState<AsyncState<WeekendIndexResponse>>({ status: "loading", data: null, error: null });
  const [practice, setPractice] = useState<AsyncState<PracticeResponse>>(IDLE);
  const [qualifying, setQualifying] = useState<AsyncState<QualifyingResponse>>(IDLE);
  const [strategy, setStrategy] = useState<AsyncState<StrategyResponse>>(IDLE);
  const [race, setRace] = useState<AsyncState<RaceResponse>>(IDLE);
  const [seasonH2h, setSeasonH2h] = useState<AsyncState<SeasonH2hResponse>>(IDLE);
  const [seasonStandings, setSeasonStandings] = useState<AsyncState<SeasonStandingsResponse>>(IDLE);

  useEffect(() => {
    const controller = new AbortController();
    setIndex({ status: "loading", data: null, error: null });
    const url = season !== null ? `/api/weekend?season=${season}` : "/api/weekend";
    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as WeekendIndexResponse;
      })
      .then((data) => {
        setIndex({ status: "ready", data, error: null });
        if (season === null && data.selectedSeason !== null) {
          setSeasonState(data.selectedSeason);
        }
        const defRound = pickDefaultRound(data.rounds);
        setRoundNoState((prev) =>
          prev !== null && data.rounds.some((r) => r.round === prev) ? prev : defRound?.round ?? null,
        );
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setIndex({ status: "error", data: null, error: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, [season]);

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

  // Fetch Practice data on demand.
  useEffect(() => {
    if (tab !== "practice" || practiceSessionKey === null) return;
    const controller = new AbortController();
    setPractice({ status: "loading", data: null, error: null });
    fetch(`/api/weekend/${practiceSessionKey}/practice`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as PracticeResponse;
      })
      .then((data) => setPractice({ status: "ready", data, error: null }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPractice({ status: "error", data: null, error: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, [tab, practiceSessionKey]);

  // Fetch Qualifying data on demand.
  const qualiSession = useMemo(() => pickQualifyingSession(selectedRound), [selectedRound]);
  useEffect(() => {
    if (tab !== "qualifying") return;
    if (!qualiSession) {
      setQualifying({ status: "idle", data: null, error: null });
      return;
    }
    const controller = new AbortController();
    setQualifying({ status: "loading", data: null, error: null });
    fetch(`/api/weekend/${qualiSession.sessionKey}/qualifying`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as QualifyingResponse;
      })
      .then((data) => setQualifying({ status: "ready", data, error: null }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setQualifying({ status: "error", data: null, error: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, [tab, qualiSession]);

  // Fetch Strategy data on demand.
  useEffect(() => {
    if (tab !== "strategy" || !selectedRound) return;
    const controller = new AbortController();
    setStrategy({ status: "loading", data: null, error: null });
    fetch(`/api/weekend/round/${selectedRound.round}/strategy?season=${selectedRound.season}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as StrategyResponse;
      })
      .then((data) => setStrategy({ status: "ready", data, error: null }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setStrategy({ status: "error", data: null, error: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, [tab, selectedRound]);

  // Fetch Race/Sprint analysis data on demand.
  useEffect(() => {
    if (tab !== "race") return;
    if (raceSessionKey === null) {
      setRace(IDLE);
      return;
    }
    const controller = new AbortController();
    setRace({ status: "loading", data: null, error: null });
    fetch(`/api/weekend/${raceSessionKey}/race`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as RaceResponse;
      })
      .then((data) => setRace({ status: "ready", data, error: null }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setRace({ status: "error", data: null, error: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, [tab, raceSessionKey]);

  const activeSeason = season ?? index.data?.selectedSeason ?? null;

  // Fetch Season H2H & Standings trend on demand.
  useEffect(() => {
    if (tab !== "season" || activeSeason === null) return;
    const controller = new AbortController();
    setSeasonH2h({ status: "loading", data: null, error: null });
    setSeasonStandings({ status: "loading", data: null, error: null });

    fetch(`/api/weekend/season/${activeSeason}/h2h`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as SeasonH2hResponse;
      })
      .then((data) => setSeasonH2h({ status: "ready", data, error: null }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSeasonH2h({ status: "error", data: null, error: err instanceof Error ? err.message : String(err) });
      });

    fetch(`/api/weekend/season/${activeSeason}/standings`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as SeasonStandingsResponse;
      })
      .then((data) => setSeasonStandings({ status: "ready", data, error: null }))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSeasonStandings({ status: "error", data: null, error: err instanceof Error ? err.message : String(err) });
      });

    return () => controller.abort();
  }, [tab, activeSeason]);

  const setSeason = useCallback((next: number) => {
    setSeasonState(next);
    setRoundNoState(null);
    setPracticeSessionKey(null);
    setRaceSessionKey(null);
    setSeasonH2h(IDLE);
    setSeasonStandings(IDLE);
  }, []);

  const setRound = useCallback((nextRound: number) => {
    setRoundNoState(nextRound);
  }, []);

  return {
    index,
    practice,
    qualifying,
    strategy,
    race,
    seasonH2h,
    seasonStandings,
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
