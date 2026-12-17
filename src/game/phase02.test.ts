import { describe, expect, it } from 'vitest';
import {
  calculateScore,
  createBoardFromLevel,
  DIRECTION_DELTAS,
  evaluateCircuit,
  getTileOpenings,
  GRID_SIZE,
  interactWithTile,
  minClicksToMatch,
  OPPOSITE_DIRECTION,
  tileKey,
} from './circuit';
import {
  getLevelsBySector,
  LEVEL_STAR_REQUIREMENTS,
  LEVELS,
  SECTORS,
} from './levels';
import {
  createDefaultSaveData,
  CURRENT_SCHEMA_VERSION,
  getCompletedLevelsCount,
  getLevelUnlockStatus,
  getTotalStars,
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

const PHASE02_LEVELS = LEVELS.slice(0, 10);

describe('GRIDBREAK Phase 02 — Sector Architecture & Level Validation', () => {
  it('preserves the original 10 levels across Sectors 01–04 with exact names and star requirements', () => {
    expect(SECTORS.slice(0, 4).map((s) => `${s.code} — ${s.name}`)).toEqual([
      'SECTOR 01 — INITIATION',
      'SECTOR 02 — CONVERGENCE',
      'SECTOR 03 — OVERLOAD',
      'SECTOR 04 — CORE BREACH',
    ]);

    expect(getLevelsBySector(1).map((l) => l.id)).toEqual([1, 2, 3]);
    expect(getLevelsBySector(2).map((l) => l.id)).toEqual([4, 5]);
    expect(getLevelsBySector(3).map((l) => l.id)).toEqual([6, 7, 8]);
    expect(getLevelsBySector(4).map((l) => l.id)).toEqual([9, 10]);

    expect(PHASE02_LEVELS.map((l) => l.name)).toEqual([
      'LINEAR CIRCUIT',
      'CORNER NETWORK',
      'BLOCKED PASSAGE',
      'SPLIT CURRENT',
      'SWITCH MATRIX',
      'DOUBLE JUNCTION',
      'RESTRICTED GRID',
      'FALSE CONNECTION',
      'REACTOR NETWORK',
      'CORE OVERLOAD',
    ]);

    expect(PHASE02_LEVELS.map((l) => l.requiredStars)).toEqual([
      0, 2, 4, 6, 9, 12, 15, 18, 22, 25,
    ]);
    for (const [id, req] of Object.entries({
      1: 0,
      2: 2,
      3: 4,
      4: 6,
      5: 9,
      6: 12,
      7: 15,
      8: 18,
      9: 22,
      10: 25,
    })) {
      expect(LEVEL_STAR_REQUIREMENTS[Number(id)]).toBe(req);
    }
  });

  for (const level of PHASE02_LEVELS) {
    it(`Level ${level.id} (${level.name}): valid solution, source/dest connectivity, valid obstacles, and achievable star thresholds`, () => {
      const board = createBoardFromLevel(level);
      const solutionKeys = new Set(level.solutionPath.map((s) => tileKey(s.row, s.col)));

      // 1. Obstacles must never overlap solution path and never conduct
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const cell = board[r][c];
          if (cell.type === 'obstacle') {
            expect(solutionKeys.has(tileKey(r, c))).toBe(false);
            expect(getTileOpenings(cell)).toEqual([]);
          }
        }
      }

      // 2. First step is source, last step is destination
      const firstStep = level.solutionPath[0];
      const lastStep = level.solutionPath[level.solutionPath.length - 1];
      expect(board[firstStep.row][firstStep.col].type).toBe('source');
      expect(board[lastStep.row][lastStep.col].type).toBe('destination');

      // 3. Initial state must be unsolved
      expect(evaluateCircuit(board).isWon).toBe(false);

      // 4. Simulate exact player rotations & switch toggles along intended solution
      let playBoard = createBoardFromLevel(level);
      let clicks = 0;
      for (const step of level.solutionPath) {
        const needed = minClicksToMatch(playBoard[step.row][step.col], step);
        for (let i = 0; i < needed; i++) {
          const next = interactWithTile(playBoard, step.row, step.col);
          expect(next.changed).toBe(true);
          playBoard = next.board;
          clicks++;
        }
      }
      expect(clicks).toBe(level.parMoves);

      // 5. Verify every consecutive step in solutionPath shares matching bidirectional openings
      for (let i = 0; i < level.solutionPath.length - 1; i++) {
        const curr = level.solutionPath[i];
        const next = level.solutionPath[i + 1];
        const currTile = playBoard[curr.row][curr.col];
        const nextTile = playBoard[next.row][next.col];
        const dr = next.row - curr.row;
        const dc = next.col - curr.col;
        const dirEntry = Object.entries(DIRECTION_DELTAS).find(
          ([, delta]) => delta.dr === dr && delta.dc === dc
        );
        expect(dirEntry).toBeDefined();
        const dir = dirEntry![0] as keyof typeof OPPOSITE_DIRECTION;
        expect(getTileOpenings(currTile)).toContain(dir);
        expect(getTileOpenings(nextTile)).toContain(OPPOSITE_DIRECTION[dir]);
      }

      // 6. Verify circuit wins and winningPath connects source -> destination
      const evalResult = evaluateCircuit(playBoard);
      expect(evalResult.isWon).toBe(true);
      expect(evalResult.winningPath[0]).toBe(tileKey(firstStep.row, firstStep.col));
      expect(evalResult.winningPath[evalResult.winningPath.length - 1]).toBe(
        tileKey(lastStep.row, lastStep.col)
      );

      // 7. Verify star thresholds are ordered and achievable
      const { threeStarMoves, threeStarTime, twoStarMoves, twoStarTime } = level.starTargets;
      expect(threeStarMoves).toBeGreaterThanOrEqual(level.parMoves);
      expect(twoStarMoves).toBeGreaterThanOrEqual(threeStarMoves);
      expect(level.maxMoves).toBeGreaterThanOrEqual(twoStarMoves);

      // Exact 3-star boundary
      expect(calculateScore(level, threeStarMoves, threeStarTime, 0).stars).toBe(3);
      // Hints prevent 3 stars
      expect(calculateScore(level, level.parMoves, level.parTime, 1).stars).toBeLessThan(3);
      // 2-star boundary
      expect(calculateScore(level, twoStarMoves, twoStarTime, 0).stars).toBe(2);
      // 1-star floor on worst valid completion
      expect(calculateScore(level, level.maxMoves, level.timeLimit - 1, 3).stars).toBe(1);
    });
  }
});

