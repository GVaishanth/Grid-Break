import { describe, expect, it } from 'vitest';
import {
  applyHintToBoard,
  calculateScore,
  createBoardFromLevel,
  evaluateCircuit,
  GRID_SIZE,
  interactWithTile,
  isInteractiveTile,
  minClicksToMatch,
  tileKey,
} from './circuit';
import { getLevelById, LEVEL_STAR_REQUIREMENTS, LEVELS, SECTORS } from './levels';
import {
  createDefaultSaveData,
  CURRENT_SCHEMA_VERSION,
  getBestTotalScore,
  getCompletedLevelsCount,
  getCompletionPercentage,
  getLevelUnlockStatus,
  getTotalStars,
  loadSaveData,
  persistSaveData,
  recordLevelCompletion,
  resetProgressData,
  STORAGE_KEY,
} from './storage';
import type { LevelConfig, Rotation, TileState, TileType } from './types';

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

function solveLevel(level: LevelConfig): { board: TileState[][]; clicks: number } {
  let board = createBoardFromLevel(level);
  let clicks = 0;
  for (const step of level.solutionPath) {
    const needed = minClicksToMatch(board[step.row][step.col], step);
    for (let i = 0; i < needed; i++) {
      const res = interactWithTile(board, step.row, step.col);
      expect(res.changed).toBe(true);
      board = res.board;
      clicks++;
    }
  }
  return { board, clicks };
}

describe('Phase 04 — Full 30-Level Campaign Audit & Regression Suite', () => {
  it('verifies complete 8-sector, 30-level campaign integrity and monotonic star curve', () => {
    expect(SECTORS).toHaveLength(8);
    expect(LEVELS).toHaveLength(30);

    // Every level 1..30 is assigned to exactly one sector
    const assigned = SECTORS.flatMap((s) => s.levelIds);
    expect(assigned).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));

    // Cumulative star thresholds are strictly non-decreasing and achievable (<= (id - 1) * 3)
    for (let id = 1; id <= 30; id++) {
      const req = LEVEL_STAR_REQUIREMENTS[id];
      expect(req).toBeGreaterThanOrEqual(0);
      expect(req).toBeLessThanOrEqual((id - 1) * 3);
      if (id > 1) {
        expect(req).toBeGreaterThan(LEVEL_STAR_REQUIREMENTS[id - 1]);
      }
    }
  });

  for (const level of LEVELS) {
    it(`Campaign Audit — Level ${String(level.id).padStart(2, '0')} (${level.name}): full solvability, multi-dest path coverage, hint/restart & determinism`, () => {
      const initial = createBoardFromLevel(level);
      expect(initial).toHaveLength(GRID_SIZE);
      for (const row of initial) {
        expect(row).toHaveLength(GRID_SIZE);
      }

      // Collect destinations & validate teleporter pairing on initial board
      const destKeys: string[] = [];
      const portalCounts = new Map<string, number>();
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          const cell = initial[r][c];
          if (cell.type === 'destination') destKeys.push(tileKey(r, c));
          if (cell.type === 'teleporter') {
            const pairId = cell.properties?.pairId ?? 'A';
            portalCounts.set(pairId, (portalCounts.get(pairId) ?? 0) + 1);
          }
        }
      }
      expect(destKeys.length).toBeGreaterThanOrEqual(1);
      for (const count of portalCounts.values()) {
        expect(count).toBe(2);
      }

      // No false-positive victory on start
      const initEval = evaluateCircuit(initial);
      expect(initEval.circuitStatus).toBe('stable');
      expect(initEval.isWon).toBe(false);

      // Click-by-click solution replay wins in exact parMoves
      const { board: solved, clicks } = solveLevel(level);
      expect(clicks).toBe(level.parMoves);

      const solvedBeforeJson = JSON.stringify(solved);
      const eval1 = evaluateCircuit(solved);
      const eval2 = evaluateCircuit(solved);

      // Pure & deterministic repeated evaluation
      expect(JSON.stringify(solved)).toBe(solvedBeforeJson);
      expect(eval1.circuitStatus).toBe('stable');
      expect(eval1.faultyTiles.size).toBe(0);
      expect(eval1.isWon).toBe(true);
      expect(eval2.isWon).toBe(true);
      expect(eval2.tickCount).toBe(eval1.tickCount);

      // BUG-07 Regression: EVERY destination on multi-destination boards (L11, L29) must appear in winningPath
      for (const dk of destKeys) {
        expect(eval1.winningPath).toContain(dk);
      }

      // Disconnecting the final interactive tile on the solution path prevents false-positive victory
      const lastInteractive = [...level.solutionPath]
        .reverse()
        .find((s) => isInteractiveTile(solved[s.row][s.col]));
      expect(lastInteractive).toBeDefined();
      const disrupted = interactWithTile(solved, lastInteractive!.row, lastInteractive!.col).board;
      expect(evaluateCircuit(disrupted).isWon).toBe(false);

      // Hint system solves cleanly from initial state
      let hintBoard = createBoardFromLevel(level);
      let steps = 0;
      while (!evaluateCircuit(hintBoard).isWon && steps < 40) {
        const next = applyHintToBoard(hintBoard, level);
        expect(next.hintedTile).not.toBeNull();
        hintBoard = next.board;
        steps++;
      }
      expect(evaluateCircuit(hintBoard).isWon).toBe(true);

      // Restart returns clean unsolved initial board
      expect(evaluateCircuit(createBoardFromLevel(level)).isWon).toBe(false);

      // Star calculation consistency
      const s3 = calculateScore(level, level.parMoves, level.parTime, 0);
      const s2 = calculateScore(level, level.starTargets.twoStarMoves, level.starTargets.twoStarTime, 0);
      const s1 = calculateScore(level, level.maxMoves, level.timeLimit - 1, 3);
      expect(s3.stars).toBe(3);
      expect(s2.stars).toBe(2);
      expect(s1.stars).toBe(1);
      expect(s3.totalScore).toBeGreaterThanOrEqual(s2.totalScore);
      expect(s2.totalScore).toBeGreaterThanOrEqual(s1.totalScore);
    });
  }
});

