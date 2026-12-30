import { describe, expect, it } from 'vitest';
import { createUpdateFlow, type UpdateFlowPorts } from './updateFlow';

// A page's view of the service worker: one registration, one controller, and the workers the
// test creates. Worker objects are compared by identity, as in the browser.
function page() {
  const sent: ServiceWorker[] = [];
  let reloads = 0;
  let banners = 0;
  const state = {
    registration: { waiting: null as ServiceWorker | null, installing: null as ServiceWorker | null },
    controller: null as ServiceWorker | null,
  };
  const ports: UpdateFlowPorts = {
    postSkipWaiting: (worker) => {
      sent.push(worker);
    },
    getRegistration: async () => state.registration as unknown as ServiceWorkerRegistration,
    getController: () => state.controller,
    clearBanner: () => {
      banners += 1;
    },
    reload: () => {
      reloads += 1;
    },
  };
  const flow = createUpdateFlow(ports);
  const worker = (name: string) => ({ name }) as unknown as ServiceWorker;
  const flush = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  // Another worker waits; this page's registration reports it.
  const offer = (w: ServiceWorker) => {
    state.registration.waiting = w;
  };
  // A waiting worker activates: it becomes the controller, and the registration drops it.
  const activate = async (w: ServiceWorker) => {
    if (state.registration.waiting === w) state.registration.waiting = null;
    state.controller = w;
    flow.onControllerChange();
    await flush();
  };
  return {
    flow,
    sent,
    offer,
    activate,
    flush,
    worker,
    state,
    get reloads() {
      return reloads;
    },
    get banners() {
      return banners;
    },
  };
}

describe('accepting an update', () => {
  it('sends SKIP_WAITING once to the waiting worker and accepts it', () => {
    const p = page();
    const w2 = p.worker('v2');
    p.offer(w2);
    expect(p.flow.accept(p.state.registration as unknown as ServiceWorkerRegistration)).toBe(true);
    expect(p.sent).toEqual([w2]);
  });

  it('a stale click with no waiting worker sends nothing and reports nothing to accept', () => {
    const p = page();
    expect(p.flow.accept(p.state.registration as unknown as ServiceWorkerRegistration)).toBe(false);
    expect(p.sent).toEqual([]);
  });

  it('rapid repeated clicks on the same update send SKIP_WAITING once (double click, requirement 5)', async () => {
    const p = page();
    const w2 = p.worker('v2');
    p.offer(w2);
    const reg = p.state.registration as unknown as ServiceWorkerRegistration;
    for (let i = 0; i < 5; i++) expect(p.flow.accept(reg)).toBe(true);
    expect(p.sent).toEqual([w2]);
    await p.activate(w2);
    expect(p.reloads).toBe(1);
  });
});

describe('reloading after an accepted update', () => {
  it('reloads exactly once when the accepted worker becomes the controller', async () => {
    const p = page();
    const w2 = p.worker('v2');
    p.offer(w2);
    p.flow.accept(p.state.registration as unknown as ServiceWorkerRegistration);
    await p.activate(w2);
    expect(p.reloads).toBe(1);
  });

  it('a second controllerchange for the same activation does not reload again', async () => {
    const p = page();
    const w2 = p.worker('v2');
    p.offer(w2);
    p.flow.accept(p.state.registration as unknown as ServiceWorkerRegistration);
    await p.activate(w2);
    p.flow.onControllerChange();
    await p.flush();
    expect(p.reloads).toBe(1);
  });

  it('a tab that did not accept an update never reloads for another tab activating it (requirement 3)', async () => {
    const p = page();
    const w2 = p.worker('v2');
    p.offer(w2);
    await p.activate(w2); // another tab accepted and activated it
    expect(p.reloads).toBe(0);
    expect(p.banners).toBe(1); // the stale banner is removed
  });
});

