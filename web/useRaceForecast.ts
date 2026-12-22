import { useMemo } from "react";
import type { OddsParams, SeasonState } from "../engine";
import { useWorkerRequest } from "./useWorkerRequest";
import {
  applyForecastResponse,
  failForecast,
  initialForecastState,
  type ForecastRequest,
  type ForecastResponse,
  type ForecastState,
} from "./viewModel/forecastRequests";
import { markRequestCalculating, markRequestIdle } from "./viewModel/oddsRequests";

export interface UseRaceForecastInput {
  state: SeasonState | null;
  params?: Partial<OddsParams>;
  /** Set to false while the "Race" tab is not shown (or there is no grid), so nothing is calculated for nothing. */
  enabled?: boolean;
}

/**
 * The forecast of the next race, calculated in a Web Worker: same worker file, debounce, and
 * "newest answer only" rule as `useOdds`.
 */
export function useRaceForecast({ state, params, enabled = true }: UseRaceForecastInput): ForecastState {
  const inputKey = useMemo(() => JSON.stringify([state, params ?? null]), [state, params]);
  return useWorkerRequest<ForecastState, ForecastRequest, ForecastResponse>({
    enabled,
    ready: state !== null,
    inputKey,
    initialState: initialForecastState,
    buildRequest: (id) => ({ id, kind: "forecast", state: state!, params }),
    markIdle: markRequestIdle,
    markCalculating: markRequestCalculating,
    applyResponse: applyForecastResponse,
    onError: failForecast,
  });
}
