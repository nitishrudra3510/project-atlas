import { useCallback, useEffect, useState } from "react";

interface ApiState<T> {
  /** The latest successful result. It stays visible while newer data loads. */
  data: T | undefined;
  error: unknown;
  loading: boolean;
}

/**
 * Loads data whenever `key` changes and cancels superseded requests, so a slow old
 * response can never replace a newer one. `reload` resolves once fresh data has arrived.
 */
export function useApi<T>(key: string, load: (signal: AbortSignal) => Promise<T>, keepPrevious = false) {
  const [state, setState] = useState<ApiState<T> & { key: string }>({ key, data: undefined, error: null, loading: true });
  const [request, setRequest] = useState<{ count: number; done?: () => void }>({ count: 0 });

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ key, data: previous.key === key || keepPrevious ? previous.data : undefined, error: null, loading: true }));
    load(controller.signal)
      .then(
        (data) => {
          if (!controller.signal.aborted) setState({ key, data, error: null, loading: false });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setState((previous) => ({ ...previous, error, loading: false }));
        },
      )
      .finally(() => request.done?.());
    return () => controller.abort();
    // `load` is an inline closure over values that are part of `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, request]);

  const reload = useCallback(() => new Promise<void>((done) => setRequest((previous) => ({ count: previous.count + 1, done }))), []);
  // Until the effect for a new key has run, do not show the previous key's result as current.
  const stale = state.key !== key;
  return {
    data: stale && !keepPrevious ? undefined : state.data,
    error: stale ? null : state.error,
    loading: stale || state.loading,
    reload,
  };
}
