import { describe, expect, it } from 'vitest';
import {
  ARCADE_STORAGE_KEY,
  buildTimeAttackPuzzles,
  calculateEndlessStageScore,
  calculateTimeAttackScore,
  createDefaultArcadeSave,
  evaluateTimeAttackMedal,
  generateEndlessStage,
  getEndlessTierForStage,
  getTimeAttackMedalsEarned,
  hashGridLayout,
  loadArcadeSave,
  recordEndlessRun,
  recordTimeAttackRun,
  TIME_ATTACK_SETS,
  validateArcadePuzzle,
} from './arcadeModes';
import {
  createBoardFromLevel,
  evaluateCircuit,
  interactWithTile,
  minClicksToMatch,
} from './circuit';
import { FORGE_STORAGE_KEY } from './forge';
import { REPLAY_STORAGE_KEY } from './replay';
import {
  createDefaultSaveData,
  getTotalStars,
  loadSaveData,
  persistSaveData,
  recordLevelCompletion,
  STORAGE_KEY,
} from './storage';
import type { LevelConfig } from './types';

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

function solveByClicks(puzzle: LevelConfig): number {
  let board = createBoardFromLevel(puzzle);
  expect(evaluateCircuit(board).isWon).toBe(false);
  let clicks = 0;
  for (const step of puzzle.solutionPath) {
    const needed = minClicksToMatch(board[step.row][step.col], step);
    for (let i = 0; i < needed; i++) {
      const next = interactWithTile(board, step.row, step.col);
      expect(next.changed).toBe(true);
      board = next.board;
      clicks++;
    }
  }
  const ev = evaluateCircuit(board);
  expect(ev.circuitStatus).toBe('stable');
  expect(ev.faultyTiles.size).toBe(0);
  expect(ev.isWon).toBe(true);
  return clicks;
}

describe('Phase 10 — Endless Mode Deterministic Generation, Progression & Solvability', () => {
  it('generates identical stages for the same run seed and distinct stages for different seeds', () => {
    const a1 = generateEndlessStage('ENDLESS-TEST42', 4);
    const a2 = generateEndlessStage('ENDLESS-TEST42', 4);
    const b1 = generateEndlessStage('ENDLESS-OTHER9', 4);

    expect(JSON.stringify(a1)).toBe(JSON.stringify(a2));
    expect(JSON.stringify(a1.initialGrid)).not.toBe(JSON.stringify(b1.initialGrid));
  });

  it('progresses smoothly across all 5 difficulty tiers over 15 stages with zero duplicates, non-trivial par, and full click solvability', () => {
    expect(getEndlessTierForStage(1)).toBe('INITIATION');
    expect(getEndlessTierForStage(3)).toBe('SYNAPTIC');
    expect(getEndlessTierForStage(6)).toBe('BIFURCATION');
    expect(getEndlessTierForStage(9)).toBe('QUANTUM');
    expect(getEndlessTierForStage(12)).toBe('SINGULARITY');

    const seenHashes = new Set<string>();
    const tiersSeen = new Set<string>();
    const stage1 = generateEndlessStage('ENDLESS-RUN77', 1);
    const stage15 = generateEndlessStage('ENDLESS-RUN77', 15);
    expect(stage15.timeLimit).toBeLessThan(stage1.timeLimit);

    for (let stage = 1; stage <= 15; stage++) {
      const puzzle = generateEndlessStage('ENDLESS-RUN77', stage, seenHashes);
      const layoutHash = hashGridLayout(puzzle.initialGrid);
      expect(seenHashes.has(layoutHash)).toBe(false);
      seenHashes.add(layoutHash);
      tiersSeen.add(puzzle.tier);

      expect(validateArcadePuzzle(puzzle, 5)).toBe(true);
      const clicks = solveByClicks(puzzle);
      expect(clicks).toBe(puzzle.parMoves);
    }

    expect(tiersSeen).toEqual(
      new Set(['INITIATION', 'SYNAPTIC', 'BIFURCATION', 'QUANTUM', 'SINGULARITY'])
    );
  });

  it('computes Endless stage scoring with stage multipliers, efficiency, speed, and hint penalties', () => {
    const s1 = generateEndlessStage('ENDLESS-SCORE1', 1);
    const s10 = generateEndlessStage('ENDLESS-SCORE1', 10);

    const fastOptimal = calculateEndlessStageScore(s1, s1.parMoves, 10, 0);
    const slowWithHints = calculateEndlessStageScore(s1, s1.parMoves + 6, s1.timeLimit - 5, 2);
    const deepStage = calculateEndlessStageScore(s10, s10.parMoves, 15, 0);

    expect(fastOptimal.stageScore).toBeGreaterThan(slowWithHints.stageScore);
    expect(deepStage.multiplier).toBeGreaterThan(fastOptimal.multiplier);
    expect(deepStage.stageScore).toBeGreaterThan(fastOptimal.stageScore);
  });
});

