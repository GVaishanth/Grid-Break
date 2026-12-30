import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import gridbreakServiceWorkerPlugin, {
  CACHE_PREFIX,
  SHELL_FILES,
  buildManifest,
  cacheNameFor,
  computeBuildId,
  normalizeBase,
  renderServiceWorker,
} from './sw-build-plugin.mjs';

const TEMPLATE_PATH = fileURLToPath(new URL('../src/pwa/sw-template.js', import.meta.url));
const TEMPLATE = fs.readFileSync(TEMPLATE_PATH, 'utf8');
const CACHE_RE = /^gb-shell-\d+\.\d+\.\d+-[0-9a-f]{8}$/;

const tempDirs = [];

function makeFixture({ omit = [], overrides = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-sw-'));
  tempDirs.push(dir);
  for (const file of SHELL_FILES) {
    if (omit.includes(file)) continue;
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), `content of ${file}`);
  }
  fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'assets', 'b.css'), 'body{}');
  fs.writeFileSync(path.join(dir, 'assets', 'a.js'), 'console.log(1)');
  fs.writeFileSync(path.join(dir, 'assets', 'notes.txt'), 'not precached');
  for (const [file, content] of Object.entries(overrides)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
  return dir;
}

function manifestFor({ overrides = {}, base = './', version = '2.0.0' } = {}) {
  return buildManifest({ outDir: makeFixture({ overrides }), version, base });
}

afterEach(() => {
  while (tempDirs.length) fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
});

describe('cache naming', () => {
  const entries = [
    { path: 'index.html', sha256: 'a'.repeat(64), bytes: 10 },
    { path: 'assets/a.js', sha256: 'b'.repeat(64), bytes: 20 },
  ];
  const input = { version: '2.0.0', base: '/Grid-Break/', entries };

  it('buildId is 8 hex characters and deterministic for identical inputs', () => {
    const id = computeBuildId(input);
    expect(id).toMatch(/^[0-9a-f]{8}$/);
    expect(computeBuildId({ ...input, entries: entries.map((e) => ({ ...e })) })).toBe(id);
  });

  it('does not depend on the order in which entries are listed', () => {
    expect(computeBuildId({ ...input, entries: [...entries].reverse() })).toBe(computeBuildId(input));
  });

  it('changes with version, base, and every entry field (path, sha256, bytes)', () => {
    const id = computeBuildId(input);
    expect(computeBuildId({ ...input, version: '2.0.1' })).not.toBe(id);
    expect(computeBuildId({ ...input, base: './' })).not.toBe(id);
    expect(computeBuildId({ ...input, entries: [{ ...entries[0], path: 'other.html' }, entries[1]] })).not.toBe(id);
    expect(computeBuildId({ ...input, entries: [{ ...entries[0], sha256: 'c'.repeat(64) }, entries[1]] })).not.toBe(id);
    expect(computeBuildId({ ...input, entries: [{ ...entries[0], bytes: 11 }, entries[1]] })).not.toBe(id);
  });

  it('cache name uses the approved gb-shell-<version>-<buildId> form', () => {
    expect(CACHE_PREFIX).toBe('gb-shell-');
    expect(cacheNameFor('2.0.0', '0bcac91f')).toBe('gb-shell-2.0.0-0bcac91f');
    expect(cacheNameFor('2.0.0', computeBuildId(input))).toMatch(CACHE_RE);
  });
});

