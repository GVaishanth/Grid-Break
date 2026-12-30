// Vite build plugin: generates dist/sw.js from src/pwa/sw-template.js.
//
// Implements the build manifest and cache naming of the approved Option C
// design (phase-12.5-implementation-spec.md, section 2.2; decision D1):
//   cacheName = gb-shell-<version>-<buildId>
//   buildId   = first 8 hex characters of SHA-256 over the identity input:
//               [domain, version, base, [path, sha256, bytes] for every manifest entry]
//               (entries sorted by path; JSON serialization). Every shell file and js/css
//               asset is covered, so any change to what the worker precaches changes the name.
// Dependency-free: Node built-ins only. Runs only for `vite build`.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CACHE_PREFIX = 'gb-shell-';

// Top-level files every version must ship (icons, favicons, manifest, page).
export const SHELL_FILES = [
  'index.html',
  'site.webmanifest',
  'favicon.svg',
  'favicon.ico',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
];

// Domain tag for the identity input. Changing the input format requires changing this tag.
export const IDENTITY_DOMAIN = 'gridbreak-sw-identity-v2';

// Canonical identity input. Entries are sorted by path and serialized as JSON arrays, so the
// result does not depend on enumeration order or on the platform.
export function identityInput({ version, base, entries }) {
  const records = entries
    .map((entry) => [entry.path, entry.sha256, entry.bytes])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return JSON.stringify([IDENTITY_DOMAIN, String(version), String(base), records]);
}

// First 8 hex characters of SHA-256(identityInput). Keeps the gb-shell-<version>-<id> form.
export function computeBuildId({ version, base, entries }) {
  return crypto
    .createHash('sha256')
    .update(identityInput({ version, base, entries }))
    .digest('hex')
    .slice(0, 8);
}

export function cacheNameFor(version, buildId) {
  return `${CACHE_PREFIX}${version}-${buildId}`;
}

// Canonical deployment base. Accepts './' (relative build) or an absolute path ('/Grid-Break' or
// '/Grid-Break/'). Both forms of an absolute path normalize to the same value, so the identity and
// the integrity gate agree regardless of how the base was written. Anything else is rejected.
export function normalizeBase(base) {
  if (base === undefined || base === null || base === '' || base === '.' || base === './') return './';
  if (typeof base !== 'string' || !base.startsWith('/')) {
    throw new Error(`sw build: base must be './' or an absolute path, got "${base}"`);
  }
  const segments = base.split('/').filter((s) => s !== '');
  if (segments.some((s) => s === '.' || s === '..' || s.includes('\\'))) {
    throw new Error(`sw build: base contains an invalid path segment: "${base}"`);
  }
  if (segments.length === 0) return '/';
  return `/${segments.join('/')}/`;
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

// Builds the manifest from the files actually present in outDir.
// Throws if any shell file is missing, so a broken build cannot produce a worker.
export function buildManifest({ outDir, version, base: rawBase }) {
  const base = normalizeBase(rawBase);
  if (!fs.existsSync(outDir)) {
    throw new Error(`sw build: output directory not found: ${outDir}`);
  }
  for (const file of SHELL_FILES) {
    if (!fs.existsSync(path.join(outDir, file))) {
      throw new Error(`sw build: required shell file missing: ${file}`);
    }
  }

  const assetsDir = path.join(outDir, 'assets');
  const assetNames = fs.existsSync(assetsDir)
    ? fs
        .readdirSync(assetsDir)
        .filter((name) => name.endsWith('.js') || name.endsWith('.css'))
        .sort()
    : [];

  const relPaths = [...SHELL_FILES, ...assetNames.map((name) => `assets/${name}`)];

  const entries = relPaths.map((rel) => {
    const abs = path.join(outDir, rel);
    return { path: rel, sha256: sha256File(abs), bytes: fs.statSync(abs).size };
  });

  // The identity is computed after the entries exist, so it covers their contents.
  const buildId = computeBuildId({ version, base, entries });

  return {
    version,
    buildId,
    cacheName: cacheNameFor(version, buildId),
    base,
    entries,
  };
}

// Replaces the template placeholders. Fails if any placeholder is left unreplaced.
export function renderServiceWorker(template, manifest) {
  const precache = ['./', ...manifest.entries.map((entry) => `./${entry.path}`)];
  if (!manifest.cacheName.startsWith(CACHE_PREFIX)) {
    throw new Error(`sw build: cache name lacks the ${CACHE_PREFIX} family prefix`);
  }
  const rendered = template
    .replace('__CACHE_VERSION_ID__', manifest.cacheName.slice(CACHE_PREFIX.length))
    .replace('__PRECACHE_ASSETS__', JSON.stringify(precache, null, 2))
    .replace('__BUILD_MANIFEST__', JSON.stringify(manifest, null, 2));

  const leftover = rendered.match(/__[A-Z_]+__/);
  if (leftover) {
    throw new Error(`sw build: unreplaced placeholder ${leftover[0]}`);
  }
  return rendered;
}

export default function gridbreakServiceWorkerPlugin() {
  let root;
  let outDir;
  let base;

  return {
    name: 'gridbreak-service-worker',
    apply: 'build',
    configResolved(config) {
      root = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
      base = config.base;
    },
    closeBundle() {
      const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
      const version = pkg.version;
      const templatePath = path.join(root, 'src', 'pwa', 'sw-template.js');
      const template = fs.readFileSync(templatePath, 'utf8');

      const manifest = buildManifest({ outDir, version, base });
      fs.writeFileSync(path.join(outDir, 'sw.js'), renderServiceWorker(template, manifest), 'utf8');
    },
  };
}
