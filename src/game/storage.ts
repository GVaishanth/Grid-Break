import {
  createEmptyDailyProgress,
  isValidUtcDateKey,
  recordOfficialDailyAttempt,
} from './daily';
import { LEVEL_STAR_REQUIREMENTS, LEVELS } from './levels';
import type {
  DailyProgressData,
  DailyRecord,
  LevelProgress,
  SaveData,
  SettingsState,
} from './types';

export const STORAGE_KEY = 'gridbreak_save_v1';
export const CURRENT_SCHEMA_VERSION = 5;

export const DEFAULT_SETTINGS: SettingsState = {
  soundEnabled: true,
  musicEnabled: false,
  animationsEnabled: true,
};

export interface LevelUnlockStatus {
  unlocked: boolean;
  completed: boolean;
  previousCompleted: boolean;
  requiredStars: number;
  currentStars: number;
  starsNeeded: number;
}

export function createDefaultSaveData(): SaveData {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    unlockedLevels: [1],
    levels: {},
    settings: { ...DEFAULT_SETTINGS },
    lastPlayedLevel: null,
    daily: createEmptyDailyProgress(),
  };
}

export function getTotalStarsFromLevels(levels: Record<number, LevelProgress>): number {
  return Object.values(levels).reduce(
    (sum, entry) => sum + Math.min(3, Math.max(0, Math.floor(entry.stars || 0))),
    0
  );
}

/**
 * Evaluates all unlocked levels while strictly preserving previously unlocked levels.
 * A level N >= 2 becomes newly unlocked when BOTH:
 *   1. Level N - 1 is completed
 *   2. Cumulative earned stars >= LEVEL_STAR_REQUIREMENTS[N]
 */
export function computeUnlockedLevels(
  levels: Record<number, LevelProgress>,
  previouslyUnlocked: number[] = [1],
  totalLevels = LEVELS.length
): number[] {
  const unlocked = new Set<number>([1]);

  // Preserve all previously unlocked valid levels (migration & retention guarantee)
  for (const id of previouslyUnlocked) {
    if (Number.isInteger(id) && id >= 1 && id <= totalLevels) {
      unlocked.add(id);
    }
  }

  const totalStars = getTotalStarsFromLevels(levels);

  for (let id = 2; id <= totalLevels; id++) {
    const prevCompleted = Boolean(levels[id - 1]?.completed);
    const requiredStars = LEVEL_STAR_REQUIREMENTS[id] ?? 0;
    if (prevCompleted && totalStars >= requiredStars) {
      unlocked.add(id);
    }
  }

  return Array.from(unlocked).sort((a, b) => a - b);
}

export function loadSaveData(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): SaveData {
  if (!storage) {
    return createDefaultSaveData();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) {
      return createDefaultSaveData();
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>;

    const levels: Record<number, LevelProgress> = {};
    if (parsed.levels && typeof parsed.levels === 'object') {
      for (const [key, val] of Object.entries(parsed.levels)) {
        const id = Number(key);
        if (!Number.isInteger(id) || id < 1 || id > LEVELS.length || !val || typeof val !== 'object') {
          continue;
        }
        const entry = val as Partial<LevelProgress>;
        levels[id] = {
          completed: Boolean(entry.completed),
          stars:
            typeof entry.stars === 'number'
              ? Math.min(3, Math.max(0, Math.floor(entry.stars)))
              : 0,
          bestScore:
            typeof entry.bestScore === 'number' ? Math.max(0, Math.floor(entry.bestScore)) : 0,
          bestMoves: typeof entry.bestMoves === 'number' ? entry.bestMoves : null,
          bestTime: typeof entry.bestTime === 'number' ? entry.bestTime : null,
        };
      }
    }

    const rawUnlocked = Array.isArray(parsed.unlockedLevels)
      ? parsed.unlockedLevels.filter((n): n is number => typeof n === 'number')
      : [1];

    // Migrate safely: retain all previously unlocked levels AND unlock any newly qualified levels
    const unlocked = computeUnlockedLevels(levels, rawUnlocked, LEVELS.length);

    const settings: SettingsState = {
      soundEnabled:
        typeof parsed.settings?.soundEnabled === 'boolean'
          ? parsed.settings.soundEnabled
          : DEFAULT_SETTINGS.soundEnabled,
      musicEnabled:
        typeof parsed.settings?.musicEnabled === 'boolean'
          ? parsed.settings.musicEnabled
          : DEFAULT_SETTINGS.musicEnabled,
      animationsEnabled:
        typeof parsed.settings?.animationsEnabled === 'boolean'
          ? parsed.settings.animationsEnabled
          : DEFAULT_SETTINGS.animationsEnabled,
    };

    const lastPlayedLevel =
      typeof parsed.lastPlayedLevel === 'number' &&
      Number.isInteger(parsed.lastPlayedLevel) &&
      unlocked.includes(parsed.lastPlayedLevel)
        ? parsed.lastPlayedLevel
        : null;

    const dailyRecords: Record<string, DailyRecord> = {};
    const rawDaily = parsed.daily?.records;
    if (rawDaily && typeof rawDaily === 'object') {
      for (const [dateKey, val] of Object.entries(rawDaily)) {
        if (!isValidUtcDateKey(dateKey) || !val || typeof val !== 'object') {
          continue;
        }
        const rec = val as Partial<DailyRecord>;
        dailyRecords[dateKey] = {
          dateKey,
          challengeNumber:
            typeof rec.challengeNumber === 'number' && rec.challengeNumber >= 1
              ? Math.floor(rec.challengeNumber)
              : 1,
          completed: Boolean(rec.completed),
          stars:
            typeof rec.stars === 'number'
              ? Math.min(3, Math.max(0, Math.floor(rec.stars)))
              : 0,
          score: typeof rec.score === 'number' ? Math.max(0, Math.floor(rec.score)) : 0,
          moves: typeof rec.moves === 'number' ? Math.max(0, Math.floor(rec.moves)) : 0,
          elapsedSeconds:
            typeof rec.elapsedSeconds === 'number'
              ? Math.max(0, Math.floor(rec.elapsedSeconds))
              : 0,
          hintsUsed:
            typeof rec.hintsUsed === 'number' ? Math.max(0, Math.floor(rec.hintsUsed)) : 0,
        };
      }
    }

    const daily: DailyProgressData = { records: dailyRecords };

    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      unlockedLevels: unlocked,
      levels,
      settings,
      lastPlayedLevel,
      daily,
    };
  } catch {
    return createDefaultSaveData();
  }
}

