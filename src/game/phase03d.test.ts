import { describe, expect, it } from 'vitest';
import {
  calculateScore,
  createBoardFromLevel,
  evaluateCircuit,
  GRID_SIZE,
  interactWithTile,
  minClicksToMatch,
  tileKey,
} from './circuit';
import {
  getLevelById,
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
import type { LevelConfig, TileState } from './types';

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

function solveLevelByPlayerClicks(level: LevelConfig): {
  board: TileState[][];
  clicks: number;
} {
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

const PHASE03D_LEVELS = LEVELS.filter((l) => l.id >= 21 && l.id <= 30);

describe('Phase 03D — 30-Level Campaign Architecture & Sectors 07–08 Validation', () => {
  it('completes all 8 sectors and 30 levels with exact names and cumulative star thresholds', () => {
    expect(LEVELS).toHaveLength(30);
    expect(SECTORS).toHaveLength(8);
    expect(SECTORS.map((s) => `${s.code} — ${s.name}`)).toEqual([
      'SECTOR 01 — INITIATION',
      'SECTOR 02 — CONVERGENCE',
      'SECTOR 03 — OVERLOAD',
      'SECTOR 04 — CORE BREACH',
      'SECTOR 05 — SYNAPTIC',
      'SECTOR 06 — QUANTUM',
      'SECTOR 07 — CRITICAL',
      'SECTOR 08 — SINGULARITY',
    ]);

    expect(getLevelsBySector(7).map((l) => l.id)).toEqual([21, 22, 23, 24, 25]);
    expect(getLevelsBySector(8).map((l) => l.id)).toEqual([26, 27, 28, 29, 30]);

    expect(PHASE03D_LEVELS.map((l) => l.name)).toEqual([
      'EXCLUSIVE PATH',
      'INTERFERENCE GRID',
      'CASCADE DELAY',
      'LOGIC LABYRINTH',
      'CRITICAL MASS',
      'EVENT HORIZON',
      'PARADOX LOOP',
      'NEURAL CASCADE',
      'OMEGA CONDUIT',
      'SINGULARITY',
    ]);

    expect(PHASE03D_LEVELS.map((l) => l.requiredStars)).toEqual([
      53, 56, 59, 62, 65, 68, 71, 74, 77, 80,
    ]);

    for (const lvl of PHASE03D_LEVELS) {
      expect(LEVEL_STAR_REQUIREMENTS[lvl.id]).toBe(lvl.requiredStars);
      expect(lvl.introducedMechanics?.length).toBeGreaterThan(0);
    }
  });

  for (const level of PHASE03D_LEVELS) {
    it(`Level ${level.id} (${level.name}): valid 7x7 board, unsolved start, valid obstacles, and verified Phase 03B engine solution`, () => {
      const initial = createBoardFromLevel(level);
      expect(initial).toHaveLength(GRID_SIZE);
      for (const row of initial) {
        expect(row).toHaveLength(GRID_SIZE);
      }

      // Obstacles never overlap solutionPath
      const solKeys = new Set(level.solutionPath.map((s) => tileKey(s.row, s.col)));
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          if (initial[r][c].type === 'obstacle') {
            expect(solKeys.has(tileKey(r, c))).toBe(false);
          }
        }
      }

      // Starts unsolved and stable
      const initEval = evaluateCircuit(initial);
      expect(initEval.circuitStatus).toBe('stable');
      expect(initEval.isWon).toBe(false);

      // Solves deterministically in exact parMoves
      const { board: solvedBoard, clicks } = solveLevelByPlayerClicks(level);
      expect(clicks).toBe(level.parMoves);
      expect(level.parMoves).toBeGreaterThan(0);
      expect(level.maxMoves).toBeGreaterThan(level.parMoves);

      const solvedEval = evaluateCircuit(solvedBoard);
      expect(solvedEval.circuitStatus).toBe('stable');
      expect(solvedEval.faultyTiles.size).toBe(0);
      expect(solvedEval.isWon).toBe(true);

      // Star scoring boundaries work
      expect(
        calculateScore(level, level.starTargets.threeStarMoves, level.starTargets.threeStarTime, 0)
          .stars
      ).toBe(3);
      expect(
        calculateScore(level, level.starTargets.twoStarMoves, level.starTargets.twoStarTime, 0)
          .stars
      ).toBe(2);
      expect(calculateScore(level, level.maxMoves, level.timeLimit - 1, 3).stars).toBe(1);
    });
  }
});

