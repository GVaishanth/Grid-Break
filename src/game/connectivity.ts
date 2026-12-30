// Origin reachability and offline detection (M5; spec section 3).
//
// Decision D3: HTTP 407, 502, 503 and 504 count as unreachable. Other HTTP responses count as
// reachable. A network error or a timeout counts as a failure.
// Decision D4: failure-driven only. No timer runs while the app is online.
//
// The state machine is pure: timers, probes and events are injected, so it can be tested with
// fake time. Nothing is stored and no user data is sent.

export type ConnectivityState = 'online' | 'suspect' | 'offline';

export type ProbeResult =
  | { kind: 'response'; status: number }
  | { kind: 'network-error' }
  | { kind: 'timeout' };

export const UNREACHABLE_HTTP_STATUSES: ReadonlySet<number> = new Set([407, 502, 503, 504]);
export const SUSPECT_RETRY_MS = 5_000;
export const PROBE_TIMEOUT_MS = 8_000;
export const FAILURE_DEBOUNCE_MS = 2_000;
export const BACKOFF_MS: readonly number[] = [5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000];

export function classifyProbe(result: ProbeResult): 'reachable' | 'unreachable' {
  if (result.kind === 'response') {
    return UNREACHABLE_HTTP_STATUSES.has(result.status) ? 'unreachable' : 'reachable';
  }
  return 'unreachable';
}

export interface ConnectivityDeps {
  now: () => number;
  setTimer: (callback: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
  probe: (url: string, signal: AbortSignal) => Promise<ProbeResult>;
  probeUrl: () => string;
  createAbortController: () => AbortController;
  onChange: (state: ConnectivityState) => void;
}

export interface ConnectivityMonitor {
  state(): ConnectivityState;
  start(initiallyOnline: boolean): void;
  stop(): void;
  onOffline(): void;
  onOnline(): void;
  onVisibilityChange(visible: boolean): void;
  onPageShow(persisted: boolean): void;
  onNetState(ok: boolean): void;
}

interface InFlight {
  generation: number;
  controller: AbortController;
  timeout: unknown;
  timedOut: boolean;
}

export function createConnectivityMonitor(deps: ConnectivityDeps): ConnectivityMonitor {
  let state: ConnectivityState = 'online';
  let generation = 0;
  let backoffIndex = 0;
  let lastFailureAt = Number.NEGATIVE_INFINITY;
  let paused = false;
  let stopped = false;
  let timer: unknown = null;
  let inFlight: InFlight | null = null;

  function setState(next: ConnectivityState): void {
    if (next !== state) {
      state = next;
      deps.onChange(next);
    }
  }

  function clearScheduled(): void {
    if (timer !== null) {
      deps.clearTimer(timer);
      timer = null;
    }
  }

  function abortInFlight(): void {
    if (inFlight) {
      deps.clearTimer(inFlight.timeout);
      inFlight.controller.abort();
      inFlight = null;
    }
  }

  function schedule(ms: number): void {
    clearScheduled();
    timer = deps.setTimer(() => {
      timer = null;
      probe(false);
    }, ms);
  }

  // Backoff: 5, 10, 20, 40, 80, 160, 300 seconds, then 300 seconds for every later step.
  function nextBackoffMs(): number {
    const ms = BACKOFF_MS[Math.min(backoffIndex, BACKOFF_MS.length - 1)];
    backoffIndex += 1;
    return ms;
  }

  function probe(forced: boolean): void {
    if (stopped || paused) return;
    if (inFlight) {
      if (!forced) return; // single in-flight probe
      abortInFlight(); // a newer event supersedes the running probe
    }
    generation += 1;
    const entry: InFlight = {
      generation,
      controller: deps.createAbortController(),
      timeout: null,
      timedOut: false,
    };
    entry.timeout = deps.setTimer(() => {
      entry.timedOut = true;
      entry.controller.abort();
    }, PROBE_TIMEOUT_MS);
    inFlight = entry;
    deps
      .probe(deps.probeUrl(), entry.controller.signal)
      .catch((): ProbeResult => ({ kind: 'network-error' }))
      .then((result) => {
        // Superseded or stopped probes are ignored (generation check).
        if (inFlight === null || inFlight.generation !== entry.generation) return;
        deps.clearTimer(entry.timeout);
        inFlight = null;
        applyProbe(entry.timedOut ? { kind: 'timeout' } : result);
      });
  }

  function applyProbe(result: ProbeResult): void {
    if (classifyProbe(result) === 'reachable') onReachable();
    else onFailure();
  }

  function onReachable(): void {
    backoffIndex = 0;
    clearScheduled();
    setState('online');
  }

  function ensureRetry(): void {
    if (state === 'online' || stopped || paused) return;
    if (timer === null && inFlight === null) {
      schedule(state === 'suspect' ? SUSPECT_RETRY_MS : nextBackoffMs());
    }
  }

  // One counted failure per debounce window, whatever its source (probe or service worker).
  function onFailure(): void {
    const at = deps.now();
    if (at - lastFailureAt < FAILURE_DEBOUNCE_MS) {
      ensureRetry();
      return;
    }
    lastFailureAt = at;
    if (state === 'online') {
      setState('suspect');
      backoffIndex = 0;
      schedule(SUSPECT_RETRY_MS);
    } else if (state === 'suspect') {
      setState('offline');
      backoffIndex = 0;
      schedule(nextBackoffMs());
    } else {
      schedule(nextBackoffMs());
    }
  }

  return {
    state: () => state,

    start(initiallyOnline: boolean): void {
      stopped = false;
      if (!initiallyOnline) {
        setState('offline');
        backoffIndex = 0;
        probe(true);
      }
    },

    stop(): void {
      stopped = true;
      clearScheduled();
      abortInFlight();
    },

    onOffline(): void {
      if (stopped) return;
      setState('offline');
      backoffIndex = 0;
      probe(true);
    },

    onOnline(): void {
      if (stopped) return;
      // The event alone is not trusted: the state changes only when a probe succeeds.
      probe(true);
    },

    onVisibilityChange(visible: boolean): void {
      if (stopped) return;
      if (!visible) {
        paused = true;
        clearScheduled();
        abortInFlight();
        return;
      }
      paused = false;
      if (state !== 'online') probe(true);
    },

    onPageShow(persisted: boolean): void {
      if (stopped) return;
      if (persisted || state !== 'online') probe(true);
    },

    onNetState(ok: boolean): void {
      if (stopped) return;
      if (ok) {
        if (state === 'suspect') onReachable();
      } else {
        onFailure();
      }
    },
  };
}

// Browser wiring: a same-origin probe, never cached (the service worker also bypasses it).
export function createBrowserConnectivity(onChange: (state: ConnectivityState) => void): ConnectivityMonitor {
  return createConnectivityMonitor({
    now: () => Date.now(),
    setTimer: (callback, ms) => window.setTimeout(callback, ms),
    clearTimer: (handle) => window.clearTimeout(handle as number),
    probe: async (url, signal) => {
      try {
        const response = await fetch(url, { method: 'GET', cache: 'no-store', signal });
        await response.body?.cancel();
        return { kind: 'response', status: response.status };
      } catch {
        return { kind: 'network-error' };
      }
    },
    probeUrl: () => `./site.webmanifest?_gbprobe=${Math.random().toString(36).slice(2)}-${Date.now()}`,
    createAbortController: () => new AbortController(),
    onChange,
  });
}
