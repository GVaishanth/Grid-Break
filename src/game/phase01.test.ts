import { describe, expect, it } from 'vitest';
import {
  createDefaultSaveData,
  getCompletedLevelsCount,
  getCompletionPercentage,
  getContinueLevelId,
  getHighestUnlockedLevel,
  getTotalStars,
  hasSavedProgress,
  loadSaveData,
  persistSaveData,
  recordLevelCompletion,
  resetProgressData,
  STORAGE_KEY,
} from './storage';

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

describe('GRIDBREAK Phase 01 — Progress Telemetry & Backward Compatibility', () => {
  it('reports zero saved progress for a fresh profile', () => {
    const fresh = createDefaultSaveData();
    expect(hasSavedProgress(fresh)).toBe(false);
    expect(getCompletedLevelsCount(fresh)).toBe(0);
    expect(getCompletionPercentage(fresh, 10)).toBe(0);
    expect(getTotalStars(fresh)).toBe(0);
    expect(getHighestUnlockedLevel(fresh)).toBe(1);
    expect(getContinueLevelId(fresh)).toBe(1);
  });

  it('loads legacy pre-Phase-01 LocalStorage data cleanly without data loss', () => {
    const mem = createMemoryStorage();
    const legacyPayload = {
      unlockedLevels: [1, 2, 3],
      levels: {
        1: { completed: true, stars: 3, bestScore: 2100, bestMoves: 7, bestTime: 18 },
        2: { completed: true, stars: 2, bestScore: 1750, bestMoves: 12, bestTime: 36 },
      },
      settings: {
        soundEnabled: true,
        musicEnabled: true,
        animationsEnabled: false,
      },
    };
    mem.setItem(STORAGE_KEY, JSON.stringify(legacyPayload));

    const loaded = loadSaveData(mem);
    expect(loaded.unlockedLevels).toEqual([1, 2, 3]);
    expect(getCompletedLevelsCount(loaded)).toBe(2);
    expect(getCompletionPercentage(loaded, 10)).toBe(20);
    expect(getTotalStars(loaded)).toBe(5);
    expect(getHighestUnlockedLevel(loaded)).toBe(3);
    expect(hasSavedProgress(loaded)).toBe(true);
    expect(getContinueLevelId(loaded)).toBe(3);
    expect(loaded.settings).toEqual({
      soundEnabled: true,
      musicEnabled: true,
      animationsEnabled: false,
    });
  });

  it('preserves sequential unlock behavior and updates Continue target & completion percentage', () => {
    const mem = createMemoryStorage();
    let save = createDefaultSaveData();

    save = recordLevelCompletion(save, 1, 2000, 3, 6, 15, 10);
    expect(save.unlockedLevels).toEqual([1, 2]);
    expect(getCompletedLevelsCount(save)).toBe(1);
    expect(getCompletionPercentage(save, 10)).toBe(10);
    expect(hasSavedProgress(save)).toBe(true);
    expect(getContinueLevelId(save)).toBe(2);

    persistSaveData(save, mem);
    const reloaded = loadSaveData(mem);
    expect(reloaded.lastPlayedLevel).toBe(2);
    expect(getContinueLevelId(reloaded)).toBe(2);

    // Completing final level 10 reaches 100% if all 10 are completed
    for (let id = 2; id <= 10; id++) {
      save = recordLevelCompletion(save, id, 1500, 2, 10, 40, 10);
    }
    expect(getCompletedLevelsCount(save)).toBe(10);
    expect(getCompletionPercentage(save, 10)).toBe(100);
    expect(getHighestUnlockedLevel(save)).toBe(10);
    expect(getContinueLevelId(save)).toBe(10);

    // Resetting clears saved progress & continue target while keeping settings
    save = {
      ...save,
      settings: { soundEnabled: false, musicEnabled: true, animationsEnabled: true },
    };
    const wiped = resetProgressData(save);
    expect(hasSavedProgress(wiped)).toBe(false);
    expect(getCompletedLevelsCount(wiped)).toBe(0);
    expect(getCompletionPercentage(wiped, 10)).toBe(0);
    expect(wiped.lastPlayedLevel).toBeNull();
    expect(wiped.settings).toEqual({
      soundEnabled: false,
      musicEnabled: true,
      animationsEnabled: true,
    });
  });
});