describe('Phase 03D — Mechanic Necessity, XOR Truth Tables, Capacitors, Portals & Feedback Loops', () => {
  it('L21 (EXCLUSIVE PATH): verifies full XOR truth table in live level layout', () => {
    const level = getLevelById(21)!;
    const { board } = solveLevelByPlayerClicks(level);
    const winEval = evaluateCircuit(board);
    expect(winEval.isWon).toBe(true);
    expect(winEval.trace.gateInputs.get('3,5')).toEqual({ N: 'high', S: 'low' });

    // HIGH + HIGH (flip lower switch (5,3) ON) -> XOR outputs LOW -> fails!
    const hiHi = interactWithTile(board, 5, 3).board;
    const hiHiEval = evaluateCircuit(hiHi);
    expect(hiHiEval.isWon).toBe(false);
    expect(hiHiEval.tileSignals.get('3,5')).toBe('low');

    // LOW + LOW (flip upper switch (1,3) OFF) -> XOR outputs LOW -> fails!
    const loLo = interactWithTile(board, 1, 3).board;
    const loLoEval = evaluateCircuit(loLo);
    expect(loLoEval.isWon).toBe(false);
    expect(loLoEval.tileSignals.get('3,5')).toBe('low');

    // HIGH + OFF (break lower wire (5,2)) -> undriven input rejected -> XOR outputs OFF -> fails!
    const hiOff = interactWithTile(board, 5, 2).board;
    const hiOffEval = evaluateCircuit(hiOff);
    expect(hiOffEval.isWon).toBe(false);
    expect(hiOffEval.trace.gateInputs.get('3,5')).toEqual({ N: 'high', S: 'off' });
    expect(hiOffEval.tileSignals.get('3,5')).toBeUndefined();
  });

  it('L22 (INTERFERENCE GRID): requires Splitter fanout, XOR conflict avoidance, and final AND gate', () => {
    const { board } = solveLevelByPlayerClicks(getLevelById(22)!);
    expect(evaluateCircuit(board).isWon).toBe(true);

    // Turning middle switch (2,2) ON causes HIGH+HIGH conflict on XOR -> fails!
    expect(evaluateCircuit(interactWithTile(board, 2, 2).board).isWon).toBe(false);
    // Turning bottom switch (5,3) OFF starves final AND -> fails!
    expect(evaluateCircuit(interactWithTile(board, 5, 3).board).isWon).toBe(false);
    // Misaligning Splitter #2 (2,1) breaks upper/middle split -> fails!
    expect(evaluateCircuit(interactWithTile(board, 2, 1).board).isWon).toBe(false);
  });

  it('L23 (CASCADE DELAY): synchronizes 3 Capacitors across 5 deterministic discrete ticks (0..4)', () => {
    const { board } = solveLevelByPlayerClicks(getLevelById(23)!);
    const snapshot = JSON.stringify(board);

    const e1 = evaluateCircuit(board);
    const e2 = evaluateCircuit(board);
    expect(JSON.stringify(board)).toBe(snapshot);
    expect(e1.isWon).toBe(true);
    expect(e1.tickCount).toBe(5); // Ticks 0, 1, 2, 3, 4
    expect(e2.tickCount).toBe(5);
    expect(e1.trace.tickHistory.map((t) => t.capacitorCharges['1,2'])).toEqual([0, 1, 2, 2, 2]);
    expect(e1.trace.tickHistory.map((t) => t.capacitorCharges['1,4'])).toEqual([0, 0, 0, 1, 2]);
    expect(e1.trace.tickHistory.map((t) => t.capacitorCharges['5,3'])).toEqual([0, 1, 2, 3, 4]);

    // Breaking any of the 3 capacitors prevents winning
    expect(evaluateCircuit(interactWithTile(board, 1, 2).board).isWon).toBe(false);
    expect(evaluateCircuit(interactWithTile(board, 1, 4).board).isWon).toBe(false);
    expect(evaluateCircuit(interactWithTile(board, 5, 3).board).isWon).toBe(false);
  });

  it('L24 (LOGIC LABYRINTH) & L25 (CRITICAL MASS): require every combined logic stage', () => {
    // L24
    const l24 = solveLevelByPlayerClicks(getLevelById(24)!).board;
    expect(evaluateCircuit(l24).isWon).toBe(true);
    for (const [r, c] of [
      [1, 2], // Diode
      [3, 2], // Switch OFF
      [3, 3], // Inverter #1
      [2, 4], // AND Gate
      [5, 3], // Inverter #2
      [4, 5], // XOR Gate
    ]) {
      expect(evaluateCircuit(interactWithTile(l24, r, c).board).isWon).toBe(false);
    }

    // L25 (Sector 07 Boss)
    const l25 = solveLevelByPlayerClicks(getLevelById(25)!).board;
    const l25Eval = evaluateCircuit(l25);
    expect(l25Eval.isWon).toBe(true);
    expect(l25Eval.tickCount).toBe(5); // Cap #1 (2) -> AND -> Cap #2 (2) = 5 ticks (0..4)
    expect(l25Eval.trace.gateInputs.get('2,4')).toEqual({ N: 'high', S: 'high' });
    expect(l25Eval.trace.gateInputs.get('4,5')).toEqual({ N: 'high', S: 'low' });

    // Toggling Rail 3 Switch (5,2) OFF makes Inverter #2 emit HIGH -> XOR gets HIGH+HIGH conflict -> fails!
    const l25Conflict = evaluateCircuit(interactWithTile(l25, 5, 2).board);
    expect(l25Conflict.isWon).toBe(false);
    expect(l25Conflict.tileSignals.get('4,5')).toBe('low');

    // Breaking Cap #1 (1,2), Diode (1,3), Inverter #1 (3,3), or Cap #2 (3,5) each fail
    for (const [r, c] of [
      [1, 2],
      [1, 3],
      [3, 3],
      [3, 5],
    ]) {
      expect(evaluateCircuit(interactWithTile(l25, r, c).board).isWon).toBe(false);
    }
  });

  it('L26 (EVENT HORIZON): validates 3 teleporter pairs (A, B, C) and 4 mandatory Diodes across sealed walls', () => {
    const { board } = solveLevelByPlayerClicks(getLevelById(26)!);
    const res = evaluateCircuit(board);
    expect(res.circuitStatus).toBe('stable');
    expect(res.isWon).toBe(true);

    // Reversing any of the 4 diodes or rotating any portal breaks victory
    for (const [r, c] of [
      [2, 0],
      [1, 3],
      [1, 6],
      [5, 5],
      [3, 1],
      [2, 3],
      [2, 5],
    ]) {
      expect(evaluateCircuit(interactWithTile(board, r, c).board).isWon).toBe(false);
    }
  });

  it('L27 (PARADOX LOOP): triggers real oscillation_fault when feedback Diode points backward, and stabilizes cleanly when reversed', () => {
    const level = getLevelById(27)!;
    const { board: solved } = solveLevelByPlayerClicks(level);
    const stableEval = evaluateCircuit(solved);
    expect(stableEval.circuitStatus).toBe('stable');
    expect(stableEval.isWon).toBe(true);
    expect(stableEval.trace.blockedPorts.get('2,3')?.has('E')).toBe(true);

    // Rotate feedback-isolation Diode (2,3) 180deg back to 270 (pointing W into Splitter) -> triggers real oscillation_fault!
    let oscillating = interactWithTile(solved, 2, 3).board;
    oscillating = interactWithTile(oscillating, 2, 3).board;
    const oscEval = evaluateCircuit(oscillating);
    expect(oscEval.circuitStatus).toBe('oscillation_fault');
    expect(oscEval.faultyTiles.has('3,3')).toBe(true);
    expect(oscEval.isWon).toBe(false);
  });

  it('L28 (NEURAL CASCADE), L29 (OMEGA CONDUIT) & L30 (SINGULARITY): verify complete advanced-mechanic integration & necessity', () => {
    // L28
    const l28 = solveLevelByPlayerClicks(getLevelById(28)!).board;
    expect(evaluateCircuit(l28).isWon).toBe(true);
    for (const [r, c] of [
      [2, 1], // Inv #1
      [4, 1], // Cap
      [1, 2], // Portal A
      [5, 2], // Portal B
      [2, 5], // XOR
      [5, 5], // AND
    ]) {
      expect(evaluateCircuit(interactWithTile(l28, r, c).board).isWon).toBe(false);
    }

    // L29 (Dual gated destinations: XOR -> Dest #1 and AND -> Dest #2)
    const l29 = solveLevelByPlayerClicks(getLevelById(29)!).board;
    const l29Eval = evaluateCircuit(l29);
    expect(l29Eval.isWon).toBe(true);
    expect(l29Eval.tileSignals.get('0,5')).toBe('high');
    expect(l29Eval.tileSignals.get('6,5')).toBe('high');
    expect(l29Eval.tickCount).toBe(5);
    for (const [r, c] of [
      [2, 1], // Cap #1
      [4, 1], // Switch OFF
      [2, 4], // Diode
      [3, 4], // Cap #2
      [4, 6], // Inverter
      [1, 5], // XOR
      [5, 5], // AND
    ]) {
      expect(evaluateCircuit(interactWithTile(l29, r, c).board).isWon).toBe(false);
    }

    // L30 (SINGULARITY — Final Campaign Boss: 4 portal pairs A/B/C/D + all 7 mechanics!)
    const l30 = solveLevelByPlayerClicks(getLevelById(30)!).board;
    const before = JSON.stringify(l30);
    const l30Eval = evaluateCircuit(l30);
    const l30EvalRepeat = evaluateCircuit(l30);

    expect(JSON.stringify(l30)).toBe(before);
    expect(l30Eval.circuitStatus).toBe('stable');
    expect(l30Eval.isWon).toBe(true);
    expect(l30Eval.tickCount).toBe(6); // Cap #1 (2 ticks) -> XOR -> Cap #2 (3 ticks) = 6 ticks (0..5)
    expect(l30EvalRepeat.tickCount).toBe(6);
    expect(l30Eval.trace.gateInputs.get('2,5')).toEqual({ N: 'high', S: 'low' });
    expect(l30Eval.trace.gateInputs.get('5,5')).toEqual({ N: 'high', S: 'high' });

    // Confirm all 4 portal pairs (A, B, C, D) exist with exact count === 2
    const portalCounts = new Map<string, number>();
    for (const row of l30) {
      for (const cell of row) {
        if (cell.type === 'teleporter') {
          const id = cell.properties?.pairId ?? '';
          portalCounts.set(id, (portalCounts.get(id) ?? 0) + 1);
        }
      }
    }
    expect(Object.fromEntries(portalCounts)).toEqual({ A: 2, B: 2, C: 2, D: 2 });

    // Every critical mechanic in Level 30 is strictly necessary
    for (const [r, c] of [
      [3, 1], // Splitter #1
      [2, 1], // Cap #1
      [1, 0], // Portal A
      [4, 1], // Switch OFF
      [5, 0], // Portal B
      [6, 1], // Portal D
      [1, 3], // Diode #1
      [2, 3], // Portal C
      [5, 3], // Inverter
      [6, 4], // Diode #3
      [1, 5], // Diode #2
      [2, 5], // XOR
      [3, 6], // Cap #2
      [5, 5], // AND
    ]) {
      expect(evaluateCircuit(interactWithTile(l30, r, c).board).isWon).toBe(false);
    }
  });
});

