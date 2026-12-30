import { describe, expect, it } from 'vitest';
import swTemplateRaw from '../pwa/sw-template.js?raw';
import {
  BACKOFF_MS,
  FAILURE_DEBOUNCE_MS,
  PROBE_TIMEOUT_MS,
  SUSPECT_RETRY_MS,
  classifyProbe,
  createConnectivityMonitor,
  UNREACHABLE_HTTP_STATUSES,
  type ConnectivityDeps,
  type ConnectivityState,
  type ProbeResult,
} from './connectivity';

// Fake time, timers and probes. Each probe resolves only when the test says so, or when its
// signal is aborted (as a real fetch does).
function harness() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; id: number; callback: () => void }>();
  const probes: { url: string; signal: AbortSignal; resolve: (r: ProbeResult) => void; at: number }[] = [];
  const states: ConnectivityState[] = [];

  const deps: ConnectivityDeps = {
    now: () => now,
    setTimer: (callback, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, id, callback });
      return id;
    },
    clearTimer: (handle) => {
      timers.delete(handle as number);
    },
    probe: (url, signal) =>
      new Promise<ProbeResult>((resolve) => {
        probes.push({ url, signal, resolve, at: now });
        signal.addEventListener('abort', () => resolve({ kind: 'network-error' }));
      }),
    probeUrl: () => `./site.webmanifest?_gbprobe=${probes.length}`,
    createAbortController: () => new AbortController(),
    onChange: (state) => states.push(state),
  };

  function advance(ms: number) {
    const end = now + ms;
    for (;;) {
      const due = [...timers.values()]
        .filter((t) => t.at <= end)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      now = due.at;
      timers.delete(due.id);
      due.callback();
    }
    now = end;
  }

  async function settle() {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  }

  const OK: ProbeResult = { kind: 'response', status: 200 };
  const FAIL: ProbeResult = { kind: 'network-error' };

  return { deps, timers, probes, states, advance, settle, OK, FAIL, now: () => now };
}

describe('classification (decision D3)', () => {
  it('counts 407, 502, 503 and 504 as unreachable', () => {
    for (const status of [407, 502, 503, 504]) {
      expect(classifyProbe({ kind: 'response', status })).toBe('unreachable');
    }
    expect([...UNREACHABLE_HTTP_STATUSES].sort()).toEqual([407, 502, 503, 504]);
  });

  it('counts other HTTP responses as reachable, including 4xx and 5xx', () => {
    for (const status of [200, 204, 301, 404, 401, 403, 500]) {
      expect(classifyProbe({ kind: 'response', status })).toBe('reachable');
    }
  });

  it('counts network errors and timeouts as failures', () => {
    expect(classifyProbe({ kind: 'network-error' })).toBe('unreachable');
    expect(classifyProbe({ kind: 'timeout' })).toBe('unreachable');
  });
});

describe('connectivity state machine (spec 3.1, decision D4)', () => {
  it('starts online and schedules nothing while online (no passive probing)', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    h.advance(10 * 60_000);
    expect(monitor.state()).toBe('online');
    expect(h.probes.length).toBe(0);
    expect(h.timers.size).toBe(0);
  });

  it('one failure makes the app suspect; the next probe runs after 5 s', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onNetState(false);
    expect(monitor.state()).toBe('suspect');
    h.advance(SUSPECT_RETRY_MS - 1);
    expect(h.probes.length).toBe(0);
    h.advance(1);
    expect(h.probes.length).toBe(1);
    h.probes[0].resolve(h.OK);
    await h.settle();
    expect(monitor.state()).toBe('online');
    expect(h.timers.size).toBe(0);
  });

  it('a second counted failure while suspect makes the app offline', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onNetState(false);
    h.advance(FAILURE_DEBOUNCE_MS + 1);
    monitor.onNetState(false);
    expect(monitor.state()).toBe('offline');
  });

  it('probe backoff while offline is exactly 5, 10, 20, 40, 80, 160, 300, 300 seconds', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onNetState(false);
    h.advance(FAILURE_DEBOUNCE_MS + 1);
    monitor.onNetState(false); // offline; first backoff step is 5 s
    const offlineAt = h.now();
    const gaps: number[] = [];
    let last = offlineAt;
    for (let step = 0; step < 8; step++) {
      h.advance(BACKOFF_MS[Math.min(step, BACKOFF_MS.length - 1)]);
      await h.settle();
      expect(h.probes.length).toBe(step + 1);
      gaps.push(h.probes[step].at - last);
      last = h.probes[step].at;
      h.probes[step].resolve(h.FAIL);
      await h.settle();
    }
    expect(gaps).toEqual([5_000, 10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000]);
    expect(monitor.state()).toBe('offline');
  });

  it('a successful probe while offline returns the app online', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onOffline();
    expect(monitor.state()).toBe('offline');
    h.probes[0].resolve(h.OK);
    await h.settle();
    expect(monitor.state()).toBe('online');
  });

  it('an offline event is not trusted when a probe succeeds (E6)', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onOffline();
    expect(h.probes.length).toBe(1); // probed immediately
    h.probes[0].resolve(h.OK);
    await h.settle();
    expect(monitor.state()).toBe('online');
  });

  it('an online event does not change state until a probe succeeds', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onOffline();
    h.probes[0].resolve(h.FAIL);
    await h.settle();
    expect(monitor.state()).toBe('offline');
    monitor.onOnline();
    expect(monitor.state()).toBe('offline');
    expect(h.probes.length).toBe(2);
    h.probes[1].resolve(h.FAIL);
    await h.settle();
    expect(monitor.state()).toBe('offline');
    monitor.onOnline();
    h.probes[2].resolve(h.OK);
    await h.settle();
    expect(monitor.state()).toBe('online');
  });

  it('starting while the browser reports offline begins in the offline state and probes now', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(false);
    expect(monitor.state()).toBe('offline');
    expect(h.probes.length).toBe(1);
  });
});