describe('GRIDBREAK Phase 02 — Star Progression, Replay Rules & Save Migration', () => {
  it('enforces BOTH previous-level completion AND cumulative star requirements for unlocking', () => {
    let save = createDefaultSaveData();
    expect(getLevelUnlockStatus(save, 1).unlocked).toBe(true);
    expect(getLevelUnlockStatus(save, 2).unlocked).toBe(false);

    // Complete Level 1 with only 1 star -> Level 2 requires 2 stars, so it MUST stay locked
    save = recordLevelCompletion(save, 1, 1300, 1, 12, 70);
    expect(getTotalStars(save)).toBe(1);
    expect(save.unlockedLevels).toEqual([1]);
    expect(getLevelUnlockStatus(save, 2)).toMatchObject({
      unlocked: false,
      previousCompleted: true,
      requiredStars: 2,
      starsNeeded: 1,
    });

    // Replay Level 1 with 1 star again -> NO duplicate stars!
    save = recordLevelCompletion(save, 1, 1250, 1, 12, 68);
    expect(getTotalStars(save)).toBe(1);
    expect(save.levels[1].stars).toBe(1);
    expect(save.levels[1].bestScore).toBe(1300);

    // Replay Level 1 and earn 3 stars -> total updates by delta (+2 -> 3), Level 2 unlocks!
    save = recordLevelCompletion(save, 1, 2100, 3, 5, 14);
    expect(getTotalStars(save)).toBe(3);
    expect(save.levels[1].stars).toBe(3);
    expect(save.unlockedLevels).toEqual([1, 2]);
    expect(getLevelUnlockStatus(save, 2).unlocked).toBe(true);
    // Level 3 requires Level 2 completed AND 4 stars -> still locked
    expect(getLevelUnlockStatus(save, 3).unlocked).toBe(false);

    // Complete Level 2 with 1 star (total 4 stars >= 4) -> Level 3 unlocks!
    save = recordLevelCompletion(save, 2, 1400, 1, 22, 85);
    expect(getTotalStars(save)).toBe(4);
    expect(save.unlockedLevels).toEqual([1, 2, 3]);

    // Complete Level 3 with 1 star (total 5 stars < 6 required for L4) -> Level 4 stays locked!
    save = recordLevelCompletion(save, 3, 1450, 1, 24, 90);
    expect(getTotalStars(save)).toBe(5);
    expect(save.unlockedLevels).toEqual([1, 2, 3]);
    expect(getLevelUnlockStatus(save, 4).unlocked).toBe(false);

    // Replay earlier Level 2 and improve from 1 -> 3 stars (+2 delta -> total 7 >= 6) -> retroactively unlocks Level 4!
    save = recordLevelCompletion(save, 2, 2200, 3, 12, 25);
    expect(getTotalStars(save)).toBe(7);
    expect(save.unlockedLevels).toEqual([1, 2, 3, 4]);
    expect(getLevelUnlockStatus(save, 4).unlocked).toBe(true);
    // Level 5 still locked because Level 4 is not completed yet (and only 7/9 stars)
    expect(getLevelUnlockStatus(save, 5).unlocked).toBe(false);
  });

  it('validates progression all the way to Level 10 (25 stars required)', () => {
    let save = createDefaultSaveData();
    // Earn 3 stars on Levels 1..8 -> 24 stars total -> unlocks Level 9 (needs 22), NOT Level 10 (needs L9 + 25)
    for (let id = 1; id <= 8; id++) {
      save = recordLevelCompletion(save, id, 2000, 3, 10, 20);
    }
    expect(getTotalStars(save)).toBe(24);
    expect(save.unlockedLevels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(getLevelUnlockStatus(save, 10).unlocked).toBe(false);

    // Complete Level 9 with 1 star -> 24 + 1 = 25 stars + L9 completed -> unlocks Level 10!
    save = recordLevelCompletion(save, 9, 1500, 1, 30, 120);
    expect(getTotalStars(save)).toBe(25);
    expect(save.unlockedLevels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(getLevelUnlockStatus(save, 10).unlocked).toBe(true);
  });

  it('migrates legacy v1 LocalStorage saves safely, preserves previously unlocked levels, and resets cleanly', () => {
    const mem = createMemoryStorage();
    // Legacy pre-Phase-02 save: unlocked up to Level 5 with only 5 stars (old sequential unlock rule)
    const legacyV1Save = {
      unlockedLevels: [1, 2, 3, 4, 5],
      levels: {
        1: { completed: true, stars: 2, bestScore: 1800, bestMoves: 7, bestTime: 25 },
        2: { completed: true, stars: 1, bestScore: 1400, bestMoves: 18, bestTime: 70 },
        3: { completed: true, stars: 1, bestScore: 1350, bestMoves: 20, bestTime: 80 },
        4: { completed: true, stars: 1, bestScore: 1300, bestMoves: 22, bestTime: 90 },
      },
      settings: {
        soundEnabled: false,
        musicEnabled: true,
        animationsEnabled: true,
      },
      lastPlayedLevel: 5,
    };
    mem.setItem(STORAGE_KEY, JSON.stringify(legacyV1Save));

    const migrated = loadSaveData(mem);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    // All previously unlocked levels MUST remain unlocked!
    expect(migrated.unlockedLevels).toEqual([1, 2, 3, 4, 5]);
    // All stars, completed levels, best scores, settings retained
    expect(getTotalStars(migrated)).toBe(5);
    expect(getCompletedLevelsCount(migrated)).toBe(4);
    expect(migrated.levels[1].bestScore).toBe(1800);
    expect(migrated.settings.musicEnabled).toBe(true);
    expect(migrated.lastPlayedLevel).toBe(5);

    // Replaying Level 1 with lower stars keeps Level 5 unlocked and keeps best stars
    const afterReplay = recordLevelCompletion(migrated, 1, 1000, 1, 10, 50);
    expect(afterReplay.unlockedLevels).toEqual([1, 2, 3, 4, 5]);
    expect(afterReplay.levels[1].stars).toBe(2);
    expect(afterReplay.levels[1].bestScore).toBe(1800);

    // Persist and reload migrated save
    persistSaveData(afterReplay, mem);
    const reloaded = loadSaveData(mem);
    expect(reloaded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(reloaded.unlockedLevels).toEqual([1, 2, 3, 4, 5]);

    // Reset progress clears levels & unlocks back to [1], preserves settings
    const reset = resetProgressData(reloaded);
    expect(reset.unlockedLevels).toEqual([1]);
    expect(reset.levels).toEqual({});
    expect(getTotalStars(reset)).toBe(0);
    expect(reset.lastPlayedLevel).toBeNull();
    expect(reset.settings).toEqual(reloaded.settings);
  });
});
