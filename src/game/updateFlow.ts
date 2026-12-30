// Update acceptance and reload decisions for one page (multi-tab update flow).
//
// Rules:
// - Accepting sends SKIP_WAITING only to a worker that is actually waiting. A click with no
//   waiting worker (a stale banner) changes nothing, so it cannot arm a later reload.
// - A duplicate click on the same waiting worker sends nothing more.
// - The page reloads only when the worker it accepted has become its controller, and at most once.
// - Any other activation (in this tab or another) only removes a banner that no longer has an
//   update waiting. No polling: the controllerchange event drives everything.
//
// The browser APIs are injected, so the race orderings are tested deterministically.

import { isWaitingUpdateAvailable } from './pwa';

export interface UpdateFlowPorts {
  postSkipWaiting(worker: ServiceWorker): void;
  getRegistration(): Promise<ServiceWorkerRegistration | undefined>;
  getController(): ServiceWorker | null;
  clearBanner(): void;
  reload(): void;
}

export interface UpdateFlow {
  /**
   * Handles a click on UPDATE & RELOAD. Returns true when this page is accepting an update that is
   * waiting, and false when there is nothing to accept (a stale click).
   */
  accept(registration: ServiceWorkerRegistration | null | undefined): boolean;
  /** Handles controllerchange: an activation happened in this tab or in another one. */
  onControllerChange(): void;
}

export function createUpdateFlow(ports: UpdateFlowPorts): UpdateFlow {
  let acceptedWorker: ServiceWorker | null = null;
  let reloadRequested = false;

  return {
    accept(registration) {
      const waiting = registration?.waiting ?? null;
      if (!waiting) return false;
      if (waiting === acceptedWorker) return true;
      acceptedWorker = waiting;
      ports.postSkipWaiting(waiting);
      return true;
    },

    onControllerChange() {
      if (acceptedWorker && ports.getController() === acceptedWorker && !reloadRequested) {
        reloadRequested = true;
        ports.reload();
        return;
      }
      void ports.getRegistration().then((registration) => {
        if (!isWaitingUpdateAvailable(registration)) ports.clearBanner();
      });
    },
  };
}
