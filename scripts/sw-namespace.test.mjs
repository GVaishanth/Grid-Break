// Runs the rendered service worker (the real template, rendered from a real manifest) against an
// in-memory Cache Storage. Covers scope namespaces, retention, cleanup isolation and failed installs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { webcrypto } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';

import { SHELL_FILES, buildManifest, renderServiceWorker } from './sw-build-plugin.mjs';

const TEMPLATE = fs.readFileSync(new URL('../src/pwa/sw-template.js', import.meta.url), 'utf8');
const tempDirs = [];

afterEach(() => {
  while (tempDirs.length) fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
});

// A complete build with distinct content per label (so each label has its own identity).
function makeBuild(label, base = '/Grid-Break/') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-ns-'));
  tempDirs.push(dir);
  for (const file of SHELL_FILES) fs.writeFileSync(path.join(dir, file), `${label} ${file}`);
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets', 'app.js'), `console.log("${label}")`);
  const manifest = buildManifest({ outDir: dir, version: '2.0.0', base });
  const files = new Map();
  for (const entry of manifest.entries) files.set(entry.path, fs.readFileSync(path.join(dir, entry.path)));
  return { label, manifest, sw: renderServiceWorker(TEMPLATE, manifest), files };
}

// In-memory CacheStorage with the methods the worker uses.
class FakeCacheStorage {
  constructor() {
    this.stores = new Map();
  }
  async open(name) {
    if (!this.stores.has(name)) this.stores.set(name, new Map());
    return cacheOf(this.stores.get(name));
  }
  async has(name) {
    return this.stores.has(name);
  }
  async keys() {
    return [...this.stores.keys()];
  }
  async delete(name) {
    return this.stores.delete(name);
  }
  names() {
    return [...this.stores.keys()].sort();
  }
}

function cacheOf(map) {
  return {
    async match(url) {
      const res = map.get(url);
      return res ? res.clone() : undefined;
    },
    async put(url, res) {
      map.set(url, res);
    },
    async keys() {
      return [...map.keys()];
    },
    async delete(url) {
      return map.delete(url);
    },
  };
}

// Loads one rendered worker for one scope, against the shared store. Returns its internals.
function loadWorker(build, scope, store, { files = build.files } = {}) {
  const self = {
    registration: { scope },
    location: { origin: new URL(scope).origin },
    addEventListener() {},
    clients: { matchAll: async () => [] },
  };
  const scopePath = new URL(scope).pathname;
  const fetchImpl = async (url) => {
    const rel = new URL(url).pathname.slice(scopePath.length);
    const bytes = files.get(rel);
    return bytes ? new Response(bytes, { status: 200 }) : new Response('missing', { status: 404 });
  };
  const factory = new Function(
    'self',
    'caches',
    'fetch',
    'crypto',
    'Response',
    'URL',
    `${build.sw}
return { cacheName, cachePrefix, scopeKey, installShell, activateShell, mayDiscardFailedInstall,
  predecessorName, readRetention, writeRetention, CACHE_VERSION_ID };`
  );
  return factory(self, store, fetchImpl, webcrypto, Response, URL);
}

async function installAndActivate(build, scope, store) {
  const worker = loadWorker(build, scope, store);
  await worker.installShell();
  await worker.activateShell();
  return worker;
}

const A = 'https://example.test/Grid-Break/';
const B = 'https://example.test/Other-App/';
const A_SIBLING = 'https://example.test/Grid-Break-2/';