describe('build identity covers the whole precache manifest', () => {
  const nameFor = (overrides = {}, base = './') => manifestFor({ overrides, base }).cacheName;

  it('a change to only index.html changes the cache name (collision fixed)', () => {
    expect(nameFor({ 'index.html': 'content of index.html, variant H' })).not.toBe(nameFor());
  });

  it('a change to only site.webmanifest changes the cache name', () => {
    expect(nameFor({ 'site.webmanifest': '{"name":"GRIDBREAK v2"}' })).not.toBe(nameFor());
  });

  it('a change to only the favicon changes the cache name', () => {
    expect(nameFor({ 'favicon.svg': '<svg>changed</svg>' })).not.toBe(nameFor());
    expect(nameFor({ 'favicon.ico': 'changed favicon bytes' })).not.toBe(nameFor());
  });

  it('a change to only an icon changes the cache name', () => {
    expect(nameFor({ 'icon-192.png': 'changed icon bytes' })).not.toBe(nameFor());
    expect(nameFor({ 'apple-touch-icon.png': 'changed touch icon' })).not.toBe(nameFor());
  });

  it('JS and CSS changes still change the cache name', () => {
    expect(nameFor({ 'assets/a.js': 'console.log(2)' })).not.toBe(nameFor());
    expect(nameFor({ 'assets/b.css': 'body{color:red}' })).not.toBe(nameFor());
  });

  it('a base-path change changes the cache name, with identical files', () => {
    expect(nameFor({}, '/Grid-Break/')).not.toBe(nameFor({}, './'));
  });

  it('a file that is not precached does not change the cache name (boundary)', () => {
    expect(nameFor({ 'assets/notes.txt': 'different, still not precached' })).toBe(nameFor());
  });

  it('identical inputs produce identical manifests, identities and worker text across independent builds', () => {
    const first = manifestFor({ base: '/Grid-Break/' });
    const second = manifestFor({ base: '/Grid-Break/' });
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(second.buildId).toBe(first.buildId);
    expect(second.cacheName).toBe(first.cacheName);
    expect(renderServiceWorker(TEMPLATE, second)).toBe(renderServiceWorker(TEMPLATE, first));
  });

  it('the recorded buildId equals the identity recomputed from the manifest entries', () => {
    const m = manifestFor({ base: '/Grid-Break/' });
    expect(m.buildId).toBe(computeBuildId({ version: m.version, base: m.base, entries: m.entries }));
    expect(m.cacheName).toBe(`gb-shell-${m.version}-${m.buildId}`);
  });
});

describe('build manifest', () => {
  it('lists every shell file and every js/css asset with correct SHA-256 and size', () => {
    const dir = makeFixture();
    const manifest = buildManifest({ outDir: dir, version: '2.0.0', base: '/Grid-Break/' });

    const paths = manifest.entries.map((e) => e.path);
    expect(paths).toEqual([...SHELL_FILES, 'assets/a.js', 'assets/b.css']);
    expect(paths).not.toContain('assets/notes.txt');
    expect(manifest.base).toBe('/Grid-Break/');
    expect(manifest.cacheName).toMatch(CACHE_RE);
    expect(manifest.buildId).toBe(
      computeBuildId({ version: '2.0.0', base: '/Grid-Break/', entries: manifest.entries })
    );

    for (const entry of manifest.entries) {
      const bytes = fs.readFileSync(path.join(dir, entry.path));
      expect(entry.sha256).toBe(crypto.createHash('sha256').update(bytes).digest('hex'));
      expect(entry.bytes).toBe(bytes.length);
    }
  });

  it('fails the build when a shell file is missing', () => {
    const dir = makeFixture({ omit: ['site.webmanifest'] });
    expect(() => buildManifest({ outDir: dir, version: '2.0.0', base: './' })).toThrow(
      /site\.webmanifest/
    );
  });
});

describe('worker rendering', () => {
  it('replaces every placeholder and precaches the shell and every asset', () => {
    const dir = makeFixture();
    const manifest = buildManifest({ outDir: dir, version: '2.0.0', base: './' });
    const sw = renderServiceWorker(TEMPLATE, manifest);

    expect(sw).not.toMatch(/__[A-Z_]+__/);
    expect(sw).toContain(`const CACHE_VERSION_ID = '${manifest.cacheName.slice(CACHE_PREFIX.length)}';`);
    expect(sw).not.toContain("const CACHE_NAME = '");
    expect(sw).toContain('"./assets/a.js"');
    expect(sw).toContain('"./index.html"');
    expect(sw).toContain('"./"');
    // Rendered worker must be syntactically valid JavaScript.
    expect(() => new Function(sw)).not.toThrow();
  });

  it('refuses to render when a placeholder is left unreplaced', () => {
    const dir = makeFixture();
    const manifest = buildManifest({ outDir: dir, version: '2.0.0', base: './' });
    expect(() => renderServiceWorker(`${TEMPLATE}\nconst X = __UNKNOWN__;`, manifest)).toThrow(
      /__UNKNOWN__/
    );
  });

  it('resolves precache URLs under the deployment base path', () => {
    const dir = makeFixture();
    for (const base of ['/Grid-Break/', './']) {
      const manifest = buildManifest({ outDir: dir, version: '2.0.0', base });
      const swUrl = base === './' ? 'https://u.github.io/Grid-Break/sw.js' : `https://u.github.io${base}sw.js`;
      const resolved = manifest.entries.map((e) => new URL(`./${e.path}`, swUrl).pathname);
      expect(resolved.every((p) => p.startsWith('/Grid-Break/'))).toBe(true);
      expect(resolved).toContain('/Grid-Break/assets/a.js');
    }
  });
});