describe('Phase 03D — 30-Level Star Progression, Save Migration & Selector Coverage', () => {
  it('enforces all cumulative star thresholds (53..80), previous-level completion, and replay delta scoring up to Level 30', () => {
    let save = createDefaultSaveData();

    // Complete Levels 1..20 with 52 stars total (12×3★ + 8×2★ = 52 < 53 required for L21)
    for (let id = 1; id <= 12; id++) {
      save = recordLevelCompletion(save, id, 2000, 3, 10, 20);
    }
    for (let id = 13; id <= 20; id++) {
      save = recordLevelCompletion(save, id, 1700, 2, 18, 60);
    }
    expect(getTotalStars(save)).toBe(52);
    expect(getLevelUnlockStatus(save, 21)).toMatchObject({
      unlocked: false,
      previousCompleted: true,
      requiredStars: 53,
      starsNeeded: 1,
    });

    // Replay Level 13 with 2 stars again -> NO duplicate stars!
    save = recordLevelCompletion(save, 13, 1600, 2, 18, 60);
    expect(getTotalStars(save)).toBe(52);

    // Replay Level 13 and improve 2 -> 3 stars (+1 delta -> 53 total) -> unlocks Level 21!
    save = recordLevelCompletion(save, 13, 2100, 3, 12, 35);
    expect(getTotalStars(save)).toBe(53);
    expect(getLevelUnlockStatus(save, 21).unlocked).toBe(true);

    // Even if we earn 60/60 stars on Levels 1..20, Level 22 stays locked until Level 21 is completed!
    for (let id = 14; id <= 20; id++) {
      save = recordLevelCompletion(save, id, 2200, 3, 14, 40);
    }
    expect(getTotalStars(save)).toBe(60);
    expect(getLevelUnlockStatus(save, 22)).toMatchObject({
      unlocked: false,
      previousCompleted: false,
      requiredStars: 56,
      starsNeeded: 0,
    });

    // Complete Levels 21..28 with 3★ each -> 60 + 24 = 84 stars -> unlocks L29 (77★), NOT L30 (needs L29 completed!)
    for (let id = 21; id <= 28; id++) {
      save = recordLevelCompletion(save, id, 2300, 3, 16, 45);
    }
    expect(getTotalStars(save)).toBe(84);
    expect(getLevelUnlockStatus(save, 29).unlocked).toBe(true);
    expect(getLevelUnlockStatus(save, 30).unlocked).toBe(false);

    // Complete Level 29 with 3★ -> unlocks Level 30 (SINGULARITY) cleanly!
    save = recordLevelCompletion(save, 29, 2500, 3, 26, 75);
    expect(getTotalStars(save)).toBe(87);
    expect(getLevelUnlockStatus(save, 30).unlocked).toBe(true);
    expect(save.unlockedLevels).toHaveLength(30);

    // Complete Level 30 with 3★ -> full 90/90 stars!
    save = recordLevelCompletion(save, 30, 3000, 3, 30, 90);
    expect(getTotalStars(save)).toBe(90);
    expect(getCompletedLevelsCount(save)).toBe(30);
  });

  it('migrates v3 (20-level) and legacy v1 saves cleanly to v4 without erasing Levels 1–20 progress', () => {
    const mem = createMemoryStorage();
    const v3Levels: Record<number, { completed: boolean; stars: number; bestScore: number; bestMoves: number; bestTime: number }> = {};
    for (let id = 1; id <= 19; id++) {
      v3Levels[id] = { completed: true, stars: 3, bestScore: 2000 + id * 10, bestMoves: 12, bestTime: 30 };
    }
    const v3Save = {
      schemaVersion: 3,
      unlockedLevels: Array.from({ length: 20 }, (_, i) => i + 1),
      levels: v3Levels,
      settings: { soundEnabled: false, musicEnabled: true, animationsEnabled: true },
      lastPlayedLevel: 20,
    };
    mem.setItem(STORAGE_KEY, JSON.stringify(v3Save));

    const migrated = loadSaveData(mem);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(getCompletedLevelsCount(migrated)).toBe(19);
    expect(getTotalStars(migrated)).toBe(57);
    expect(migrated.unlockedLevels).toHaveLength(20);
    expect(migrated.settings).toEqual(v3Save.settings);
    // Levels 21..30 must begin locked until Level 20 is completed
    for (let id = 21; id <= 30; id++) {
      expect(getLevelUnlockStatus(migrated, id).unlocked).toBe(false);
    }

    // Completing Level 20 unlocks Level 21 (57 + 2 = 59 >= 53)
    const afterL20 = recordLevelCompletion(migrated, 20, 2400, 2, 32, 110);
    expect(afterL20.unlockedLevels).toContain(21);
    persistSaveData(afterL20, mem);
    const reloaded = loadSaveData(mem);
    expect(reloaded.unlockedLevels).toContain(21);
    expect(reloaded.levels[1].bestScore).toBe(2010);

    // Reset progress clears everything back to [1] while keeping settings
    const reset = resetProgressData(reloaded);
    expect(reset.unlockedLevels).toEqual([1]);
    expect(getTotalStars(reset)).toBe(0);
    expect(reset.settings).toEqual(v3Save.settings);
  });

  it('maps all 8 sectors and all 30 levels cleanly for the Level Selector and preserves Levels 1–20', () => {
    const fresh = createDefaultSaveData();
    const mappedIds: number[] = [];
    for (const sector of SECTORS) {
      const levels = getLevelsBySector(sector.id);
      expect(levels.map((l) => l.id)).toEqual(sector.levelIds);
      for (const lvl of levels) {
        mappedIds.push(lvl.id);
        expect(getLevelUnlockStatus(fresh, lvl.id).unlocked).toBe(lvl.id === 1);
      }
    }
    expect(mappedIds).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));

    // Verify existing Levels 1..20 all remain solvable via engine
    for (let id = 1; id <= 20; id++) {
      const lvl = getLevelById(id)!;
      const { board } = solveLevelByPlayerClicks(lvl);
      expect(evaluateCircuit(board).isWon).toBe(true);
    }
  });
});
