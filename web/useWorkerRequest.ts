import { useEffect, useRef, useState } from "react";
import { ODDS_DEBOUNCE_MS, ODDS_WORKER_FILE } from "./config";

interface UseWorkerRequestOptions<TState, TReq, TRes> {
  enabled: boolean;
  ready: boolean;
  inputKey: string;
  initialState: TState;
  buildRequest: (id: number) => TReq;
  markIdle: (state: TState) => TState;
  markCalculating: (state: TState) => TState;
  applyResponse: (state: TState, response: TRes, latestId: number) => TState;
  onError: (state: TState, message: string) => TState;
}

/**
 * Shared debounced Web Worker hook for `useOdds` and `useRaceForecast`.
 * Keeps the worker alive while enabled, applies only the newest response, and retains previous data on update/error.
 */
export function useWorkerRequest<TState, TReq, TRes>({
  enabled,
  ready,
  inputKey,
  initialState,
  buildRequest,
  markIdle,
  markCalculating,
  applyResponse,
  onError,
}: UseWorkerRequestOptions<TState, TReq, TRes>): TState {
  const [state, setState] = useState<TState>(initialState);
  const latestIdRef = useRef(0);
  const workerRef = useRef<Worker | null>(null);
  const callbacksRef = useRef({ buildRequest, markIdle, markCalculating, applyResponse, onError });
  callbacksRef.current = { buildRequest, markIdle, markCalculating, applyResponse, onError };

  useEffect(() => {
    if (!enabled) return;
    let worker: Worker;
    try {
      worker = new Worker(new URL(ODDS_WORKER_FILE, import.meta.url), { type: "module" });
    } catch {
      setState((s) => callbacksRef.current.onError(s, "This browser could not start the background calculation."));
      return;
    }
    worker.onmessage = (event: MessageEvent<TRes>) => {
      setState((s) => callbacksRef.current.applyResponse(s, event.data, latestIdRef.current));
    };
    worker.onerror = () => {
      setState((s) => callbacksRef.current.onError(s, "The background calculation stopped unexpectedly."));
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
      latestIdRef.current++;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !ready) {
      latestIdRef.current++;
      setState((s) => callbacksRef.current.markIdle(s));
      return;
    }
    const id = ++latestIdRef.current;
    setState((s) => callbacksRef.current.markCalculating(s));
    const timer = setTimeout(() => {
      workerRef.current?.postMessage(callbacksRef.current.buildRequest(id));
    }, ODDS_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, ready, inputKey]);

  return state;
}