describe('Phase 04 — Engine Fault Safety & Performance Benchmarks', () => {
  it('guarantees invalid topologies and oscillation faults NEVER produce a false-positive win even if a destination receives HIGH', () => {
    // Valid Source -> Destination row PLUS an unrelated unpaired teleporter on row 2 -> MUST NOT WIN!
    const board: TileState[][] = Array.from({ length: 3 }, (_, r) =>
      Array.from({ length: 3 }, (_, c) => ({
        row: r,
        col: c,
        type: 'empty' as TileType,
        rotation: 0 as Rotation,
        visualRotation: 0,
      }))
    );
    board[0][0] = { row: 0, col: 0, type: 'source', rotation: 90, visualRotation: 90 };
    board[0][1] = { row: 0, col: 1, type: 'straight', rotation: 90, visualRotation: 90 };
    board[0][2] = { row: 0, col: 2, type: 'destination', rotation: 270, visualRotation: 270 };
    board[2][1] = {
      row: 2,
      col: 1,
      type: 'teleporter',
      rotation: 0,
      visualRotation: 0,
      properties: { pairId: 'Z' },
    };

    const res = evaluateCircuit(board);
    expect(res.circuitStatus).toBe('invalid_topology');
    expect(res.tileSignals.get('0,2')).toBe('high');
    expect(res.isWon).toBe(false);
  });

  it('evaluates complex endgame circuits (Levels 25–30) rapidly within frame budget', () => {
    const complexSolved = [25, 26, 27, 28, 29, 30].map((id) => solveLevel(getLevelById(id)!).board);

    const start = performance.now();
    for (let iter = 0; iter < 50; iter++) {
      for (const board of complexSolved) {
        const res = evaluateCircuit(board);
        expect(res.isWon).toBe(true);
      }
    }
    const elapsedMs = performance.now() - start;
    // 300 full complex endgame evaluations should stay well within 60fps frame budget (<4ms/eval avg)
    expect(elapsedMs).toBeLessThan(1200);
  });
});