describe('debounce, generation and timeouts', () => {
  it('counts at most one failure per debounce window', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onNetState(false);
    monitor.onNetState(false);
    monitor.onNetState(false);
    expect(monitor.state()).toBe('suspect');
    h.advance(FAILURE_DEBOUNCE_MS + 1);
    monitor.onNetState(false);
    expect(monitor.state()).toBe('offline');
  });

  it('ignores the result of a probe superseded by a newer event (E4)', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onOnline(); // probe A
    monitor.onOffline(); // supersedes A; probe B
    expect(h.probes.length).toBe(2);
    expect(h.probes[0].signal.aborted).toBe(true);
    h.probes[0].resolve(h.OK); // stale success must not restore the online state
    await h.settle();
    expect(monitor.state()).toBe('offline');
    h.probes[1].resolve(h.FAIL);
    await h.settle();
    expect(monitor.state()).toBe('offline');
  });

  it('a probe that never answers is aborted after 8 s and counts as a failure', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onOnline(); // online app, forced probe that hangs
    h.advance(PROBE_TIMEOUT_MS - 1);
    await h.settle();
    expect(h.probes[0].signal.aborted).toBe(false);
    h.advance(1);
    await h.settle();
    expect(h.probes[0].signal.aborted).toBe(true);
    expect(monitor.state()).toBe('suspect');
  });

  it('keeps one probe in flight at a time', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onOffline();
    monitor.onNetState(false); // within the debounce window, must not start another probe
    monitor.onNetState(false);
    expect(h.probes.length).toBe(1);
  });
});

describe('hidden tabs, page show and stop', () => {
  it('pauses probing while hidden and probes on return if suspect or offline', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onOffline();
    h.probes[0].resolve(h.FAIL);
    await h.settle();
    monitor.onVisibilityChange(false);
    h.advance(10 * 60_000);
    expect(h.probes.length).toBe(1);
    expect(monitor.state()).toBe('offline');
    monitor.onVisibilityChange(true);
    expect(h.probes.length).toBe(2);
  });

  it('does not probe on becoming visible while online', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onVisibilityChange(false);
    monitor.onVisibilityChange(true);
    expect(h.probes.length).toBe(0);
  });

  it('re-evaluates on pageshow after a restore from the back-forward cache', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onPageShow(false);
    expect(h.probes.length).toBe(0);
    monitor.onPageShow(true);
    expect(h.probes.length).toBe(1);
  });

  it('a service-worker success returns a suspect app to online and clears its timers', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onNetState(false);
    monitor.onNetState(true);
    expect(monitor.state()).toBe('online');
    expect(h.timers.size).toBe(0);
  });

  it('a service-worker success does not end the offline state by itself', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(false);
    monitor.onNetState(true);
    expect(monitor.state()).toBe('offline');
  });

  it('stop clears timers and ignores later probe results', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(false);
    monitor.stop();
    expect(h.timers.size).toBe(0);
    h.probes[0].resolve(h.OK);
    await h.settle();
    expect(monitor.state()).toBe('offline');
  });

  it('backoff restarts from 5 s after a recovery', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(true);
    monitor.onOffline();
    h.advance(0);
    h.probes[0].resolve(h.FAIL);
    await h.settle();
    h.advance(5_000); // probe 2
    h.probes[1].resolve(h.FAIL);
    await h.settle();
    h.advance(10_000); // probe 3
    h.probes[2].resolve(h.OK);
    await h.settle();
    expect(monitor.state()).toBe('online');
    monitor.onNetState(false);
    h.advance(FAILURE_DEBOUNCE_MS + 1);
    monitor.onNetState(false); // offline again
    const before = h.probes.length;
    h.advance(5_000);
    expect(h.probes.length).toBe(before + 1);
  });
});

describe('probes and the worker stay consistent', () => {
  it('probes are relative to the app base and carry a unique query', async () => {
    const h = harness();
    const monitor = createConnectivityMonitor(h.deps);
    monitor.start(false);
    expect(h.probes[0].url.startsWith('./site.webmanifest?_gbprobe=')).toBe(true);
  });

  it('the service worker uses the same unreachable status list as the page (D3)', () => {
    const match = swTemplateRaw.match(/const UNREACHABLE_HTTP_STATUSES = new Set\(\[([^\]]+)\]\)/);
    expect(match).not.toBeNull();
    const workerStatuses = match![1].split(',').map((s) => Number(s.trim())).sort((a, b) => a - b);
    expect(workerStatuses).toEqual([...UNREACHABLE_HTTP_STATUSES].sort((a, b) => a - b));
  });

  it('the service worker reports network state to window clients only and carries no user data', () => {
    expect(swTemplateRaw).toContain("self.clients.matchAll({ type: 'window', includeUncontrolled: true })");
    expect(swTemplateRaw).toContain("client.postMessage({ type: 'NET_STATE', ok })");
  });
});
