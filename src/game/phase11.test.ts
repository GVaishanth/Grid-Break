import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_CATALOG,
  computePlayerStatistics,
  createDefaultProfileSave,
  evaluateAchievements,
  formatPlaytime,
  inspectBoardAdvancedMechanics,
  loadProfileSave,
  migrateProfileSave,
  persistProfileSave,
  PROFILE_SCHEMA_VERSION,
  PROFILE_STORAGE_KEY,
  recordRestartBreak,
  recordWinMetrics,
} from './achievements';
import {
  ARCADE_STORAGE_KEY,
  createDefaultArcadeSave,
  recordEndlessRun,
} from './arcadeModes';
import { createBoardFromLevel } from './circuit';
import { FORGE_STORAGE_KEY } from './forge';
import { getLevelById } from './levels';
import { REPLAY_STORAGE_KEY } from './replay';
import {
  createDefaultSaveData,
  getTotalStars,
  loadSaveData,
  persistSaveData,
  recordDailyChallengeResult,
  recordLevelCompletion,
  STORAGE_KEY,
} from './storage';
import type { CustomPuzzleRecord } from './types';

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

describe('Phase 11 — Achievement Catalog & Unlock Conditions', () => {
  it('defines all 16 unique achievements across all 4 categories with metadata', () => {
    expect(ACHIEVEMENT_CATALOG).toHaveLength(16);
    const ids = new Set(ACHIEVEMENT_CATALOG.map((a) => a.id));
    expect(ids.size).toBe(16);

    const byCat = new Map<string, number>();
    for (const def of ACHIEVEMENT_CATALOG) {
      expect(def.name.length).toBeGreaterThan(0);
      expect(def.description.length).toBeGreaterThan(0);
      expect(def.conditionLabel.length).toBeGreaterThan(0);
      expect(def.target).toBeGreaterThan(0);
      byCat.set(def.category, (byCat.get(def.category) ?? 0) + 1);
    }
    expect(Object.fromEntries(byCat)).toEqual({
      campaign: 4,
      mechanics: 5,
      performance: 4,
      exploration: 3,
    });
  });

  it('tracks progress, unlocks all 16 achievements accurately, and prevents duplicate unlocks', () => {
    let profile = createDefaultProfileSave();
    let save = createDefaultSaveData();
    let arcade = createDefaultArcadeSave();
    const customPuzzles: CustomPuzzleRecord[] = [];

    // 1. Complete 3 levels without restart -> break streak with restart -> complete 5 consecutive wins
    const lvl1Board = createBoardFromLevel(getLevelById(1)!);
    for (let i = 0; i < 3; i++) {
      profile = recordWinMetrics(profile, {
        board: lvl1Board,
        moves: 8,
        parMoves: 5,
        elapsedSeconds: 30,
        parTime: 18,
        hintsUsed: 1,
      });
    }
    expect(profile.metrics.currentNoRestartStreak).toBe(3);

    // Mid-level restart resets current streak to 0 while preserving bestNoRestartStreak = 3
    profile = recordRestartBreak(profile, 4, 12);
    expect(profile.metrics.currentNoRestartStreak).toBe(0);
    expect(profile.metrics.bestNoRestartStreak).toBe(3);

    // Now win 5 consecutive levels cleanly, including Level 30 (which contains all 7 advanced tiles!)
    const lvl30 = getLevelById(30)!;
    const lvl30Board = createBoardFromLevel(lvl30);
    expect(inspectBoardAdvancedMechanics(lvl30Board).distinctAdvancedCount).toBe(7);

    for (let i = 0; i < 5; i++) {
      profile = recordWinMetrics(profile, {
        board: i === 4 ? lvl30Board : lvl1Board,
        moves: i === 0 ? 5 : 10,
        parMoves: 5,
        elapsedSeconds: i === 0 ? 15 : 40,
        parTime: 18,
        hintsUsed: i === 0 ? 0 : 1,
      });
    }
    expect(profile.metrics.bestNoRestartStreak).toBe(5);

    // First evaluation unlocks mechanics + performance achievements with timestamp T1
    const t1 = '2026-12-17T10:00:00.000Z';
    const eval1 = evaluateAchievements(profile, {
      saveData: save,
      arcadeSave: arcade,
      customPuzzles,
      nowIso: t1,
    });
    profile = eval1.profile;

    const unlocked1 = new Set(eval1.newlyUnlocked.map((a) => a.id));
    expect(unlocked1).toEqual(
      new Set([
        'mech_splitter',
        'mech_teleporter',
        'mech_xor',
        'mech_capacitor',
        'mech_all_advanced',
        'perf_no_hints',
        'perf_min_moves',
        'perf_five_no_restart',
        'perf_speed_target',
      ])
    );
    expect(profile.achievements.perf_no_hints.unlockedAt).toBe(t1);

    // Re-evaluating at later timestamp T2 MUST NOT duplicate unlocks or overwrite T1!
    const t2 = '2026-12-17T12:00:00.000Z';
    const evalRepeat = evaluateAchievements(profile, {
      saveData: save,
      arcadeSave: arcade,
      customPuzzles,
      nowIso: t2,
    });
    expect(evalRepeat.newlyUnlocked).toEqual([]);
    expect(evalRepeat.profile.achievements.perf_no_hints.unlockedAt).toBe(t1);

    // 2. Unlock remaining Campaign & Exploration achievements
    for (let id = 1; id <= 30; id++) {
      save = recordLevelCompletion(save, id, 2200, 3, 12, 30, 30);
    }
    for (const dateKey of ['2026-12-14', '2026-12-15', '2026-12-16']) {
      save = recordDailyChallengeResult(save, {
        dateKey,
        challengeNumber: 348,
        completed: true,
        stars: 3,
        score: 2100,
        moves: 14,
        elapsedSeconds: 35,
        hintsUsed: 0,
      }).save;
    }
    arcade = recordEndlessRun(arcade, {
      levelsCleared: 4,
      runScore: 6200,
      totalMoves: 58,
      totalTimeSeconds: 140,
      seed: 'ENDLESS-ACH',
    }).data;
    customPuzzles.push({
      id: 'cf-1',
      name: 'My Circuit',
      createdAt: t2,
      updatedAt: t2,
      grid: lvl30.initialGrid,
      solutionGrid: lvl30.initialGrid,
      parMoves: 10,
      maxMoves: 25,
      timeLimit: 120,
    });

    const eval2 = evaluateAchievements(profile, {
      saveData: save,
      arcadeSave: arcade,
      customPuzzles,
      nowIso: t2,
    });
    profile = eval2.profile;
    expect(eval2.newlyUnlocked.map((a) => a.id).sort()).toEqual([
      'campaign_all_stars',
      'campaign_lvl10',
      'campaign_lvl20',
      'campaign_lvl30',
      'exp_custom_puzzle',
      'exp_daily_streak',
      'exp_endless_run',
    ]);

    // All 16/16 unlocked!
    const totalUnlocked = Object.values(profile.achievements).filter((a) => a.completed).length;
    expect(totalUnlocked).toBe(16);

    // Player statistics snapshot reflects all required fields accurately
    const stats = computePlayerStatistics({
      profile,
      saveData: save,
      arcadeSave: arcade,
      customPuzzles,
      replays: [],
      todayUtcKey: '2026-12-16',
    });
    expect(stats.campaignCompletionPct).toBe(100);
    expect(stats.totalStars).toBe(90);
    expect(stats.campaignLevelsCompleted).toBe(30);
    expect(stats.totalMoves).toBeGreaterThan(0);
    expect(stats.totalPlaytimeSeconds).toBeGreaterThan(0);
    expect(stats.averageMovesPerLevel).toBeGreaterThan(0);
    expect(stats.hintsUsed).toBe(7);
    expect(stats.dailyCurrentStreak).toBe(3);
    expect(stats.dailyLongestStreak).toBe(3);
    expect(stats.endlessHighestLevel).toBe(4);
    expect(stats.endlessBestScore).toBe(6200);
    expect(stats.achievementsUnlocked).toBe(16);
    expect(formatPlaytime(3665)).toBe('1h 01m 05s');
  });
});

