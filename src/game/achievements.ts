import { getTimeAttackMedalsEarned } from './arcadeModes';
import { computeDailyStats } from './daily';
import { LEVELS } from './levels';
import {
  getCompletedLevelsCount,
  getCompletionPercentage,
  getTotalStars,
} from './storage';
import type {
  AchievementDefinition,
  AchievementRecord,
  AdvancedTileType,
  ArcadeSaveData,
  CustomPuzzleRecord,
  LifetimeMetrics,
  PlayerStatisticsSnapshot,
  ProfileSaveData,
  ReplayRecord,
  SaveData,
  TileState,
} from './types';

export const PROFILE_STORAGE_KEY = 'gridbreak_profile_v1';
export const PROFILE_SCHEMA_VERSION = 1;

export const ADVANCED_TILE_TYPES: AdvancedTileType[] = [
  'splitter',
  'diode',
  'inverter',
  'and_gate',
  'xor_gate',
  'teleporter',
  'capacitor',
];

export const ACHIEVEMENT_CATALOG: AchievementDefinition[] = [
  // Campaign
  {
    id: 'campaign_lvl10',
    name: 'Core Breacher',
    description: 'Complete Campaign Level 10 (CORE OVERLOAD).',
    category: 'campaign',
    conditionLabel: 'Complete Level 10',
    target: 1,
  },
  {
    id: 'campaign_lvl20',
    name: 'Quantum Operator',
    description: 'Complete Campaign Level 20 (QUANTUM LOCK).',
    category: 'campaign',
    conditionLabel: 'Complete Level 20',
    target: 1,
  },
  {
    id: 'campaign_lvl30',
    name: 'Singularity Master',
    description: 'Complete Campaign Level 30 (SINGULARITY).',
    category: 'campaign',
    conditionLabel: 'Complete Level 30',
    target: 1,
  },
  {
    id: 'campaign_all_stars',
    name: 'Perfect Grid',
    description: 'Earn all 90 campaign stars across all 30 levels.',
    category: 'campaign',
    conditionLabel: 'Earn 90/90 campaign stars',
    target: 90,
  },

  // Advanced Mechanics
  {
    id: 'mech_splitter',
    name: 'Signal Bifurcator',
    description: 'Solve a circuit successfully using a Splitter.',
    category: 'mechanics',
    conditionLabel: 'Win a circuit with a Splitter',
    target: 1,
  },
  {
    id: 'mech_teleporter',
    name: 'Phase Jumper',
    description: 'Route a live signal across paired Teleporters to win.',
    category: 'mechanics',
    conditionLabel: 'Win a circuit with a Teleporter',
    target: 1,
  },
  {
    id: 'mech_xor',
    name: 'Exclusive Logic',
    description: 'Solve a circuit powered through an XOR Gate.',
    category: 'mechanics',
    conditionLabel: 'Win a circuit with an XOR Gate',
    target: 1,
  },
  {
    id: 'mech_capacitor',
    name: 'Charge Master',
    description: 'Complete a puzzle utilizing a discrete-tick Capacitor.',
    category: 'mechanics',
    conditionLabel: 'Win a circuit with a Capacitor',
    target: 1,
  },
  {
    id: 'mech_all_advanced',
    name: 'Full Spectrum Engineer',
    description: 'Solve a single circuit involving all 7 advanced tile types.',
    category: 'mechanics',
    conditionLabel: 'Win a board containing all 7 advanced tiles',
    target: 7,
  },

  // Performance
  {
    id: 'perf_no_hints',
    name: 'Pure Intuition',
    description: 'Complete any level without using a single hint.',
    category: 'performance',
    conditionLabel: 'Complete a level with 0 hints',
    target: 1,
  },
  {
    id: 'perf_min_moves',
    name: 'Zero Waste',
    description: 'Complete any level within its minimum par move count.',
    category: 'performance',
    conditionLabel: 'Win with moves ≤ par moves',
    target: 1,
  },
  {
    id: 'perf_five_no_restart',
    name: 'Unbroken Flow',
    description: 'Complete five consecutive levels without restarting.',
    category: 'performance',
    conditionLabel: '5 consecutive wins without restart',
    target: 5,
  },
  {
    id: 'perf_speed_target',
    name: 'Overclocked',
    description: 'Complete a challenge at or under its target par time.',
    category: 'performance',
    conditionLabel: 'Win with time ≤ target par time',
    target: 1,
  },

  // Exploration
  {
    id: 'exp_custom_puzzle',
    name: 'Circuit Architect',
    description: 'Create and save a verified custom puzzle in Circuit Forge.',
    category: 'exploration',
    conditionLabel: 'Save 1 custom puzzle in Circuit Forge',
    target: 1,
  },
  {
    id: 'exp_endless_run',
    name: 'Into the Void',
    description: 'Complete an Endless Mode run with at least 1 stage cleared.',
    category: 'exploration',
    conditionLabel: 'Complete an Endless run (≥1 stage)',
    target: 1,
  },
  {
    id: 'exp_daily_streak',
    name: 'Daily Dedicated',
    description: 'Build a 3-day consecutive Daily Challenge streak.',
    category: 'exploration',
    conditionLabel: 'Reach a 3-day Daily Challenge streak',
    target: 3,
  },
];