describe('scope namespaces', () => {
  it('the namespace is stable and contains no "-", so prefixes cannot overlap', () => {
    const store = new FakeCacheStorage();
    const worker = loadWorker(makeBuild('v1'), A, store);
    expect(worker.scopeKey(A)).toBe(worker.scopeKey(A));
    expect(worker.scopeKey(A)).not.toContain('-');
  });

  it('distinct scopes get distinct namespaces; a sibling scope is not a prefix of another', () => {
    const store = new FakeCacheStorage();
    const build = makeBuild('v1');
    const a = loadWorker(build, A, store);
    const b = loadWorker(build, A_SIBLING, store);
    const other = loadWorker(build, B, store);
    expect(a.cachePrefix()).not.toBe(b.cachePrefix());
    expect(a.cachePrefix()).not.toBe(other.cachePrefix());
    expect(b.cacheName().startsWith(a.cachePrefix())).toBe(false);
    expect(a.cacheName().startsWith(b.cachePrefix())).toBe(false);
  });

  it('a scope whose path continues with "-" cannot share a prefix with its parent', () => {
    const store = new FakeCacheStorage();
    const build = makeBuild('v1');
    const parent = loadWorker(build, 'https://example.test/app/', store);
    const child = loadWorker(build, 'https://example.test/app/-x/', store);
    expect(child.cacheName().startsWith(parent.cachePrefix())).toBe(false);
    expect(parent.cacheName().startsWith(child.cachePrefix())).toBe(false);
  });

  it('the namespace depends only on the deployed scope, not on the build base spelling', () => {
    const store = new FakeCacheStorage();
    const absolute = loadWorker(makeBuild('v1', '/Grid-Break/'), A, store);
    const relative = loadWorker(makeBuild('v1', './'), A, store);
    expect(absolute.cachePrefix()).toBe(relative.cachePrefix());
  });

  it('a cache name is family prefix, scope namespace, then the version-and-hash identity', () => {
    const store = new FakeCacheStorage();
    const build = makeBuild('v1');
    const worker = loadWorker(build, A, store);
    expect(worker.cacheName()).toBe(`gb-shell-${worker.scopeKey(A)}-${build.manifest.cacheName.slice('gb-shell-'.length)}`);
    expect(worker.cacheName()).toMatch(/^gb-shell-[^-]+-2\.0\.0-[0-9a-f]{8}$/);
  });

  it('deterministic naming: the same inputs render the same worker and the same cache name', () => {
    const first = makeBuild('v1');
    const second = makeBuild('v1');
    expect(second.sw).toBe(first.sw);
    const store = new FakeCacheStorage();
    expect(loadWorker(second, A, store).cacheName()).toBe(loadWorker(first, A, store).cacheName());
  });
});

describe('retention and cleanup stay inside the namespace', () => {
  it('a first install keeps only its own cache, with no predecessor', async () => {
    const store = new FakeCacheStorage();
    const v1 = makeBuild('v1');
    const worker = await installAndActivate(v1, A, store);
    expect(store.names()).toEqual([worker.cacheName(), 'gb-meta-v1'].sort());
    expect(await worker.readRetention()).toEqual({ current: worker.cacheName(), predecessor: null });
  });

  it('keeps exactly the current and the immediately previous version across an update chain', async () => {
    const store = new FakeCacheStorage();
    const v1 = makeBuild('v1');
    const v2 = makeBuild('v2');
    const v3 = makeBuild('v3');
    const w1 = await installAndActivate(v1, A, store);
    const w2 = await installAndActivate(v2, A, store);
    expect(store.names()).toEqual([w1.cacheName(), w2.cacheName(), 'gb-meta-v1'].sort());
    expect(await w2.readRetention()).toEqual({ current: w2.cacheName(), predecessor: w1.cacheName() });

    const w3 = await installAndActivate(v3, A, store);
    expect(store.names()).toEqual([w2.cacheName(), w3.cacheName(), 'gb-meta-v1'].sort());
    expect(store.names()).not.toContain(w1.cacheName());
    expect(await w3.readRetention()).toEqual({ current: w3.cacheName(), predecessor: w2.cacheName() });
  });

  it('activating one application never deletes another application\'s caches', async () => {
    const store = new FakeCacheStorage();
    const otherBuild = makeBuild('other-v1');
    const otherV1 = await installAndActivate(otherBuild, B, store);
    const a1 = await installAndActivate(makeBuild('a1'), A, store);
    const a2 = await installAndActivate(makeBuild('a2'), A, store);
    const a3 = await installAndActivate(makeBuild('a3'), A, store);
    expect(store.names()).toContain(otherV1.cacheName());
    expect(store.names()).not.toContain(a1.cacheName());
    expect(store.names()).toEqual([otherV1.cacheName(), a2.cacheName(), a3.cacheName(), 'gb-meta-v1'].sort());
    expect(await otherV1.readRetention()).toEqual({ current: otherV1.cacheName(), predecessor: null });
  });

  it('a sibling scope whose path begins the same way is left alone', async () => {
    const store = new FakeCacheStorage();
    const sibling = await installAndActivate(makeBuild('sibling-v1'), A_SIBLING, store);
    await installAndActivate(makeBuild('a1'), A, store);
    await installAndActivate(makeBuild('a2'), A, store);
    expect(store.names()).toContain(sibling.cacheName());
  });

  it('a pre-namespace cache is pruned only when this scope\'s retention record names it', async () => {
    const store = new FakeCacheStorage();
    const legacy = 'gb-shell-2.0.0-deadbeef';
    const unrelated = 'gb-shell-2.0.0-cafebabe'; // another application's old cache: not in our record
    await store.open(legacy);
    await store.open(unrelated);
    const v1 = makeBuild('v1');
    const probe = loadWorker(v1, A, store);
    await probe.writeRetention({ current: legacy, predecessor: null });

    const w1 = await installAndActivate(v1, A, store);
    expect(store.names()).toContain(legacy); // kept as the predecessor of the new version
    expect(await w1.readRetention()).toEqual({ current: w1.cacheName(), predecessor: legacy });

    await installAndActivate(makeBuild('v2'), A, store);
    expect(store.names()).not.toContain(legacy); // now recorded as two versions back: removed
    expect(store.names()).toContain(unrelated); // never ours: untouched
  });

  it('predecessorName is the recorded predecessor only while the running version is recorded as current', async () => {
    const store = new FakeCacheStorage();
    const v1 = makeBuild('v1');
    const v2 = makeBuild('v2');
    const w1 = await installAndActivate(v1, A, store);
    expect(await w1.predecessorName()).toBe(null);
    const w2 = loadWorker(v2, A, store);
    await w2.installShell(); // installed, not yet activated: the recorded current is still w1
    expect(await w2.predecessorName()).toBe(null);
    await w2.activateShell();
    expect(await w2.predecessorName()).toBe(w1.cacheName());
  });
});

