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

const PHASE03C_LEVELS = LEVELS.filter((l) => l.id >= 11 && l.id <= 20);

describe('Phase 03C — Campaign Structure & All 10 New Levels (11–20)', () => {
  it('defines Sectors 05 (SYNAPTIC) and 06 (QUANTUM) with exact level names and star thresholds', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(20);
    expect(SECTORS.length).toBeGreaterThanOrEqual(6);
    expect(SECTORS.slice(4, 6).map((s) => `${s.code} — ${s.name}`)).toEqual([
      'SECTOR 05 — SYNAPTIC',
      'SECTOR 06 — QUANTUM',
    ]);

    expect(getLevelsBySector(5).map((l) => l.id)).toEqual([11, 12, 13, 14, 15]);
    expect(getLevelsBySector(6).map((l) => l.id)).toEqual([16, 17, 18, 19, 20]);

    expect(PHASE03C_LEVELS.map((l) => l.name)).toEqual([
      'BIFURCATION',
      'ONE-WAY BUS',
      'SIGNAL INVERSION',
      'DUAL CONSENSUS',
      'SYNAPTIC BRIDGE',
      'PHASE JUMP',
      'TWIN WORMHOLE',
      'CHARGE BUFFER',
      'PHASE CONVERGENCE',
      'QUANTUM LOCK',
    ]);

    expect(PHASE03C_LEVELS.map((l) => l.requiredStars)).toEqual([
      27, 29, 31, 34, 36, 39, 41, 44, 47, 50,
    ]);

    for (const lvl of PHASE03C_LEVELS) {
      expect(LEVEL_STAR_REQUIREMENTS[lvl.id]).toBe(lvl.requiredStars);
      expect(lvl.introducedMechanics?.length).toBeGreaterThan(0);
    }
  });

  for (const level of PHASE03C_LEVELS) {
    it(`Level ${level.id} (${level.name}): valid 7x7 config, unsolved start, valid obstacles, and exact Phase 03B engine solution`, () => {
      const initial = createBoardFromLevel(level);
      expect(initial).toHaveLength(GRID_SIZE);
      for (const row of initial) {
        expect(row).toHaveLength(GRID_SIZE);
      }

      // No obstacle overlaps solutionPath
      const solKeys = new Set(level.solutionPath.map((s) => tileKey(s.row, s.col)));
      for (let r = 0; r < GRID_SIZE; r++) {
        for (let c = 0; c < GRID_SIZE; c++) {
          if (initial[r][c].type === 'obstacle') {
            expect(solKeys.has(tileKey(r, c))).toBe(false);
          }
        }
      }

      // Starts unsolved & free of topology/oscillation faults
      const initEval = evaluateCircuit(initial);
      expect(initEval.circuitStatus).toBe('stable');
      expect(initEval.isWon).toBe(false);

      // Solves cleanly via actual player clicks in exact parMoves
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

describe('Phase 03C — Mechanic Necessity, Teleporter Pairing & Capacitor Determinism Proofs', () => {
  it('L11 (BIFURCATION): genuinely requires the Splitter to power both destinations', () => {
    const level = getLevelById(11)!;
    const { board } = solveLevelByPlayerClicks(level);
    expect(evaluateCircuit(board).isWon).toBe(true);

    // Misaligning the Splitter at (3,2) disconnects one destination -> cannot win
    const broken = interactWithTile(board, 3, 2).board;
    expect(evaluateCircuit(broken).isWon).toBe(false);
  });

  it('L12 (ONE-WAY BUS): genuinely requires all three Diodes oriented forward', () => {
    const level = getLevelById(12)!;
    const { board } = solveLevelByPlayerClicks(level);
    expect(evaluateCircuit(board).isWon).toBe(true);

    // Reversing any of the 3 diodes (2 clicks = 180deg) strictly blocks current
    for (const [r, c] of [
      [2, 2],
      [3, 3],
      [3, 5],
    ]) {
      let reversed = interactWithTile(board, r, c).board;
      reversed = interactWithTile(reversed, r, c).board;
      const res = evaluateCircuit(reversed);
      expect(res.isWon).toBe(false);
      expect(res.trace.blockedPorts.get(tileKey(r, c))?.size).toBeGreaterThan(0);
    }
  });

  it('L13 (SIGNAL INVERSION): genuinely requires Switch OFF -> LOW into Inverter -> HIGH', () => {
    const level = getLevelById(13)!;
    const { board } = solveLevelByPlayerClicks(level);
    const solvedEval = evaluateCircuit(board);
    expect(solvedEval.isWon).toBe(true);
    expect(solvedEval.tileSignals.get('3,2')).toBe('low');
    expect(solvedEval.tileSignals.get('4,4')).toBe('high');

    // Flipping Switch (3,2) back ON sends HIGH into Inverter -> Inverter emits LOW -> fails!
    const switchOn = interactWithTile(board, 3, 2).board;
    const onEval = evaluateCircuit(switchOn);
    expect(onEval.isWon).toBe(false);
    expect(onEval.tileSignals.get('4,4')).toBe('low');
  });

  it('L14 (DUAL CONSENSUS): AND Gate genuinely requires BOTH upper and lower HIGH inputs', () => {
    const level = getLevelById(14)!;
    const { board } = solveLevelByPlayerClicks(level);
    const solvedEval = evaluateCircuit(board);
    expect(solvedEval.isWon).toBe(true);
    expect(solvedEval.trace.gateInputs.get('3,5')).toEqual({ N: 'high', S: 'high' });

    // Break upper lane at (1,3) -> N becomes OFF -> AND outputs OFF
    const noUpper = interactWithTile(board, 1, 3).board;
    expect(evaluateCircuit(noUpper).isWon).toBe(false);

    // Toggle lower switch (5,3) OFF -> S becomes LOW -> AND(HIGH, LOW) = LOW
    const lowLower = interactWithTile(board, 5, 3).board;
    const lowEval = evaluateCircuit(lowLower);
    expect(lowEval.isWon).toBe(false);
    expect(lowEval.tileSignals.get('3,5')).toBe('low');
  });

  it('L15 (SYNAPTIC BRIDGE): all four Synaptic mechanics are required together', () => {
    const level = getLevelById(15)!;
    const { board } = solveLevelByPlayerClicks(level);
    expect(evaluateCircuit(board).isWon).toBe(true);

    // Reverse Diode (1,3)
    const badDiode = interactWithTile(interactWithTile(board, 1, 3).board, 1, 3).board;
    expect(evaluateCircuit(badDiode).isWon).toBe(false);

    // Toggle Switch (5,2) ON -> Inverter outputs LOW -> AND fails
    const badSwitch = interactWithTile(board, 5, 2).board;
    expect(evaluateCircuit(badSwitch).isWon).toBe(false);

    // Rotate Inverter (5,4) -> breaks lower branch
    const badInv = interactWithTile(board, 5, 4).board;
    expect(evaluateCircuit(badInv).isWon).toBe(false);

    // Rotate AND Gate (3,5) -> breaks convergence
    const badAnd = interactWithTile(board, 3, 5).board;
    expect(evaluateCircuit(badAnd).isWon).toBe(false);
  });

  it('L16 (PHASE JUMP) & L17 (TWIN WORMHOLE): Teleporter pairs are valid, isolated, and strictly necessary', () => {
    for (const id of [16, 17, 19, 20]) {
      const level = getLevelById(id)!;
      const { board } = solveLevelByPlayerClicks(level);
      const counts = new Map<string, number>();
      for (const row of board) {
        for (const cell of row) {
          if (cell.type === 'teleporter') {
            const pairId = cell.properties?.pairId ?? 'A';
            counts.set(pairId, (counts.get(pairId) ?? 0) + 1);
          }
        }
      }
      expect(counts.size).toBeGreaterThanOrEqual(1);
      for (const count of counts.values()) {
        expect(count).toBe(2);
      }

      const evalRes = evaluateCircuit(board);
      expect(evalRes.circuitStatus).toBe('stable');
      expect(evalRes.isWon).toBe(true);
    }

    // L16: Rotating Portal A entry (5,1) breaks crossing the sealed col-3 wall
    const l16 = solveLevelByPlayerClicks(getLevelById(16)!).board;
    const l16Eval = evaluateCircuit(l16);
    expect(l16Eval.trace.teleporterRoles.get('5,1')).toBe('entry');
    expect(l16Eval.trace.teleporterRoles.get('1,5')).toBe('exit');
    expect(evaluateCircuit(interactWithTile(l16, 5, 1).board).isWon).toBe(false);

    // L17: Both Portal A (5,0) and Portal B (5,3) are mandatory across two sealed walls
    const l17 = solveLevelByPlayerClicks(getLevelById(17)!).board;
    expect(evaluateCircuit(interactWithTile(l17, 5, 0).board).isWon).toBe(false);
    expect(evaluateCircuit(interactWithTile(l17, 5, 3).board).isWon).toBe(false);
  });

  it('L18 (CHARGE BUFFER), L19 (PHASE CONVERGENCE) & L20 (QUANTUM LOCK): Capacitors charge deterministically and are idempotent', () => {
    for (const id of [18, 19, 20]) {
      const level = getLevelById(id)!;
      const { board } = solveLevelByPlayerClicks(level);
      const before = JSON.stringify(board);

      const e1 = evaluateCircuit(board);
      const e2 = evaluateCircuit(board);
      expect(JSON.stringify(board)).toBe(before);
      expect(e1.isWon).toBe(true);
      expect(e1.tickCount).toBeGreaterThan(1);
      expect(e2.tickCount).toBe(e1.tickCount);

      for (const [key, state] of e1.capacitorCharges.entries()) {
        expect(state.discharged).toBe(true);
        expect(state.charge).toBe(state.threshold);
        expect(e2.capacitorCharges.get(key)).toEqual(state);
      }
    }

    // L18: Sequential capacitors (threshold 2 then threshold 3) take 6 ticks (0..5)
    const l18 = solveLevelByPlayerClicks(getLevelById(18)!).board;
    const l18Eval = evaluateCircuit(l18);
    expect(l18Eval.tickCount).toBe(6);
    expect(evaluateCircuit(interactWithTile(l18, 3, 2).board).isWon).toBe(false);
    expect(evaluateCircuit(interactWithTile(l18, 3, 5).board).isWon).toBe(false);

    // L19: Breaking Capacitor (2,1) or Portal B (5,2) breaks convergence
    const l19 = solveLevelByPlayerClicks(getLevelById(19)!).board;
    expect(evaluateCircuit(interactWithTile(l19, 2, 1).board).isWon).toBe(false);
    expect(evaluateCircuit(interactWithTile(l19, 5, 2).board).isWon).toBe(false);

    // L20: Switching (2,1) back ON sends HIGH through Portal A -> East Inverter emits LOW -> AND fails!
    const l20 = solveLevelByPlayerClicks(getLevelById(20)!).board;
    expect(evaluateCircuit(interactWithTile(l20, 2, 1).board).isWon).toBe(false);
    // Rotating East Capacitor (5,5) breaks lower branch
    expect(evaluateCircuit(interactWithTile(l20, 5, 5).board).isWon).toBe(false);
  });
});

describe('Phase 03C — Star Progression (Levels 11–20), Save Migration & Selector Data', () => {
  it('enforces cumulative star thresholds (27..50) AND previous-level completion across Levels 11–20', () => {
    let save = createDefaultSaveData();

    // Earn 26 stars across Levels 1..10 (8×3★ + 2×1★ = 26 < 27 required for L11)
    for (let id = 1; id <= 8; id++) {
      save = recordLevelCompletion(save, id, 2000, 3, 10, 20);
    }
    save = recordLevelCompletion(save, 9, 1500, 1, 30, 120);
    save = recordLevelCompletion(save, 10, 1500, 1, 38, 150);

    expect(getTotalStars(save)).toBe(26);
    expect(getLevelUnlockStatus(save, 11)).toMatchObject({
      unlocked: false,
      previousCompleted: true,
      requiredStars: 27,
      starsNeeded: 1,
    });

    // Replay Level 9 from 1 -> 2 stars (+1 delta -> 27 total) -> unlocks Level 11!
    save = recordLevelCompletion(save, 9, 1800, 2, 24, 95);
    expect(getTotalStars(save)).toBe(27);
    expect(getLevelUnlockStatus(save, 11).unlocked).toBe(true);
    // Replaying Level 9 again with 2 stars adds 0 duplicate stars
    save = recordLevelCompletion(save, 9, 1700, 2, 24, 95);
    expect(getTotalStars(save)).toBe(27);

    // Level 12 requires Level 11 completed AND 29 stars -> even with 30 stars, L12 stays locked until L11 is done!
    save = recordLevelCompletion(save, 9, 2200, 3, 19, 65);
    save = recordLevelCompletion(save, 10, 2200, 3, 24, 80);
    expect(getTotalStars(save)).toBe(30);
    expect(getLevelUnlockStatus(save, 12)).toMatchObject({
      unlocked: false,
      previousCompleted: false,
      requiredStars: 29,
      starsNeeded: 0,
    });

    // Progress cleanly through Levels 11..19 earning 3★ each -> total 30 + 27 = 57 >= 50 -> unlocks Level 20!
    for (let id = 11; id <= 19; id++) {
      save = recordLevelCompletion(save, id, 2100, 3, 12, 30);
    }
    expect(getTotalStars(save)).toBe(57);
    expect(getLevelUnlockStatus(save, 20).unlocked).toBe(true);
    expect(save.unlockedLevels).toHaveLength(20);
  });

  it('migrates Phase 02 v2 saves cleanly to v3 without losing Levels 1–10 progress and keeps Levels 11–20 locked appropriately', () => {
    const mem = createMemoryStorage();
    const v2Save = {
      schemaVersion: 2,
      unlockedLevels: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      levels: {
        1: { completed: true, stars: 3, bestScore: 2150, bestMoves: 5, bestTime: 14 },
        2: { completed: true, stars: 3, bestScore: 2200, bestMoves: 12, bestTime: 25 },
        3: { completed: true, stars: 3, bestScore: 2250, bestMoves: 14, bestTime: 30 },
        4: { completed: true, stars: 3, bestScore: 2300, bestMoves: 15, bestTime: 35 },
        5: { completed: true, stars: 3, bestScore: 2350, bestMoves: 15, bestTime: 40 },
        6: { completed: true, stars: 3, bestScore: 2400, bestMoves: 19, bestTime: 48 },
        7: { completed: true, stars: 3, bestScore: 2450, bestMoves: 14, bestTime: 42 },
        8: { completed: true, stars: 3, bestScore: 2500, bestMoves: 16, bestTime: 55 },
        9: { completed: true, stars: 2, bestScore: 2100, bestMoves: 25, bestTime: 95 },
      },
      settings: { soundEnabled: true, musicEnabled: true, animationsEnabled: true },
      lastPlayedLevel: 10,
    };
    mem.setItem(STORAGE_KEY, JSON.stringify(v2Save));

    const migrated = loadSaveData(mem);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(getCompletedLevelsCount(migrated)).toBe(9);
    expect(getTotalStars(migrated)).toBe(26);
    expect(migrated.unlockedLevels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // Level 11..20 stay locked because Level 10 isn't completed yet
    for (let id = 11; id <= 20; id++) {
      expect(getLevelUnlockStatus(migrated, id).unlocked).toBe(false);
    }

    // Completing Level 10 with 2 stars (total 28 >= 27) unlocks Level 11 and persists cleanly
    const afterL10 = recordLevelCompletion(migrated, 10, 2100, 2, 30, 120);
    expect(afterL10.unlockedLevels).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    persistSaveData(afterL10, mem);
    const reloaded = loadSaveData(mem);
    expect(reloaded.unlockedLevels).toContain(11);
    expect(reloaded.levels[1].bestScore).toBe(2150);

    // Reset progress resets cleanly back to [1] while preserving settings
    const reset = resetProgressData(reloaded);
    expect(reset.unlockedLevels).toEqual([1]);
    expect(getTotalStars(reset)).toBe(0);
    expect(reset.settings).toEqual(v2Save.settings);
  });

  it('represents Sectors 01–06 (Levels 1–20) cleanly for the Level Selector', () => {
    const fresh = createDefaultSaveData();
    const mappedIds: number[] = [];
    for (const sector of SECTORS.slice(0, 6)) {
      const levels = getLevelsBySector(sector.id);
      expect(levels.map((l) => l.id)).toEqual(sector.levelIds);
      for (const lvl of levels) {
        mappedIds.push(lvl.id);
        const status = getLevelUnlockStatus(fresh, lvl.id);
        expect(status.unlocked).toBe(lvl.id === 1);
      }
    }
    expect(mappedIds).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
});