export function createDefaultMetrics(): LifetimeMetrics {
  return {
    totalPlaytimeSeconds: 0,
    totalMoves: 0,
    totalHintsUsed: 0,
    totalClears: 0,
    currentNoRestartStreak: 0,
    bestNoRestartStreak: 0,
    solvedWithoutHints: 0,
    solvedAtParMoves: 0,
    solvedUnderParTime: 0,
    usedSplitter: false,
    usedTeleporter: false,
    usedXor: false,
    usedCapacitor: false,
    maxAdvancedTypesInWin: 0,
  };
}

export function createDefaultAchievementsMap(): Record<string, AchievementRecord> {
  const map: Record<string, AchievementRecord> = {};
  for (const def of ACHIEVEMENT_CATALOG) {
    map[def.id] = {
      id: def.id,
      progress: 0,
      target: def.target,
      completed: false,
      unlockedAt: null,
    };
  }
  return map;
}

export function createDefaultProfileSave(): ProfileSaveData {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    achievements: createDefaultAchievementsMap(),
    metrics: createDefaultMetrics(),
  };
}

/**
 * Forward-compatible migration & sanitization for `gridbreak_profile_v1`.
 * Supports schema v0 (unversioned legacy objects) and v1+ cleanly without erasing unlocks.
 */
export function migrateProfileSave(raw: unknown): ProfileSaveData {
  const defaults = createDefaultProfileSave();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const parsed = raw as Partial<ProfileSaveData>;
  const m = parsed.metrics ?? ({} as Partial<LifetimeMetrics>);

  const num = (v: unknown, fallback = 0): number =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;

  const metrics: LifetimeMetrics = {
    totalPlaytimeSeconds: num(m.totalPlaytimeSeconds),
    totalMoves: num(m.totalMoves),
    totalHintsUsed: num(m.totalHintsUsed),
    totalClears: num(m.totalClears),
    currentNoRestartStreak: num(m.currentNoRestartStreak),
    bestNoRestartStreak: num(m.bestNoRestartStreak),
    solvedWithoutHints: num(m.solvedWithoutHints),
    solvedAtParMoves: num(m.solvedAtParMoves),
    solvedUnderParTime: num(m.solvedUnderParTime),
    usedSplitter: Boolean(m.usedSplitter),
    usedTeleporter: Boolean(m.usedTeleporter),
    usedXor: Boolean(m.usedXor),
    usedCapacitor: Boolean(m.usedCapacitor),
    maxAdvancedTypesInWin: Math.min(7, num(m.maxAdvancedTypesInWin)),
  };

  const achievements = createDefaultAchievementsMap();
  const rawAch = parsed.achievements;
  if (rawAch && typeof rawAch === 'object') {
    for (const def of ACHIEVEMENT_CATALOG) {
      const existing = (rawAch as Record<string, Partial<AchievementRecord>>)[def.id];
      if (!existing || typeof existing !== 'object') continue;
      const completed = Boolean(existing.completed);
      const rawProg = num(existing.progress);
      achievements[def.id] = {
        id: def.id,
        target: def.target,
        progress: completed ? def.target : Math.min(def.target, rawProg),
        completed,
        unlockedAt:
          completed && typeof existing.unlockedAt === 'string'
            ? existing.unlockedAt
            : completed
              ? new Date().toISOString()
              : null,
      };
    }
  }

  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    achievements,
    metrics,
  };
}

export function loadProfileSave(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): ProfileSaveData {
  if (!storage) return createDefaultProfileSave();
  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return createDefaultProfileSave();
    return migrateProfileSave(JSON.parse(raw));
  } catch {
    return createDefaultProfileSave();
  }
}

export function persistProfileSave(
  profile: ProfileSaveData,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        ...profile,
        schemaVersion: PROFILE_SCHEMA_VERSION,
      })
    );
  } catch {
    // Ignore storage quota errors gracefully
  }
}

/**
 * Inspects a solved board to count which advanced tile mechanics were present & active.
 */