describe('failed installs', () => {
  it('a failed update leaves the active cache intact and creates no partial cache', async () => {
    const store = new FakeCacheStorage();
    const v1 = makeBuild('v1');
    const w1 = await installAndActivate(v1, A, store);
    const before = await (await store.open(w1.cacheName())).keys();

    const v2 = makeBuild('v2');
    const broken = new Map(v2.files);
    broken.delete('assets/app.js'); // the origin no longer serves one precached asset
    const w2 = loadWorker(v2, A, store, { files: broken });
    await expect(w2.installShell()).rejects.toThrow();

    expect(store.names()).not.toContain(w2.cacheName());
    expect(await (await store.open(w1.cacheName())).keys()).toEqual(before);
    const index = await (await store.open(w1.cacheName())).match(new URL('./index.html', A).href);
    expect(await index.text()).toBe('v1 index.html');
    // Another version is recorded as current, so the cache of the failed version may be discarded.
    // The running version's cache is never a candidate.
    expect(await w2.mayDiscardFailedInstall()).toBe(true);
    expect(await loadWorker(v1, A, store).mayDiscardFailedInstall()).toBe(false);
  });

  it('a failed first install leaves no cache in this namespace', async () => {
    const store = new FakeCacheStorage();
    const v1 = makeBuild('v1');
    const broken = new Map(v1.files);
    broken.delete('index.html');
    const worker = loadWorker(v1, A, store, { files: broken });
    await expect(worker.installShell()).rejects.toThrow();
    expect(store.names().filter((n) => n.startsWith(worker.cachePrefix()))).toEqual([]);
  });

  it('a failed first install of one application never removes another application\'s caches', async () => {
    const store = new FakeCacheStorage();
    const other = await installAndActivate(makeBuild('other-v1'), B, store);
    const v1 = makeBuild('v1');
    const broken = new Map(v1.files);
    broken.delete('favicon.svg');
    const worker = loadWorker(v1, A, store, { files: broken });
    await expect(worker.installShell()).rejects.toThrow();
    expect(store.names()).toContain(other.cacheName());
    expect(await worker.mayDiscardFailedInstall()).toBe(true); // only our own namespace is considered
  });
});