describe('Phase 10 — Time Attack Fixed Sets, Medals & Scoring', () => {
  it('builds deterministic, verified, click-solvable fixed puzzle sets for all 3 gauntlets', () => {
    expect(TIME_ATTACK_SETS).toHaveLength(3);

    for (const setDef of TIME_ATTACK_SETS) {
      const runA = buildTimeAttackPuzzles(setDef.id);
      const runB = buildTimeAttackPuzzles(setDef.id);
      expect(runA).toHaveLength(setDef.puzzleCount);
      expect(JSON.stringify(runA)).toBe(JSON.stringify(runB));

      for (const puzzle of runA) {
        expect(validateArcadePuzzle(puzzle, 5)).toBe(true);
        expect(solveByClicks(puzzle)).toBe(puzzle.parMoves);
      }
    }
  });

  it('awards exact Platinum, Gold, Silver, Bronze, and None medals and scales Time Attack score monotonically', () => {
    const sprint = TIME_ATTACK_SETS[0]; // plat<=55, gold<=85, silver<=115, bronze<=150
    expect(evaluateTimeAttackMedal(sprint, 50, true)).toBe('PLATINUM');
    expect(evaluateTimeAttackMedal(sprint, 75, true)).toBe('GOLD');
    expect(evaluateTimeAttackMedal(sprint, 105, true)).toBe('SILVER');
    expect(evaluateTimeAttackMedal(sprint, 145, true)).toBe('BRONZE');
    expect(evaluateTimeAttackMedal(sprint, 151, true)).toBe('NONE');
    expect(evaluateTimeAttackMedal(sprint, 40, false)).toBe('NONE');

    const plat = calculateTimeAttackScore(sprint, 30, 30, 50, 0, true);
    const gold = calculateTimeAttackScore(sprint, 35, 30, 75, 0, true);
    const fail = calculateTimeAttackScore(sprint, 40, 30, 150, 1, false);

    expect(plat.medal).toBe('PLATINUM');
    expect(gold.medal).toBe('GOLD');
    expect(plat.totalScore).toBeGreaterThan(gold.totalScore);
    expect(fail.totalScore).toBe(0);
    expect(fail.medal).toBe('NONE');
  });
});

describe('Phase 10 — Isolated Arcade Persistence & Campaign Safety', () => {
  it('persists Endless and Time Attack personal bests under isolated storage key without touching campaign progress', () => {
    const mem = createMemoryStorage();
    expect(ARCADE_STORAGE_KEY).not.toBe(STORAGE_KEY);
    expect(ARCADE_STORAGE_KEY).not.toBe(FORGE_STORAGE_KEY);
    expect(ARCADE_STORAGE_KEY).not.toBe(REPLAY_STORAGE_KEY);

    // Seed campaign progress first
    let campaign = createDefaultSaveData();
    campaign = recordLevelCompletion(campaign, 1, 2100, 3, 5, 14);
    persistSaveData(campaign, mem);

    let arcade = createDefaultArcadeSave();

    // Endless Run #1 (5 stages, 8400 score)
    const r1 = recordEndlessRun(
      arcade,
      { levelsCleared: 5, runScore: 8400, totalMoves: 72, totalTimeSeconds: 180, seed: 'ENDLESS-AAA111' },
      mem
    );
    expect(r1.isNewRecord).toBe(true);
    arcade = r1.data;

    // Worse Endless Run #2 must NOT overwrite bestScore/highestLevel
    const r2 = recordEndlessRun(
      arcade,
      { levelsCleared: 2, runScore: 2200, totalMoves: 30, totalTimeSeconds: 65, seed: 'ENDLESS-BBB222' },
      mem
    );
    expect(r2.isNewRecord).toBe(false);
    arcade = r2.data;
    expect(arcade.endless.highestLevel).toBe(5);
    expect(arcade.endless.bestScore).toBe(8400);
    expect(arcade.endless.runsPlayed).toBe(2);
    expect(arcade.endless.totalLevelsCleared).toBe(7);

    // Time Attack Run #1 (SILVER) then improved Run #2 (GOLD) then slower Run #3 (BRONZE)
    arcade = recordTimeAttackRun(
      arcade,
      { setId: 'voltage-sprint', score: 4900, elapsedSeconds: 100, totalMoves: 44, medal: 'SILVER' },
      mem
    ).data;
    arcade = recordTimeAttackRun(
      arcade,
      { setId: 'voltage-sprint', score: 6200, elapsedSeconds: 72, totalMoves: 38, medal: 'GOLD' },
      mem
    ).data;
    const worseTa = recordTimeAttackRun(
      arcade,
      { setId: 'voltage-sprint', score: 3800, elapsedSeconds: 135, totalMoves: 55, medal: 'BRONZE' },
      mem
    );
    expect(worseTa.isNewBest).toBe(false);

    // Reload from LocalStorage
    const reloaded = loadArcadeSave(mem);
    expect(reloaded.endless.bestScore).toBe(8400);
    expect(reloaded.endless.bestSeed).toBe('ENDLESS-AAA111');
    expect(reloaded.timeAttack['voltage-sprint']).toMatchObject({
      completedCount: 3,
      bestScore: 6200,
      bestTimeSeconds: 72,
      bestMoves: 38,
      bestMedal: 'GOLD',
    });
    expect(getTimeAttackMedalsEarned(reloaded)).toBe(1);

    // Campaign save remains 100% untouched
    expect(getTotalStars(loadSaveData(mem))).toBe(3);

    // Corrupted Arcade LocalStorage recovers cleanly
    mem.setItem(ARCADE_STORAGE_KEY, 'not-valid-json');
    expect(loadArcadeSave(mem)).toEqual(createDefaultArcadeSave());
  });
});
