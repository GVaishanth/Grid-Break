import { describe, expect, it, vi } from 'vitest';
import indexHtmlRaw from '../../index.html?raw';
import manifestRaw from '../../public/site.webmanifest?raw';
import swTemplateRaw from '../pwa/sw-template.js?raw';
import { createDefaultProfileSave, loadProfileSave, persistProfileSave } from './achievements';
import { createDefaultArcadeSave, loadArcadeSave, persistArcadeSave } from './arcadeModes';
import { generateDailyPuzzle } from './daily';
import {
  applyServiceWorkerUpdate,
  cacheDailyPuzzleSnapshot,
  getCachedDailyPuzzleSnapshot,
  registerServiceWorker,
} from './pwa';
import { createDefaultSaveData, loadSaveData, persistSaveData } from './storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe('Phase 12 — Web App Manifest, Icons & Service Worker Strategy', () => {
  it('configures a valid standalone Web App Manifest and PWA HTML metadata', () => {
    const manifest = JSON.parse(manifestRaw) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      scope: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string }>;
    };

    expect(manifest.name).toBe('GRIDBREAK');
    expect(manifest.short_name).toBe('GRIDBREAK');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.theme_color).toBe('#070B14');
    expect(manifest.background_color).toBe('#070B14');
    expect(manifest.icons.map((i) => i.src)).toEqual([
      './icon-192.png',
      './icon-512.png',
      './favicon.svg',
    ]);

    expect(indexHtmlRaw).toContain('rel="manifest" href="./site.webmanifest"');
    expect(indexHtmlRaw).toContain('name="theme-color" content="#070B14"');
    expect(indexHtmlRaw).toContain('apple-mobile-web-app-capable');
    expect(indexHtmlRaw).toContain('apple-touch-icon.png');
  });

  it('implements safe Service Worker cache strategy, old-cache pruning, size cap, and user-triggered SKIP_WAITING', () => {
    expect(swTemplateRaw).toContain("addEventListener('install'");
    expect(swTemplateRaw).toContain("addEventListener('activate'");
    expect(swTemplateRaw).toContain("addEventListener('fetch'");
    expect(swTemplateRaw).toContain("addEventListener('message'");
    expect(swTemplateRaw).toContain('SKIP_WAITING');
    expect(swTemplateRaw).toContain('MAX_CACHEABLE_BYTES');
    expect(swTemplateRaw).toContain('MAX_FONT_ENTRIES');
    expect(swTemplateRaw).toContain('caches.delete(key)');

    // Verify install handler does NOT unconditionally force skipWaiting()
    const installBlock = swTemplateRaw.slice(
      swTemplateRaw.indexOf("addEventListener('install'"),
      swTemplateRaw.indexOf("addEventListener('activate'")
    );
    expect(installBlock).not.toMatch(/^\s*self\.skipWaiting\(\)/m);
  });
});

describe('Phase 12 — Service Worker Lifecycle, Update Notifications & Offline Persistence', () => {
  it('registers ./sw.js, detects waiting & updatefound workers, and posts SKIP_WAITING only when user applies update', async () => {
    const listeners = new Map<string, Set<() => void>>();
    const workerStateListeners: Array<() => void> = [];
    const postMessage = vi.fn();

    const installingWorker = {
      state: 'installing',
      addEventListener: (_evt: string, cb: () => void) => workerStateListeners.push(cb),
    };

    const mockReg = {
      waiting: null as unknown,
      installing: installingWorker as unknown,
      addEventListener: (evt: string, cb: () => void) => {
        if (!listeners.has(evt)) listeners.set(evt, new Set());
        listeners.get(evt)!.add(cb);
      },
      removeEventListener: (evt: string, cb: () => void) => {
        listeners.get(evt)?.delete(cb);
      },
    } as unknown as ServiceWorkerRegistration;

    const mockContainer = {
      controller: {},
      register: vi.fn().mockResolvedValue(mockReg),
    } as unknown as ServiceWorkerContainer;

    const onUpdateAvailable = vi.fn();
    const onRegistered = vi.fn();

    const handle = await registerServiceWorker(
      { onUpdateAvailable, onRegistered },
      mockContainer,
      './sw.js'
    );

    expect(mockContainer.register).toHaveBeenCalledWith('./sw.js');
    expect(onRegistered).toHaveBeenCalledWith(mockReg);
    expect(onUpdateAvailable).not.toHaveBeenCalled();

    // Simulate updatefound -> installing worker finishes installing
    listeners.get('updatefound')?.forEach((cb) => cb());
    installingWorker.state = 'installed';
    workerStateListeners.forEach((cb) => cb());
    expect(onUpdateAvailable).toHaveBeenCalledTimes(1);

    // Simulate user clicking "Update & Reload"
    (mockReg as unknown as { waiting: { postMessage: typeof postMessage } }).waiting = {
      postMessage,
    };
    expect(applyServiceWorkerUpdate(mockReg)).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });

    handle?.cleanup();
  });

  it('caches generated Daily puzzles and preserves all local saves cleanly offline', () => {
    const mem = createMemoryStorage();
    const daily = generateDailyPuzzle('2026-12-17');

    cacheDailyPuzzleSnapshot(daily, mem);
    const cached = getCachedDailyPuzzleSnapshot('2026-12-17', mem);
    expect(cached).not.toBeNull();
    expect(cached!.dateKey).toBe('2026-12-17');
    expect(cached!.challengeNumber).toBe(daily.challengeNumber);
    expect(getCachedDailyPuzzleSnapshot('2026-12-18', mem)).toBeNull();

    // Campaign, Arcade, and Profile saves round-trip cleanly offline
    const campaign = createDefaultSaveData();
    persistSaveData(campaign, mem);
    expect(loadSaveData(mem).unlockedLevels).toEqual([1]);

    const arcade = createDefaultArcadeSave();
    persistArcadeSave(arcade, mem);
    expect(loadArcadeSave(mem).endless.highestLevel).toBe(0);

    const profile = createDefaultProfileSave();
    persistProfileSave(profile, mem);
    expect(loadProfileSave(mem).schemaVersion).toBe(1);
  });
});
