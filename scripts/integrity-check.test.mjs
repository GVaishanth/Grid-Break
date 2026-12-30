import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

import { buildManifest, renderServiceWorker, SHELL_FILES } from './sw-build-plugin.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VALIDATOR = path.join(HERE, 'integrity-check.mjs');
const TEMPLATE = fs.readFileSync(path.join(HERE, '..', 'src', 'pwa', 'sw-template.js'), 'utf8');

const tempDirs = [];
afterEach(() => {
  while (tempDirs.length) fs.rmSync(tempDirs.pop(), { recursive: true, force: true });
});

// Writes a complete build the same way the production pipeline does:
// page, manifest, icons, assets, then sw.js from the M2 plugin functions.
function makeBuild(base = './') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-integrity-'));
  tempDirs.push(dir);
  const b = base;
  fs.writeFileSync(
    path.join(dir, 'index.html'),
    `<!doctype html><html><head>
<link rel="icon" href="${b}favicon.svg">
<link rel="manifest" href="${b}site.webmanifest">
<link rel="apple-touch-icon" href="${b}apple-touch-icon.png">
<link rel="stylesheet" href="${b}assets/app.css">
<script type="module" src="${b}assets/app.js"></script>
</head><body></body></html>`
  );
  fs.writeFileSync(
    path.join(dir, 'site.webmanifest'),
    JSON.stringify({
      name: 'GRIDBREAK',
      icons: [
        { src: `${b}icon-192.png`, sizes: '192x192', type: 'image/png' },
        { src: `${b}icon-512.png`, sizes: '512x512', type: 'image/png' },
      ],
    })
  );
  for (const file of SHELL_FILES) {
    if (!fs.existsSync(path.join(dir, file))) fs.writeFileSync(path.join(dir, file), `shell ${file}`);
  }
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets', 'app.js'), 'console.log("app")');
  fs.writeFileSync(path.join(dir, 'assets', 'app.css'), 'body{margin:0}');
  fs.writeFileSync(path.join(dir, 'assets', 'lazy.js'), 'export const lazy = 1;');
  const manifest = buildManifest({ outDir: dir, version: '2.0.0', base });
  fs.writeFileSync(path.join(dir, 'sw.js'), renderServiceWorker(TEMPLATE, manifest));
  return dir;
}

function validate(root, base) {
  const args = [VALIDATOR, root];
  if (base !== undefined) args.push('--base', base);
  const res = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return { code: res.status, out: res.stdout };
}

describe('accepts a good build', () => {
  it('accepts a subpath build served under /Grid-Break/', () => {
    const { code, out } = validate(makeBuild('/Grid-Break/'), '/Grid-Break/');
    expect(code, out).toBe(0);
    expect(out).toContain('"result":"ACCEPT"');
  });

  it('accepts a relative-base build', () => {
    const { code, out } = validate(makeBuild('./'), './');
    expect(code, out).toBe(0);
    expect(out).toContain('"result":"ACCEPT"');
  });
});