export function inspectBoardAdvancedMechanics(board: TileState[][]): {
  hasSplitter: boolean;
  hasTeleporter: boolean;
  hasXor: boolean;
  hasCapacitor: boolean;
  distinctAdvancedCount: number;
} {
  const present = new Set<AdvancedTileType>();
  for (const row of board) {
    for (const cell of row) {
      if ((ADVANCED_TILE_TYPES as string[]).includes(cell.type)) {
        present.add(cell.type as AdvancedTileType);
      }
    }
  }

  return {
    hasSplitter: present.has('splitter'),
    hasTeleporter: present.has('teleporter'),
    hasXor: present.has('xor_gate'),
    hasCapacitor: present.has('capacitor'),
    distinctAdvancedCount: present.size,
  };
}

export function recordWinMetrics(
  profile: ProfileSaveData,
  params: {
    board: TileState[][];
    moves: number;
    parMoves: number;
    elapsedSeconds: number;
    parTime: number;
    hintsUsed: number;
  }
): ProfileSaveData {
  const adv = inspectBoardAdvancedMechanics(params.board);
  const prev = profile.metrics;
  const nextStreak = prev.currentNoRestartStreak + 1;

  return {
    ...profile,
    metrics: {
      ...prev,
      totalPlaytimeSeconds: prev.totalPlaytimeSeconds + Math.max(0, Math.floor(params.elapsedSeconds)),
      totalMoves: prev.totalMoves + Math.max(0, Math.floor(params.moves)),
      totalHintsUsed: prev.totalHintsUsed + Math.max(0, Math.floor(params.hintsUsed)),
      totalClears: prev.totalClears + 1,
      currentNoRestartStreak: nextStreak,
      bestNoRestartStreak: Math.max(prev.bestNoRestartStreak, nextStreak),
      solvedWithoutHints: prev.solvedWithoutHints + (params.hintsUsed === 0 ? 1 : 0),
      solvedAtParMoves: prev.solvedAtParMoves + (params.moves <= params.parMoves ? 1 : 0),
      solvedUnderParTime: prev.solvedUnderParTime + (params.elapsedSeconds <= params.parTime ? 1 : 0),
      usedSplitter: prev.usedSplitter || adv.hasSplitter,
      usedTeleporter: prev.usedTeleporter || adv.hasTeleporter,
      usedXor: prev.usedXor || adv.hasXor,
      usedCapacitor: prev.usedCapacitor || adv.hasCapacitor,
      maxAdvancedTypesInWin: Math.max(prev.maxAdvancedTypesInWin, adv.distinctAdvancedCount),
    },
  };
}

export function recordRestartBreak(
  profile: ProfileSaveData,
  partialMoves = 0,
  partialSeconds = 0
): ProfileSaveData {
  return {
    ...profile,
    metrics: {
      ...profile.metrics,
      totalMoves: profile.metrics.totalMoves + Math.max(0, Math.floor(partialMoves)),
      totalPlaytimeSeconds:
        profile.metrics.totalPlaytimeSeconds + Math.max(0, Math.floor(partialSeconds)),
      currentNoRestartStreak: 0,
    },
  };
}

export interface AchievementEvaluationContext {
  saveData: SaveData;
  arcadeSave: ArcadeSaveData;
  customPuzzles: CustomPuzzleRecord[];
  nowIso?: string;
}

/**
 * Evaluates all 16 achievements deterministically against current profile + game saves.
 * - Never duplicates unlocks (already-completed achievements keep their original `unlockedAt`).
 * - Monotonically advances progress toward each target.
 * - Returns updated `ProfileSaveData` and the list of newly unlocked `AchievementDefinition`s.
 */
