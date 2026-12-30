import type { DailyPuzzleConfig } from './types';

export const DAILY_CACHE_STORAGE_KEY = 'gridbreak_daily_cache_v1';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface SwRegistrationCallbacks {
  onUpdateAvailable: (registration: ServiceWorkerRegistration) => void;
  onRegistered?: (registration: ServiceWorkerRegistration) => void;
  onError?: (error: unknown) => void;
}

export interface SwRegistrationOptions {
  /** Test seam: fetch implementation used for the script refresh. Defaults to the global fetch. */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** Test seam: document base URL that swUrl resolves against. Defaults to location.href. */
  baseUrl?: string;
}

export interface SwRegistrationHandle {
  cleanup: () => void;
  /** Settles when the script refresh and the explicit update check (if any) have finished. Never rejects. */
  updateCheck: Promise<void>;
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const matchStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (window.navigator as unknown as { standalone?: boolean }).standalone
  );
  return matchStandalone || iosStandalone;
}

// One in-flight script refresh per URL: overlapping callers share it instead of issuing duplicate fetches.
const scriptRefreshes = new Map<string, Promise<boolean>>();
// One in-flight update check per registration: overlapping callers share it instead of queueing duplicate update jobs.
const updateChecks = new WeakMap<ServiceWorkerRegistration, Promise<void>>();

/** Resolves swUrl against the document base, the same way register() does. Null when it cannot be resolved. */
export function resolveServiceWorkerScriptUrl(swUrl: string, baseUrl: string | undefined): URL | null {
  if (!baseUrl) return null;
  try {
    return new URL(swUrl, baseUrl);
  } catch {
    return null;
  }
}

/**
 * Re-fetches the worker script with `cache: 'reload'`, so the browser's HTTP cache entry for it is
 * replaced by the current deployment's bytes. Resolves true only for a complete, successful
 * same-origin response. It never rejects and never touches registrations or Cache Storage.
 */
export function refreshServiceWorkerScript(
  scriptUrl: URL,
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>
): Promise<boolean> {
  const key = scriptUrl.href;
  const existing = scriptRefreshes.get(key);
  if (existing) return existing;
  const refresh = Promise.resolve()
    .then(() => fetchImpl(key, { cache: 'reload', mode: 'same-origin', credentials: 'same-origin' }))
    .then(async (response) => {
      if (!response.ok) return false;
      await response.arrayBuffer();
      return true;
    })
    .catch(() => false)
    .finally(() => {
      scriptRefreshes.delete(key);
    });
  scriptRefreshes.set(key, refresh);
  return refresh;
}

/**
 * Refreshes the script, then runs the explicit update check. The check runs only after a successful
 * refresh. A failed refresh or failed check keeps the current worker active.
 */
function runUpdateCheck(
  registration: ServiceWorkerRegistration,
  scriptUrl: URL,
  fetchImpl: (input: string, init?: RequestInit) => Promise<Response>
): Promise<void> {
  const existing = updateChecks.get(registration);
  if (existing) return existing;
  const check = Promise.resolve()
    .then(async () => {
      const refreshed = await refreshServiceWorkerScript(scriptUrl, fetchImpl);
      if (!refreshed || typeof registration.update !== 'function') return;
      await registration.update();
    })
    .catch(() => {
      // Offline or failed check: leave the current worker and its offline cache untouched.
    })
    .finally(() => {
      updateChecks.delete(registration);
    });
  updateChecks.set(registration, check);
  return check;
}

/**
 * Registers `./sw.js` in production/supported browsers and listens for safe
 * user-controlled updates (`waiting` worker detection without forced reload).
 *
 * After registration, the worker script is refreshed with `cache: 'reload'` and then the explicit
 * update check runs (F-5). This stops a failed deployment's cached bytes from blocking a later one.
 */
export async function registerServiceWorker(
  callbacks: SwRegistrationCallbacks,
  swContainer: ServiceWorkerContainer | undefined =
    typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
  swUrl = './sw.js',
  options: SwRegistrationOptions = {}
): Promise<SwRegistrationHandle | null> {
  if (!swContainer || typeof swContainer.register !== 'function') {
    return null;
  }

  try {
    const registration = await swContainer.register(swUrl);
    callbacks.onRegistered?.(registration);

    // Case 1: An updated worker is already installed and waiting
    if (registration.waiting && swContainer.controller) {
      callbacks.onUpdateAvailable(registration);
    }

    // Case 2: A new worker starts installing during this session
    const onUpdateFound = () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && swContainer.controller) {
          callbacks.onUpdateAvailable(registration);
        }
      });
    };

    registration.addEventListener('updatefound', onUpdateFound);

    const baseUrl = options.baseUrl ?? (typeof location !== 'undefined' ? location.href : undefined);
    const scriptUrl = resolveServiceWorkerScriptUrl(swUrl, baseUrl);
    const fetchImpl =
      options.fetch ?? (typeof fetch === 'function' ? (input, init) => fetch(input, init) : undefined);
    const updateCheck =
      scriptUrl && baseUrl && fetchImpl && scriptUrl.origin === new URL(baseUrl).origin
        ? runUpdateCheck(registration, scriptUrl, fetchImpl)
        : Promise.resolve();

    return {
      cleanup: () => {
        registration.removeEventListener('updatefound', onUpdateFound);
      },
      updateCheck,
    };
  } catch (err) {
    callbacks.onError?.(err);
    return null;
  }
}

/**
 * Sends SKIP_WAITING to the waiting Service Worker so it activates cleanly
 * only after explicit user consent. Returns true only when the message was sent.
 *
 * The worker does not call clients.claim(). On activation, an open page's worker controller
 * can switch to the new worker, but the page's own code changes only when that page reloads.
 */
/**
 * True while an updated worker is still waiting for acceptance. Used on `controllerchange`:
 * when a waiting worker has been activated (from any tab), the registration no longer holds it,
 * so an update banner still offering it is stale. A failed install never activates, so it does not
 * change this result. A newer waiting worker keeps the result true.
 */
export function isWaitingUpdateAvailable(registration: ServiceWorkerRegistration | null | undefined): boolean {
  return Boolean(registration?.waiting);
}

export function applyServiceWorkerUpdate(registration: ServiceWorkerRegistration | null): boolean {
  if (!registration?.waiting) {
    return false;
  }
  registration.waiting.postMessage({ type: 'SKIP_WAITING' });
  return true;
}

// ==================== OFFLINE DAILY PUZZLE SNAPSHOT CACHE ====================

export interface CachedDailySnapshot {
  dateKey: string;
  challengeNumber: number;
  puzzle: DailyPuzzleConfig;
  cachedAt: string;
}

export function cacheDailyPuzzleSnapshot(
  puzzle: DailyPuzzleConfig,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    const snapshot: CachedDailySnapshot = {
      dateKey: puzzle.dateKey,
      challengeNumber: puzzle.challengeNumber,
      puzzle,
      cachedAt: new Date().toISOString(),
    };
    storage.setItem(DAILY_CACHE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getCachedDailyPuzzleSnapshot(
  expectedDateKey?: string,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): DailyPuzzleConfig | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DAILY_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDailySnapshot>;
    if (!parsed || typeof parsed !== 'object' || !parsed.puzzle) return null;
    if (expectedDateKey && parsed.dateKey !== expectedDateKey) return null;
    return parsed.puzzle;
  } catch {
    return null;
  }
}