describe('rejects a broken build', () => {
  it('C2: missing main entry', () => {
    const dir = makeBuild('/Grid-Break/');
    fs.rmSync(path.join(dir, 'assets', 'app.js'));
    const { code, out } = validate(dir, '/Grid-Break/');
    expect(code).toBe(1);
    expect(out).toContain('index.html references missing file: /Grid-Break/assets/app.js');
  });

  it('C3: missing lazy chunk that is precached', () => {
    const dir = makeBuild('/Grid-Break/');
    fs.rmSync(path.join(dir, 'assets', 'lazy.js'));
    const { code, out } = validate(dir, '/Grid-Break/');
    expect(code).toBe(1);
    expect(out).toContain('precache entry missing on disk: ./assets/lazy.js');
  });

  it('C4: root-relative reference that ignores the base path', () => {
    const dir = makeBuild('/Grid-Break/');
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    fs.writeFileSync(path.join(dir, 'index.html'), html.replace('/Grid-Break/assets/app.css', '/assets/app.css'));
    const { code, out } = validate(dir, '/Grid-Break/');
    expect(code).toBe(1);
    expect(out).toContain('root-relative reference breaks base /Grid-Break/: /assets/app.css');
  });

  it('C6: missing build directory', () => {
    const { code, out } = validate(path.join(os.tmpdir(), 'gb-does-not-exist-xyz'), './');
    expect(code).toBe(1);
    expect(out).toContain('build directory missing');
  });

  it('check 7: same-size byte tampering is caught by SHA-256', () => {
    const dir = makeBuild('./');
    fs.writeFileSync(path.join(dir, 'assets', 'app.js'), 'console.log("bpp")'); // same length, different bytes
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain('SHA-256 mismatch for assets/app.js');
  });

  it('check 7: truncated file is caught by size', () => {
    const dir = makeBuild('./');
    fs.writeFileSync(path.join(dir, 'assets', 'app.css'), 'body');
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain('size mismatch for assets/app.css');
  });

  it('check 4: unversioned cache name', () => {
    const dir = makeBuild('./');
    const sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
    fs.writeFileSync(path.join(dir, 'sw.js'), sw.replace(/const CACHE_VERSION_ID = '[^']*';/, "const CACHE_VERSION_ID = 'gb-shell';"));
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain('cache name not gb-shell-<version>-<hash>');
  });

  it('check 3: hashed asset that is not precached', () => {
    const dir = makeBuild('./');
    fs.writeFileSync(path.join(dir, 'assets', 'extra.js'), 'export const x = 2;');
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain('hashed asset not precached: assets/extra.js');
  });

  it('check 5: manifest base differs from the deployment base', () => {
    const dir = makeBuild('/Grid-Break/');
    const { code, out } = validate(dir, '/Other/');
    expect(code).toBe(1);
    expect(out).toContain('manifest base /Grid-Break/ does not match /Other/');
  });

  it('missing sw.js', () => {
    const dir = makeBuild('./');
    fs.rmSync(path.join(dir, 'sw.js'));
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain('sw.js missing');
  });

  it('manifest icon that does not exist', () => {
    const dir = makeBuild('./');
    fs.rmSync(path.join(dir, 'icon-512.png'));
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain('manifest icon missing: ./icon-512.png');
  });

  it('required shell file missing', () => {
    const dir = makeBuild('./');
    fs.rmSync(path.join(dir, 'favicon.ico'));
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain('required shell file missing: favicon.ico');
  });
});

describe('cache identity', () => {
  it('accepts a build whose cache-name identity matches its manifest contents', () => {
    const { code, out } = validate(makeBuild('./'), './');
    expect(code, out).toBe(0);
    expect(out).toContain('cache name identity matches manifest contents');
  });

  it('rejects a cache name that does not match a manifest whose index.html changed', () => {
    const dir = makeBuild('./');
    const oldName = `gb-shell-${fs.readFileSync(path.join(dir, 'sw.js'), 'utf8').match(/const CACHE_VERSION_ID = '([^']*)';/)[1]}`;
    // The shell changes, the manifest is re-derived (entries are consistent with the files),
    // but the old cache name and identity are kept. This is the collision the identity prevents.
    fs.writeFileSync(path.join(dir, 'index.html'), fs.readFileSync(path.join(dir, 'index.html'), 'utf8') + '<!-- v2 -->');
    const derived = buildManifest({ outDir: dir, version: '2.0.0', base: './' });
    const stale = { ...derived, buildId: oldName.slice(-8), cacheName: oldName };
    fs.writeFileSync(path.join(dir, 'sw.js'), renderServiceWorker(TEMPLATE, stale));
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain(`cache name identity does not match manifest contents: ${oldName}`);
    expect(out).not.toContain('SHA-256 mismatch');
  });

  it('rejects a manifest whose buildId disagrees with its cache name', () => {
    const dir = makeBuild('./');
    const manifest = buildManifest({ outDir: dir, version: '2.0.0', base: './' });
    fs.writeFileSync(path.join(dir, 'sw.js'), renderServiceWorker(TEMPLATE, { ...manifest, buildId: 'deadbeef' }));
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain('cache name identity does not match manifest contents');
  });
});

describe('base path and cache namespace', () => {
  it('accepts an absolute base given without a trailing slash (same canonical form as the build)', () => {
    const { code, out } = validate(makeBuild('/Grid-Break/'), '/Grid-Break');
    expect(code, out).toBe(0);
    expect(out).toContain('"result":"ACCEPT"');
  });

  it('rejects a base that cannot name a deployment path', () => {
    const { code, out } = validate(makeBuild('./'), 'Grid-Break/');
    expect(code).toBe(1);
    expect(out).toContain('base must be');
  });

  it('rejects a worker whose cache namespace is not derived from the deployment scope', () => {
    const dir = makeBuild('./');
    const sw = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
    fs.writeFileSync(path.join(dir, 'sw.js'), sw.replace('function cachePrefix() {', 'function cachePrefixFixed() {'));
    const { code, out } = validate(dir, './');
    expect(code).toBe(1);
    expect(out).toContain('cache namespace is not derived from the deployment scope');
  });
});

describe('usage', () => {
  it('exits 2 without a build root', () => {
    const res = spawnSync(process.execPath, [VALIDATOR], { encoding: 'utf8' });
    expect(res.status).toBe(2);
  });
});
