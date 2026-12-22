import { useMemo } from "react";
import type { OddsParams, Scenario, SeasonState } from "../engine";
import { useWorkerRequest } from "./useWorkerRequest";
import {
  applyOddsResponse,
  failOdds,
  initialOddsState,
  markRequestCalculating,
  markRequestIdle,
  type OddsRequest,
  type OddsResponse,
  type OddsState,
} from "./viewModel/oddsRequests";

export interface UseOddsInput {
  state: SeasonState | null;
  scenario?: Scenario;
  params?: Partial<OddsParams>;
  /** Set to false while the "Likely?" panel is not shown, so nothing is calculated for nothing. */
  enabled?: boolean;
}

/**
 * The championship odds for a season and a scenario, calculated in a Web Worker.
 * Only the answer to the newest request is used; previous results stay dimmed while updating or on error.
 */
export function useOdds({ state, scenario, params, enabled = true }: UseOddsInput): OddsState {
  const inputKey = useMemo(() => JSON.stringify([state, scenario ?? null, params ?? null]), [state, scenario, params]);
  return useWorkerRequest<OddsState, OddsRequest, OddsResponse>({
    enabled,
    ready: state !== null,
    inputKey,
    initialState: initialOddsState,
    buildRequest: (id) => ({ id, state: state!, scenario, params }),
    markIdle: (s) => markRequestIdle(s, { errorKind: null }),
    markCalculating: (s) => markRequestCalculating(s, { errorKind: null }),
    applyResponse: applyOddsResponse,
    onError: (s, msg) => failOdds(s, msg, "failed"),
  });
}