describe('Phase 11 — Separate Persistence, Migration & Campaign Isolation', () => {
  it('persists under isolated key, migrates legacy/partial profile objects safely, and preserves campaign saves', () => {
    const mem = createMemoryStorage();
    expect(PROFILE_STORAGE_KEY).not.toBe(STORAGE_KEY);
    expect(PROFILE_STORAGE_KEY).not.toBe(FORGE_STORAGE_KEY);
    expect(PROFILE_STORAGE_KEY).not.toBe(REPLAY_STORAGE_KEY);
    expect(PROFILE_STORAGE_KEY).not.toBe(ARCADE_STORAGE_KEY);

    // Seed campaign save
    const campaign = recordLevelCompletion(createDefaultSaveData(), 1, 2100, 3, 5, 14);
    persistSaveData(campaign, mem);

    // Simulate legacy unversioned / partial profile JSON
    mem.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        metrics: { totalMoves: 42, totalPlaytimeSeconds: 185, usedXor: true },
        achievements: {
          mech_xor: {
            id: 'mech_xor',
            progress: 1,
            target: 1,
            completed: true,
            unlockedAt: '2026-12-10T08:00:00.000Z',
          },
          campaign_all_stars: {
            id: 'campaign_all_stars',
            progress: 33,
            target: 90,
            completed: false,
            unlockedAt: null,
          },
        },
      })
    );

    const loaded = loadProfileSave(mem);
    expect(loaded.schemaVersion).toBe(PROFILE_SCHEMA_VERSION);
    expect(loaded.metrics.totalMoves).toBe(42);
    expect(loaded.metrics.totalPlaytimeSeconds).toBe(185);
    expect(loaded.metrics.usedXor).toBe(true);
    expect(loaded.achievements.mech_xor.completed).toBe(true);
    expect(loaded.achievements.mech_xor.unlockedAt).toBe('2026-12-10T08:00:00.000Z');
    expect(loaded.achievements.campaign_all_stars.progress).toBe(33);
    // Missing achievements from older schema get backfilled cleanly
    expect(loaded.achievements.exp_daily_streak).toEqual({
      id: 'exp_daily_streak',
      progress: 0,
      target: 3,
      completed: false,
      unlockedAt: null,
    });

    // Persist migrated save and reload
    persistProfileSave(loaded, mem);
    const reloaded = loadProfileSave(mem);
    expect(reloaded.schemaVersion).toBe(PROFILE_SCHEMA_VERSION);
    expect(reloaded.achievements.mech_xor.unlockedAt).toBe('2026-12-10T08:00:00.000Z');

    // Campaign save untouched
    expect(getTotalStars(loadSaveData(mem))).toBe(3);

    // Corrupt JSON & invalid object migration recover cleanly
    expect(migrateProfileSave(null)).toEqual(createDefaultProfileSave());
    mem.setItem(PROFILE_STORAGE_KEY, '{{{corrupt');
    expect(loadProfileSave(mem)).toEqual(createDefaultProfileSave());
  });
});
