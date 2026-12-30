import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker, refreshServiceWorkerScript, resolveServiceWorkerScriptUrl } from './pwa';

const BASE = 'https://example.test/Grid-Break/index.html';
const SCRIPT = 'https://example.test/Grid-Break/sw.js';
const REFRESH_INIT = { cache: 'reload', mode: 'same-origin', credentials: 'same-origin' };

function makeResponse(status: number): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(0)),
  } as unknown as Response;
}

function makeRegistration() {
  const reg = {
    waiting: null,
    installing: null,
    update: vi.fn(async () => reg),
    unregister: vi.fn(async () => true),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  return reg;
}

function makeContainer(reg: ReturnType<typeof makeRegistration>) {
  return {
    controller: {},
    register: vi.fn().mockResolvedValue(reg),
  } as unknown as ServiceWorkerContainer;
}

function installCacheSpy() {
  const del = vi.fn(async () => true);
  const cachesMock = { delete: del, keys: vi.fn(async () => []), open: vi.fn(), has: vi.fn() };
  vi.stubGlobal('caches', cachesMock);
  return { del, cachesMock };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('F-5 — script refresh before the explicit update check', () => {
  it('refreshes the resolved script URL with cache reload, then runs the update check', async () => {
    const reg = makeRegistration();
    const fetchFn = vi.fn().mockResolvedValue(makeResponse(200));
    const handle = await registerServiceWorker({ onUpdateAvailable: vi.fn() }, makeContainer(reg), './sw.js', {
      fetch: fetchFn,
      baseUrl: BASE,
    });
    await handle?.updateCheck;

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(SCRIPT, REFRESH_INIT);
    expect(reg.update).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.invocationCallOrder[0]).toBeLessThan(reg.update.mock.invocationCallOrder[0]);
  });

  it('resolves the worker script URL the same way register() does', () => {
    expect(resolveServiceWorkerScriptUrl('./sw.js', BASE)?.href).toBe(SCRIPT);
    expect(resolveServiceWorkerScriptUrl('/Grid-Break/sw.js', BASE)?.href).toBe(SCRIPT);
    expect(resolveServiceWorkerScriptUrl('./sw.js', 'https://example.test/Grid-Break/')?.href).toBe(SCRIPT);
    expect(resolveServiceWorkerScriptUrl('./sw.js', undefined)).toBeNull();
    expect(resolveServiceWorkerScriptUrl('http://[bad', BASE)).toBeNull();
  });

  it('requests the same-origin resolved URL and keeps register() called with the original swUrl', async () => {
    const reg = makeRegistration();
    const container = makeContainer(reg);
    const fetchFn = vi.fn().mockResolvedValue(makeResponse(200));
    const handle = await registerServiceWorker({ onUpdateAvailable: vi.fn() }, container, './sw.js', {
      fetch: fetchFn,
      baseUrl: BASE,
    });
    await handle?.updateCheck;

    expect(container.register).toHaveBeenCalledWith('./sw.js');
    expect(fetchFn.mock.calls[0][0]).toBe(SCRIPT);
  });

  it('does not refresh or update a cross-origin script URL', async () => {
    const reg = makeRegistration();
    const fetchFn = vi.fn().mockResolvedValue(makeResponse(200));
    const handle = await registerServiceWorker({ onUpdateAvailable: vi.fn() }, makeContainer(reg), 'https://cdn.example.org/sw.js', {
      fetch: fetchFn,
      baseUrl: BASE,
    });
    await handle?.updateCheck;

    expect(fetchFn).not.toHaveBeenCalled();
    expect(reg.update).not.toHaveBeenCalled();
  });

  it('skips the refresh entirely without a document base (non-browser environments)', async () => {
    const reg = makeRegistration();
    const fetchFn = vi.fn().mockResolvedValue(makeResponse(200));
    const handle = await registerServiceWorker({ onUpdateAvailable: vi.fn() }, makeContainer(reg), './sw.js', {
      fetch: fetchFn,
    });
    await handle?.updateCheck;

    expect(fetchFn).not.toHaveBeenCalled();
    expect(reg.update).not.toHaveBeenCalled();
  });

  it('keeps the current worker when the refresh fails offline: no update, no unregister, no Cache Storage deletion', async () => {
    const reg = makeRegistration();
    const { del } = installCacheSpy();
    const onUpdateAvailable = vi.fn();
    const fetchFn = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const handle = await registerServiceWorker({ onUpdateAvailable }, makeContainer(reg), './sw.js', {
      fetch: fetchFn,
      baseUrl: BASE,
    });

    await expect(handle?.updateCheck).resolves.toBeUndefined();
    expect(reg.update).not.toHaveBeenCalled();
    expect(reg.unregister).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
    expect(onUpdateAvailable).not.toHaveBeenCalled();
  });

  it('does not run the update check when the refresh returns an HTTP error', async () => {
    for (const status of [404, 500, 503]) {
      const reg = makeRegistration();
      const fetchFn = vi.fn().mockResolvedValue(makeResponse(status));
      const handle = await registerServiceWorker({ onUpdateAvailable: vi.fn() }, makeContainer(reg), './sw.js', {
        fetch: fetchFn,
        baseUrl: BASE,
      });
      await handle?.updateCheck;
      expect(reg.update).not.toHaveBeenCalled();
      expect(reg.unregister).not.toHaveBeenCalled();
    }
  });

  it('settles without throwing when the refresh succeeds but the update check fails offline', async () => {
    const reg = makeRegistration();
    reg.update = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const { del } = installCacheSpy();
    const fetchFn = vi.fn().mockResolvedValue(makeResponse(200));
    const handle = await registerServiceWorker({ onUpdateAvailable: vi.fn() }, makeContainer(reg), './sw.js', {
      fetch: fetchFn,
      baseUrl: BASE,
    });

    await expect(handle?.updateCheck).resolves.toBeUndefined();
    expect(reg.unregister).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  it('shares one refresh and one update check between overlapping callers, then allows a new check', async () => {
    const reg = makeRegistration();
    const container = makeContainer(reg);
    let release!: (r: Response) => void;
    const fetchFn = vi.fn(() => new Promise<Response>((resolve) => (release = resolve)));
    const options = { fetch: fetchFn, baseUrl: BASE };

    const first = registerServiceWorker({ onUpdateAvailable: vi.fn() }, container, './sw.js', options);
    const second = registerServiceWorker({ onUpdateAvailable: vi.fn() }, container, './sw.js', options);
    const [h1, h2] = await Promise.all([first, second]);
    release(makeResponse(200));
    await Promise.all([h1?.updateCheck, h2?.updateCheck]);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(reg.update).toHaveBeenCalledTimes(1);

    // After the first check has settled, a later check runs again (no permanent lock).
    const h3 = await registerServiceWorker({ onUpdateAvailable: vi.fn() }, container, './sw.js', {
      fetch: vi.fn().mockResolvedValue(makeResponse(200)),
      baseUrl: BASE,
    });
    await h3?.updateCheck;
    expect(reg.update).toHaveBeenCalledTimes(2);
  });

  it('runs the explicit update only after the refreshed body has been fully read', async () => {
    const reg = makeRegistration();
    let finishBody!: () => void;
    const body = new Promise<ArrayBuffer>((resolve) => (finishBody = () => resolve(new ArrayBuffer(0))));
    const response = { ok: true, status: 200, arrayBuffer: vi.fn(() => body) } as unknown as Response;
    const handle = await registerServiceWorker({ onUpdateAvailable: vi.fn() }, makeContainer(reg), './sw.js', {
      fetch: vi.fn().mockResolvedValue(response),
      baseUrl: BASE,
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(response.arrayBuffer).toHaveBeenCalledTimes(1);
    expect(reg.update).not.toHaveBeenCalled();

    finishBody();
    await handle?.updateCheck;
    expect(reg.update).toHaveBeenCalledTimes(1);
  });

  it('skips the explicit update when reading the refreshed body fails', async () => {
    const reg = makeRegistration();
    const response = {
      ok: true,
      status: 200,
      arrayBuffer: vi.fn().mockRejectedValue(new TypeError('network error')),
    } as unknown as Response;
    const handle = await registerServiceWorker({ onUpdateAvailable: vi.fn() }, makeContainer(reg), './sw.js', {
      fetch: vi.fn().mockResolvedValue(response),
      baseUrl: BASE,
    });

    await expect(handle?.updateCheck).resolves.toBeUndefined();
    expect(reg.update).not.toHaveBeenCalled();
    expect(reg.unregister).not.toHaveBeenCalled();
  });

  it('a synchronous fetch throw does not leave a permanent in-flight entry', async () => {
    const throwingFetch = vi.fn(() => {
      throw new TypeError('boom');
    });
    await expect(refreshServiceWorkerScript(new URL(SCRIPT), throwingFetch)).resolves.toBe(false);
    const okFetch = vi.fn().mockResolvedValue(makeResponse(200));
    await expect(refreshServiceWorkerScript(new URL(SCRIPT), okFetch)).resolves.toBe(true);
    expect(okFetch).toHaveBeenCalledTimes(1);
  });
});