describe('the exact race between tabs (requirements 2, 4, 8)', () => {
  it('tab B accepts just before tab A activates the same update: B reloads once, A reloads once', async () => {
    // Both tabs are offered v2. A accepts; B accepts in the same window, before activation.
    const a = page();
    const b = page();
    const w2 = a.worker('v2');
    a.offer(w2);
    b.offer(w2);
    a.flow.accept(a.state.registration as unknown as ServiceWorkerRegistration);
    expect(b.flow.accept(b.state.registration as unknown as ServiceWorkerRegistration)).toBe(true);
    await a.activate(w2);
    await b.activate(w2);
    expect(a.reloads).toBe(1);
    expect(b.reloads).toBe(1);
  });

  it('tab B clicks after the activation already happened: nothing is sent and nothing reloads', async () => {
    // A accepted and the update activated. B's banner had not yet been cleared when B was clicked.
    const a = page();
    const b = page();
    const w2 = a.worker('v2');
    a.offer(w2);
    b.offer(w2);
    a.flow.accept(a.state.registration as unknown as ServiceWorkerRegistration);
    await b.activate(w2); // B's controllerchange arrives first
    expect(b.flow.accept(b.state.registration as unknown as ServiceWorkerRegistration)).toBe(false);
    expect(b.sent).toEqual([]);
    await a.activate(w2);
    expect(a.reloads).toBe(1);
    expect(b.reloads).toBe(0);
  });

  it('a tab that accepted v2 does not reload when another tab activates the replacement v3 instead', async () => {
    // Identity rule: this tab reloads only for the worker it accepted (v2). v2 was replaced by v3
    // before it activated, and another tab activated v3. This page did not accept v3.
    const p = page();
    const w2 = p.worker('v2');
    const w3 = p.worker('v3');
    p.offer(w2);
    p.flow.accept(p.state.registration as unknown as ServiceWorkerRegistration);
    p.offer(w3);
    await p.activate(w3);
    expect(p.reloads).toBe(0);
  });

  it('a stale accept cannot arm a reload for a later update (requirement 8)', async () => {
    const b = page();
    const w2 = b.worker('v2');
    b.offer(w2);
    await b.activate(w2); // updated elsewhere; B's click is now stale
    expect(b.flow.accept(b.state.registration as unknown as ServiceWorkerRegistration)).toBe(false);
    // Later update v3 is accepted in another tab: this tab must stay on its page.
    const w3 = b.worker('v3');
    b.offer(w3);
    await b.activate(w3);
    expect(b.reloads).toBe(0);
  });
});

describe('later updates and failed installs (requirements 6, 7)', () => {
  it('a failed install does not remove a valid waiting update: it can still be accepted', async () => {
    const p = page();
    const w2 = p.worker('v2');
    const broken = p.worker('broken');
    p.offer(w2);
    p.state.registration.installing = broken; // a newer, broken version is installing...
    p.state.registration.installing = null; // ...and fails, so it is discarded
    expect(p.state.registration.waiting).toBe(w2);
    expect(p.flow.accept(p.state.registration as unknown as ServiceWorkerRegistration)).toBe(true);
    await p.activate(w2);
    expect(p.reloads).toBe(1);
  });

  it('a newer valid update that replaces the waiting one is accepted instead of the old one', async () => {
    const p = page();
    const w2 = p.worker('v2');
    const w3 = p.worker('v3');
    p.offer(w2);
    p.flow.accept(p.state.registration as unknown as ServiceWorkerRegistration); // accepted v2...
    p.offer(w3); // ...but v3 replaces it before v2 activates
    expect(p.flow.accept(p.state.registration as unknown as ServiceWorkerRegistration)).toBe(true);
    expect(p.sent).toEqual([w2, w3]);
    await p.activate(w3);
    expect(p.reloads).toBe(1);
  });

  it('a later update in a tab that never accepted earlier reloads that tab once', async () => {
    const p = page();
    const w2 = p.worker('v2');
    p.offer(w2);
    await p.activate(w2); // another tab accepted v2
    const w3 = p.worker('v3');
    p.offer(w3);
    p.flow.accept(p.state.registration as unknown as ServiceWorkerRegistration);
    await p.activate(w3);
    expect(p.reloads).toBe(1);
  });
});
