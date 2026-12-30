import { describe, expect, it } from 'vitest';
import { isWaitingUpdateAvailable } from './pwa';

// Registration states as seen by a tab (fake objects; only the fields the banner logic reads).
const worker = (state: string) => ({ state }) as unknown as ServiceWorker;
const reg = (fields: { waiting?: ServiceWorker | null; installing?: ServiceWorker | null }) =>
  ({ waiting: null, installing: null, ...fields }) as unknown as ServiceWorkerRegistration;

describe('stale update banner rule (multi-tab)', () => {
  it('no registration or no waiting worker: nothing to offer', () => {
    expect(isWaitingUpdateAvailable(undefined)).toBe(false);
    expect(isWaitingUpdateAvailable(null)).toBe(false);
    expect(isWaitingUpdateAvailable(reg({}))).toBe(false);
  });

  it('a waiting update keeps the banner', () => {
    expect(isWaitingUpdateAvailable(reg({ waiting: worker('installed') }))).toBe(true);
  });

  it('after another tab activates the update, the registration no longer holds it: banner is stale', () => {
    // Observed in Chromium at controllerchange in the other tab: waiting=null.
    expect(isWaitingUpdateAvailable(reg({ waiting: null }))).toBe(false);
  });

  it('a failed install of a newer version does not remove a valid waiting update (requirement 7)', () => {
    // The failing worker is installing and then redundant; the valid update stays waiting.
    expect(isWaitingUpdateAvailable(reg({ waiting: worker('installed'), installing: worker('installing') }))).toBe(true);
  });

  it('a newer valid update that replaces the waiting one keeps a banner for the newer one', () => {
    expect(isWaitingUpdateAvailable(reg({ waiting: worker('installed') }))).toBe(true);
  });
});
