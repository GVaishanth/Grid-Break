// Build integrity gate (decision D5; spec section 5, checks 1-7).
//
// usage: node scripts/integrity-check.mjs <buildRoot> [--base <path>]
// <path> is the deployment base: "./" (default) or "/<repo>/" for project sites.
// Exit 0 = ACCEPT; exit 1 = REJECT; exit 2 = usage error.
//
// Reads the sw.js produced by scripts/sw-build-plugin.mjs (M2): the precache
// list, the embedded build manifest, and the cache name.

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeBuildId, normalizeBase } from './sw-build-plugin.mjs';

const CACHE_NAME_RE = /^gb-shell-(\d+\.\d+\.\d+)-([0-9a-f]{8})$/;
const REQUIRED_SHELL = [
  'index.html',
  'site.webmanifest',
  'favicon.svg',
  'favicon.ico',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
];
const EXTERNAL_RE = /^(https?:|data:|\/\/|mailto:|#)/;

// Returns the JSON literal that follows `marker` in `src`, or null.
function jsonAfter(src, marker) {
  const start = src.indexOf(marker);
  if (start < 0) return null;
  let pos = start + marker.length;
  while (/\s/.test(src[pos])) pos++;
  const open = src[pos];
  const close = open === '{' ? '}' : open === '[' ? ']' : null;
  if (!close) return null;
  let depth = 0;
  let inString = false;
  for (let i = pos; i < src.length; i++) {
    const c = src[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) {
      try {
        return JSON.parse(src.slice(pos, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

// Resolves a reference found in index.html or the manifest against the build root.
// Returns { external: true } | { broken: 'root-relative' } | { file: absolutePath }.
function resolveRef(ref, root, base) {
  if (EXTERNAL_RE.test(ref)) return { external: true };
  const clean = ref.split(/[?#]/)[0];
  if (clean.startsWith('/')) {
    if (base !== './' && clean.startsWith(base)) {
      return { file: path.join(root, clean.slice(base.length)) };
    }
    return { broken: 'root-relative' };
  }
  return { file: path.join(root, clean.replace(/^\.\//, '')) };
}

export function validateBuild(root, rawBase = './') {
  const passes = [];
  const failures = [];
  const pass = (m) => passes.push(m);
  const fail = (m) => failures.push(m);

  let base;
  try {
    base = normalizeBase(rawBase); // './' or an absolute path; the same rule the build uses
  } catch (err) {
    fail(err.message);
    return { passes, failures };
  }

  // 6. Build directory exists (the build completed).
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    fail(`build directory missing: ${root}`);
    return { passes, failures };
  }
  pass('build directory exists');

  // 1. index.html exists and every local reference resolves.
  const indexPath = path.join(root, 'index.html');
  if (!fs.existsSync(indexPath)) {
    fail('index.html missing: build did not complete');
    return { passes, failures };
  }
  const html = fs.readFileSync(indexPath, 'utf8');
  const scriptRefs = [...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
  if (scriptRefs.length === 0) fail('index.html references no main script');
  const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const ref of refs) {
    const r = resolveRef(ref, root, base);
    if (r.external) continue;
    if (r.broken) {
      fail(`root-relative reference breaks base ${base}: ${ref}`); // check 5
    } else if (!fs.existsSync(r.file)) {
      fail(`index.html references missing file: ${ref}`); // check 1
    }
  }
  if (!failures.some((m) => m.includes('index.html'))) pass('index.html references resolve');

  // Manifest: icon sources must resolve too (check 1), and obey the base (check 5).
  const manifestPath = path.join(root, 'site.webmanifest');
  if (!fs.existsSync(manifestPath)) {
    fail('site.webmanifest missing');
  } else {
    let webmanifest = null;
    try {
      webmanifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      fail('site.webmanifest is not valid JSON');
    }
    for (const icon of webmanifest?.icons ?? []) {
      const r = resolveRef(icon.src, root, base);
      if (r.broken) fail(`root-relative reference breaks base ${base}: ${icon.src}`);
      else if (!r.external && !fs.existsSync(r.file)) fail(`manifest icon missing: ${icon.src}`);
    }
  }

  // Shell coverage: every required shell file is present on disk.
  for (const file of REQUIRED_SHELL) {
    if (!fs.existsSync(path.join(root, file))) fail(`required shell file missing: ${file}`);
  }

  // sw.js must exist and carry the precache list, manifest and cache name.
  const swPath = path.join(root, 'sw.js');
  if (!fs.existsSync(swPath)) {
    fail('sw.js missing');
    return { passes, failures };
  }
  const sw = fs.readFileSync(swPath, 'utf8');
  const idMatch = sw.match(/const CACHE_VERSION_ID = '([^']*)';/);
  const precache = jsonAfter(sw, 'const PRECACHE_ASSETS = ');
  const manifest = jsonAfter(sw, 'const BUILD_MANIFEST = ');
  if (!idMatch || !precache || !manifest) {
    fail('sw.js is missing CACHE_VERSION_ID, PRECACHE_ASSETS or BUILD_MANIFEST');
    return { passes, failures };
  }
  // The full cache name is the family prefix, the scope namespace (derived at runtime) and the identity.
  // The gate checks the identity part; the namespace must be derived from the deployment scope.
  const cacheName = `gb-shell-${idMatch[1]}`;

  // 4. Cache name is versioned and matches the embedded manifest.
  const nameMatch = cacheName.match(CACHE_NAME_RE);
  if (!nameMatch) fail(`cache name not gb-shell-<version>-<hash>: ${cacheName}`);
  else if (manifest.cacheName !== cacheName) fail('CACHE_VERSION_ID differs from manifest cacheName');
  else if (manifest.version !== nameMatch[1]) fail('cache name version differs from manifest version');
  else {
    pass(`cache name versioned: ${cacheName}`);
    // The identity must be the one recomputed from the manifest contents (shell files and assets).
    if (identityMatches(manifest, nameMatch[2])) pass('cache name identity matches manifest contents');
    else fail(`cache name identity does not match manifest contents: ${cacheName}`);
  }

  // 4b. The worker derives its cache namespace from the deployment scope at runtime.
  if (/function cachePrefix\(\) \{/.test(sw)) pass('cache namespace derives from the deployment scope');
  else fail('cache namespace is not derived from the deployment scope');

  // 5. Manifest base matches the deployment base (both in canonical form).
  if (manifest.base !== base) fail(`manifest base ${manifest.base} does not match ${base}`);
  else pass(`manifest base matches: ${base}`);

  // 2. Every precache entry resolves to a file; precache and manifest agree.
  const precacheFiles = precache.filter((entry) => entry !== './');
  for (const entry of precacheFiles) {
    if (!fs.existsSync(path.join(root, entry.replace(/^\.\//, '')))) {
      fail(`precache entry missing on disk: ${entry}`);
    }
  }
  const manifestPaths = manifest.entries.map((e) => `./${e.path}`).sort();
  if (JSON.stringify(manifestPaths) !== JSON.stringify([...precacheFiles].sort())) {
    fail('precache list and manifest entries disagree');
  } else {
    pass(`precache entries resolve: ${precacheFiles.length}`);
  }

  // 3. Every hashed js/css in assets/ is precached.
  const assetsDir = path.join(root, 'assets');
  if (fs.existsSync(assetsDir)) {
    for (const name of fs.readdirSync(assetsDir)) {
      if (!/\.(js|css)$/.test(name)) continue;
      if (!precacheFiles.includes(`./assets/${name}`)) fail(`hashed asset not precached: assets/${name}`);
    }
  }

  // 7. Every manifest entry matches its file in size and SHA-256.
  let verified = 0;
  for (const entry of manifest.entries) {
    const file = path.join(root, entry.path);
    if (!fs.existsSync(file)) {
      fail(`manifest entry missing on disk: ${entry.path}`);
      continue;
    }
    const bytes = fs.readFileSync(file);
    if (bytes.length !== entry.bytes) {
      fail(`size mismatch for ${entry.path}: manifest ${entry.bytes}, disk ${bytes.length}`);
    } else if (sha256Hex(bytes) !== entry.sha256) {
      fail(`SHA-256 mismatch for ${entry.path}`);
    } else {
      verified++;
    }
  }
  if (verified === manifest.entries.length) pass(`manifest SHA-256 and size verified: ${verified}`);

  return { passes, failures };
}

function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

// True only when the manifest's recorded buildId and the cache-name hash both equal the identity
// recomputed from the manifest's own entries, version and base.
function identityMatches(manifest, hex) {
  if (!Array.isArray(manifest.entries) || manifest.buildId !== hex) return false;
  const wellFormed = manifest.entries.every(
    (e) => e && typeof e.path === 'string' && typeof e.sha256 === 'string' && Number.isInteger(e.bytes)
  );
  if (!wellFormed) return false;
  return computeBuildId({ version: manifest.version, base: manifest.base, entries: manifest.entries }) === hex;
}

function main(argv) {
  const root = argv[0];
  const baseIdx = argv.indexOf('--base');
  if (!root || (baseIdx >= 0 && !argv[baseIdx + 1])) {
    console.error('usage: node scripts/integrity-check.mjs <buildRoot> [--base <path>]');
    return 2;
  }
  const base = baseIdx >= 0 ? argv[baseIdx + 1] : './';
  const { passes, failures } = validateBuild(root, base);
  for (const m of passes) console.log(`PASS ${m}`);
  for (const m of failures) console.log(`FAIL ${m}`);
  console.log(
    JSON.stringify({ root, base, pass: passes.length, fail: failures.length, result: failures.length ? 'REJECT' : 'ACCEPT' })
  );
  return failures.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