describe('Phase 04 — Complete Save Migration Matrix (v1, v2, v3, v4 & Corrupted Saves)', () => {
  it('migrates v1 -> v4 safely preserving previously unlocked levels even below current star thresholds', () => {
    const mem = createMemoryStorage();
    mem.setItem(
      STORAGE_KEY,
      JSON.stringify({
        unlockedLevels: [1, 2, 3, 4],
        levels: {
          1: { completed: true, stars: 1, bestScore: 1300, bestMoves: 9, bestTime: 50 },
          2: { completed: true, stars: 1, bestScore: 1400, bestMoves: 20, bestTime: 80 },
          3: { completed: true, stars: 1, bestScore: 1500, bestMoves: 22, bestTime: 85 },
        },
        settings: { soundEnabled: false, musicEnabled: false, animationsEnabled: false },
      })
    );

    const loaded = loadSaveData(mem);
    expect(loaded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(loaded.unlockedLevels).toEqual([1, 2, 3, 4]);
    expect(getTotalStars(loaded)).toBe(3);
    expect(getBestTotalScore(loaded)).toBe(4200);
    expect(loaded.settings).toEqual({
      soundEnabled: false,
      musicEnabled: false,
      animationsEnabled: false,
    });
  });

  it('migrates v2 -> v4 and v3 -> v4 safely with partial and maximum campaign progress', () => {
    const mem = createMemoryStorage();

    // v2 save with all 10 Phase 02 levels at 3★ (30 stars) -> automatically unlocks Level 11 on load!
    const v2Levels: Record<number, { completed: boolean; stars: number; bestScore: number; bestMoves: number; bestTime: number }> = {};
    for (let id = 1; id <= 10; id++) {
      v2Levels[id] = { completed: true, stars: 3, bestScore: 2200, bestMoves: 10, bestTime: 25 };
    }
    mem.setItem(
      STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 2,
        unlockedLevels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        levels: v2Levels,
        settings: { soundEnabled: true, musicEnabled: true, animationsEnabled: true },
        lastPlayedLevel: 10,
      })
    );
    const fromV2 = loadSaveData(mem);
    expect(fromV2.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(getTotalStars(fromV2)).toBe(30);
    expect(fromV2.unlockedLevels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(getLevelUnlockStatus(fromV2, 12).unlocked).toBe(false);

    // v3 save with all 20 Phase 03C levels at 3★ (60 stars) -> automatically unlocks Level 21 on load!
    const v3Levels: Record<number, { completed: boolean; stars: number; bestScore: number; bestMoves: number; bestTime: number }> = {};
    for (let id = 1; id <= 20; id++) {
      v3Levels[id] = { completed: true, stars: 3, bestScore: 2300, bestMoves: 12, bestTime: 30 };
    }
    mem.setItem(
      STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 3,
        unlockedLevels: Array.from({ length: 20 }, (_, i) => i + 1),
        levels: v3Levels,
        settings: { soundEnabled: true, musicEnabled: false, animationsEnabled: true },
        lastPlayedLevel: 20,
      })
    );
    const fromV3 = loadSaveData(mem);
    expect(fromV3.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(getTotalStars(fromV3)).toBe(60);
    expect(fromV3.unlockedLevels).toEqual(Array.from({ length: 21 }, (_, i) => i + 1));
    expect(getLevelUnlockStatus(fromV3, 22).unlocked).toBe(false);

    // Full v4 maximum progress save (30/30 levels, 90/90 stars) round-trips with zero loss
    let full = fromV3;
    for (let id = 21; id <= 30; id++) {
      full = recordLevelCompletion(full, id, 2600, 3, 18, 50);
    }
    persistSaveData(full, mem);
    const reloadedV4 = loadSaveData(mem);
    expect(reloadedV4.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(getCompletedLevelsCount(reloadedV4)).toBe(30);
    expect(getCompletionPercentage(reloadedV4, 30)).toBe(100);
    expect(getTotalStars(reloadedV4)).toBe(90);
    expect(reloadedV4.unlockedLevels).toHaveLength(30);

    // Reset progress clears cleanly
    const wiped = resetProgressData(reloadedV4);
    expect(wiped.unlockedLevels).toEqual([1]);
    expect(getTotalStars(wiped)).toBe(0);
    expect(wiped.settings).toEqual(reloadedV4.settings);
  });

  it('recovers cleanly from corrupted LocalStorage JSON without throwing', () => {
    const mem = createMemoryStorage();
    mem.setItem(STORAGE_KEY, '{corrupt json!!!');
    const recovered = loadSaveData(mem);
    expect(recovered).toEqual(createDefaultSaveData());
  });
});