export function evaluateAchievements(
  profile: ProfileSaveData,
  ctx: AchievementEvaluationContext
): { profile: ProfileSaveData; newlyUnlocked: AchievementDefinition[] } {
  const nowIso = ctx.nowIso ?? new Date().toISOString();
  const totalStars = getTotalStars(ctx.saveData);
  const dailyStats = computeDailyStats(ctx.saveData.daily);
  const m = profile.metrics;

  const computedProgress: Record<string, number> = {
    campaign_lvl10: ctx.saveData.levels[10]?.completed ? 1 : 0,
    campaign_lvl20: ctx.saveData.levels[20]?.completed ? 1 : 0,
    campaign_lvl30: ctx.saveData.levels[30]?.completed ? 1 : 0,
    campaign_all_stars: totalStars,

    mech_splitter: m.usedSplitter || ctx.saveData.levels[11]?.completed ? 1 : 0,
    mech_teleporter: m.usedTeleporter || ctx.saveData.levels[16]?.completed ? 1 : 0,
    mech_xor: m.usedXor || ctx.saveData.levels[21]?.completed ? 1 : 0,
    mech_capacitor: m.usedCapacitor || ctx.saveData.levels[18]?.completed ? 1 : 0,
    mech_all_advanced:
      ctx.saveData.levels[29]?.completed || ctx.saveData.levels[30]?.completed
        ? 7
        : m.maxAdvancedTypesInWin,

    perf_no_hints: m.solvedWithoutHints > 0 ? 1 : 0,
    perf_min_moves: m.solvedAtParMoves > 0 ? 1 : 0,
    perf_five_no_restart: m.bestNoRestartStreak,
    perf_speed_target: m.solvedUnderParTime > 0 ? 1 : 0,

    exp_custom_puzzle: ctx.customPuzzles.length > 0 ? 1 : 0,
    exp_endless_run: ctx.arcadeSave.endless.highestLevel > 0 ? 1 : 0,
    exp_daily_streak: dailyStats.longestStreak,
  };

  const nextAchievements: Record<string, AchievementRecord> = { ...profile.achievements };
  const newlyUnlocked: AchievementDefinition[] = [];

  for (const def of ACHIEVEMENT_CATALOG) {
    const prev = nextAchievements[def.id] ?? {
      id: def.id,
      progress: 0,
      target: def.target,
      completed: false,
      unlockedAt: null,
    };

    if (prev.completed) {
      // Strictly preserve original completion & timestamp — never duplicate unlocks!
      nextAchievements[def.id] = {
        ...prev,
        target: def.target,
        progress: def.target,
      };
      continue;
    }

    const rawVal = computedProgress[def.id] ?? 0;
    const clampedProgress = Math.min(def.target, Math.max(prev.progress, rawVal));
    const isNowComplete = clampedProgress >= def.target;

    nextAchievements[def.id] = {
      id: def.id,
      target: def.target,
      progress: clampedProgress,
      completed: isNowComplete,
      unlockedAt: isNowComplete ? nowIso : null,
    };

    if (isNowComplete) {
      newlyUnlocked.push(def);
    }
  }

  return {
    profile: {
      ...profile,
      schemaVersion: PROFILE_SCHEMA_VERSION,
      achievements: nextAchievements,
    },
    newlyUnlocked,
  };
}

export function computePlayerStatistics(params: {
  profile: ProfileSaveData;
  saveData: SaveData;
  arcadeSave: ArcadeSaveData;
  customPuzzles: CustomPuzzleRecord[];
  replays: ReplayRecord[];
  todayUtcKey?: string;
}): PlayerStatisticsSnapshot {
  const { profile, saveData, arcadeSave, customPuzzles, replays, todayUtcKey } = params;
  const campaignLevelsCompleted = getCompletedLevelsCount(saveData);
  const totalStars = getTotalStars(saveData);
  const dailyStats = computeDailyStats(saveData.daily, todayUtcKey);

  // Combine tracked lifetime moves/time with legacy campaign bests if lifetime metrics are smaller
  const legacyMoves = Object.values(saveData.levels).reduce(
    (sum, l) => sum + (l.bestMoves ?? 0),
    0
  );
  const legacyTime = Object.values(saveData.levels).reduce(
    (sum, l) => sum + (l.bestTime ?? 0),
    0
  );

  const totalMoves = Math.max(profile.metrics.totalMoves, legacyMoves);
  const totalPlaytimeSeconds = Math.max(profile.metrics.totalPlaytimeSeconds, legacyTime);
  const totalClearsAllModes = Math.max(
    profile.metrics.totalClears,
    campaignLevelsCompleted + dailyStats.completedCount + arcadeSave.endless.totalLevelsCleared
  );

  const averageMovesPerLevel =
    totalClearsAllModes > 0 ? Number((totalMoves / totalClearsAllModes).toFixed(1)) : 0;

  const achievementsUnlocked = Object.values(profile.achievements).filter(
    (a) => a.completed
  ).length;

  return {
    campaignCompletionPct: getCompletionPercentage(saveData, LEVELS.length),
    totalStars,
    maxStars: LEVELS.length * 3,
    totalPlaytimeSeconds,
    totalMoves,
    campaignLevelsCompleted,
    totalCampaignLevels: LEVELS.length,
    totalClearsAllModes,
    averageMovesPerLevel,
    hintsUsed: profile.metrics.totalHintsUsed,
    dailyCurrentStreak: dailyStats.currentStreak,
    dailyLongestStreak: dailyStats.longestStreak,
    dailyCompletedCount: dailyStats.completedCount,
    endlessHighestLevel: arcadeSave.endless.highestLevel,
    endlessBestScore: arcadeSave.endless.bestScore,
    timeAttackMedals: getTimeAttackMedalsEarned(arcadeSave),
    customPuzzlesCreated: customPuzzles.length,
    replaysRecorded: replays.length,
    bestNoRestartStreak: profile.metrics.bestNoRestartStreak,
    achievementsUnlocked,
    achievementsTotal: ACHIEVEMENT_CATALOG.length,
  };
}

export function formatPlaytime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}