export function persistSaveData(
  data: SaveData,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...data,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      })
    );
  } catch {
    // Ignore quota or privacy mode errors gracefully
  }
}

/**
 * Records a completed level run.
 * - Never duplicates stars on replay (total stars increases strictly by max(0, newStars - prevStars)).
 * - Unlocks any level whose previous level is completed AND cumulative stars meet its requirement.
 * - Preserves all previously unlocked levels and best scores.
 */
export function recordLevelCompletion(
  current: SaveData,
  levelId: number,
  score: number,
  stars: number,
  moves: number,
  elapsedSeconds: number,
  totalLevels = LEVELS.length
): SaveData {
  const clampedStars = Math.min(3, Math.max(0, Math.floor(stars)));
  const prev = current.levels[levelId];
  const prevBestStars = prev?.stars ?? 0;
  const starDelta = Math.max(0, clampedStars - prevBestStars);
  const newBestStars = prevBestStars + starDelta;

  const updatedProgress: LevelProgress = {
    completed: true,
    stars: newBestStars,
    bestScore: Math.max(prev?.bestScore ?? 0, Math.floor(score)),
    bestMoves: prev?.bestMoves != null ? Math.min(prev.bestMoves, moves) : moves,
    bestTime: prev?.bestTime != null ? Math.min(prev.bestTime, elapsedSeconds) : elapsedSeconds,
  };

  const nextLevels: Record<number, LevelProgress> = {
    ...current.levels,
    [levelId]: updatedProgress,
  };

  const nextUnlocked = computeUnlockedLevels(
    nextLevels,
    [...current.unlockedLevels, levelId],
    totalLevels
  );

  const nextCandidate = levelId < totalLevels ? levelId + 1 : levelId;
  const nextTarget = nextUnlocked.includes(nextCandidate) ? nextCandidate : levelId;

  return {
    ...current,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    unlockedLevels: nextUnlocked,
    levels: nextLevels,
    lastPlayedLevel: nextTarget,
  };
}

export function getBestTotalScore(data: SaveData): number {
  return Object.values(data.levels).reduce((sum, entry) => sum + (entry.bestScore || 0), 0);
}

export function getTotalStars(data: SaveData): number {
  return getTotalStarsFromLevels(data.levels);
}

export function getCompletedLevelsCount(data: SaveData): number {
  return Object.values(data.levels).filter((entry) => entry.completed).length;
}

export function getCompletionPercentage(data: SaveData, totalLevels = LEVELS.length): number {
  if (totalLevels <= 0) return 0;
  const completed = getCompletedLevelsCount(data);
  return Math.min(100, Math.round((completed / totalLevels) * 100));
}

export function getHighestUnlockedLevel(data: SaveData): number {
  if (data.unlockedLevels.length === 0) return 1;
  return Math.max(...data.unlockedLevels);
}

export function getLevelUnlockStatus(data: SaveData, levelId: number): LevelUnlockStatus {
  const requiredStars = LEVEL_STAR_REQUIREMENTS[levelId] ?? 0;
  const currentStars = getTotalStars(data);
  const completed = Boolean(data.levels[levelId]?.completed);
  const previousCompleted = levelId <= 1 ? true : Boolean(data.levels[levelId - 1]?.completed);
  const unlocked =
    levelId === 1 ||
    data.unlockedLevels.includes(levelId) ||
    (previousCompleted && currentStars >= requiredStars);

  return {
    unlocked,
    completed,
    previousCompleted,
    requiredStars,
    currentStars,
    starsNeeded: Math.max(0, requiredStars - currentStars),
  };
}

export function hasSavedProgress(data: SaveData): boolean {
  return (
    getCompletedLevelsCount(data) > 0 ||
    data.unlockedLevels.length > 1 ||
    (typeof data.lastPlayedLevel === 'number' && data.lastPlayedLevel >= 1)
  );
}

export function getContinueLevelId(data: SaveData): number {
  if (
    typeof data.lastPlayedLevel === 'number' &&
    data.unlockedLevels.includes(data.lastPlayedLevel)
  ) {
    return data.lastPlayedLevel;
  }
  return getHighestUnlockedLevel(data);
}

export function recordDailyChallengeResult(
  current: SaveData,
  record: DailyRecord
): { save: SaveData; recorded: boolean } {
  const { daily, recorded } = recordOfficialDailyAttempt(current.daily, record);
  return {
    save: {
      ...current,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      daily,
    },
    recorded,
  };
}

export function resetProgressData(current: SaveData): SaveData {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    unlockedLevels: [1],
    levels: {},
    settings: { ...current.settings },
    lastPlayedLevel: null,
    daily: createEmptyDailyProgress(),
  };
}