describe('vite plugin', () => {
  it('writes sw.js into the output directory during build', () => {
    const dir = makeFixture();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-root-'));
    tempDirs.push(root);
    fs.mkdirSync(path.join(root, 'src', 'pwa'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'pwa', 'sw-template.js'), TEMPLATE);
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version: '2.0.0' }));

    const plugin = gridbreakServiceWorkerPlugin();
    expect(plugin.apply).toBe('build');
    plugin.configResolved({ root, base: '/Grid-Break/', build: { outDir: dir } });
    plugin.closeBundle();

    const sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
    expect(sw).toMatch(/const CACHE_VERSION_ID = '2\.0\.0-[0-9a-f]{8}';/);
    expect(sw).toContain('"base": "/Grid-Break/"');
    expect(sw).not.toMatch(/__[A-Z_]+__/);
  });
});

describe('base path normalization', () => {
  it('normalizes relative and absolute bases to one canonical form', () => {
    expect(normalizeBase('./')).toBe('./');
    expect(normalizeBase('.')).toBe('./');
    expect(normalizeBase('')).toBe('./');
    expect(normalizeBase(undefined)).toBe('./');
    expect(normalizeBase('/Grid-Break')).toBe('/Grid-Break/');
    expect(normalizeBase('/Grid-Break/')).toBe('/Grid-Break/');
    expect(normalizeBase('//Grid-Break//')).toBe('/Grid-Break/');
    expect(normalizeBase('/')).toBe('/');
    expect(normalizeBase('/a/b')).toBe('/a/b/');
  });

  it('rejects bases that cannot name a deployment path', () => {
    expect(() => normalizeBase('Grid-Break/')).toThrow(/absolute path/);
    expect(() => normalizeBase('https://example.org/Grid-Break/')).toThrow(/absolute path/);
    expect(() => normalizeBase('/a/../b/')).toThrow(/invalid path segment/);
    expect(() => normalizeBase('/a\\b/')).toThrow(/invalid path segment/);
  });

  it('manifests record the normalized base, and equivalent spellings give one identity', () => {
    const dir = makeFixture();
    const long = buildManifest({ outDir: dir, version: '2.0.0', base: '/Grid-Break/' });
    const short = buildManifest({ outDir: dir, version: '2.0.0', base: '/Grid-Break' });
    expect(short.base).toBe('/Grid-Break/');
    expect(short.buildId).toBe(long.buildId);
    expect(short.cacheName).toBe(long.cacheName);
  });

  it('an invalid base fails the build before any worker is produced', () => {
    const dir = makeFixture();
    expect(() => buildManifest({ outDir: dir, version: '2.0.0', base: 'Grid-Break/' })).toThrow(/absolute path/);
  });
});

describe('approved lifecycle constraints in the template', () => {
  const code = TEMPLATE.split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n');

  it('never calls clients.claim() (decision D1)', () => {
    expect(code).not.toMatch(/clients\.claim\s*\(/);
  });

  it('calls skipWaiting() only inside the SKIP_WAITING message handler (decision D1)', () => {
    const calls = [...code.matchAll(/skipWaiting\s*\(/g)];
    expect(calls.length).toBe(1);
    const handler = code.indexOf("type === 'SKIP_WAITING'");
    expect(calls[0].index).toBeGreaterThan(handler);
  });
});
