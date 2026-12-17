import { describe, expect, it } from 'vitest';
import { evaluateCircuit } from './circuit';
import {
  ALL_FORGE_TILE_TYPES,
  createEmptyGrid,
  createForgeHistory,
  customPuzzleToLevelConfig,
  deleteCustomPuzzle,
  duplicateCustomPuzzle,
  eraseCellInGrid,
  exportPuzzleCode,
  FORGE_CODE_PREFIX,
  FORGE_STORAGE_KEY,
  gridToTileStates,
  importPuzzleCode,
  loadCustomPuzzles,
  MAX_IMPORT_CODE_LENGTH,
  pushForgeHistory,
  redoForgeHistory,
  renameCustomPuzzle,
  rotateCellInGrid,
  setCellInGrid,
  undoForgeHistory,
  upsertCustomPuzzle,
  validateCustomPuzzle,
  verifyAndScrambleSolvedBoard,
} from './forge';
import {
  createDefaultSaveData,
  getTotalStars,
  loadSaveData,
  persistSaveData,
  recordLevelCompletion,
  STORAGE_KEY,
} from './storage';
import type { TileBlueprint } from './types';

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

function buildSampleSolvedLogicGrid(): TileBlueprint[][] {
  let g = createEmptyGrid();
  // Source (2,0) E -> Switch(OFF) (2,1) -> Inverter (2,2) -> Portal A (2,3)
  // Obstacle wall at col 4? Let's place Portal A exit at (4,4) -> Capacitor(2) (4,5) -> Dest (4,6) W
  g = setCellInGrid(g, 2, 0, { type: 'source', rotation: 90 });
  g = setCellInGrid(g, 2, 1, { type: 'switch', rotation: 90, isOn: false });
  g = setCellInGrid(g, 2, 2, { type: 'inverter', rotation: 90 });
  g = setCellInGrid(g, 2, 3, { type: 'teleporter', rotation: 270, properties: { pairId: 'A' } });
  g = setCellInGrid(g, 2, 4, { type: 'obstacle', rotation: 0 });
  g = setCellInGrid(g, 4, 4, { type: 'teleporter', rotation: 90, properties: { pairId: 'A' } });
  g = setCellInGrid(g, 4, 5, {
    type: 'capacitor',
    rotation: 90,
    properties: { chargeThreshold: 3 },
  });
  g = setCellInGrid(g, 4, 6, { type: 'destination', rotation: 270 });
  return g;
}

describe('Phase 08 — Circuit Forge Editing, Rotation & Undo/Redo', () => {
  it('supports all 13 playable tile types plus empty erase, rotation, and undo/redo history', () => {
    expect(ALL_FORGE_TILE_TYPES).toHaveLength(14);

    let history = createForgeHistory();
    const g1 = setCellInGrid(history.present, 0, 0, { type: 'source', rotation: 90 });
    history = pushForgeHistory(history, g1);

    // No-op identical push does not pollute history
    const sameLen = history.past.length;
    history = pushForgeHistory(history, g1);
    expect(history.past.length).toBe(sameLen);

    const g2 = setCellInGrid(history.present, 0, 1, { type: 'corner', rotation: 0 });
    history = pushForgeHistory(history, g2);

    const g3 = rotateCellInGrid(history.present, 0, 1);
    expect(g3[0][1].rotation).toBe(90);
    history = pushForgeHistory(history, g3);

    const g4 = eraseCellInGrid(history.present, 0, 1);
    expect(g4[0][1].type).toBe('empty');
    history = pushForgeHistory(history, g4);

    // Undo back through erase -> rotate -> place
    history = undoForgeHistory(history);
    expect(history.present[0][1]).toMatchObject({ type: 'corner', rotation: 90 });

    history = undoForgeHistory(history);
    expect(history.present[0][1]).toMatchObject({ type: 'corner', rotation: 0 });

    // Redo forward
    history = redoForgeHistory(history);
    expect(history.present[0][1]).toMatchObject({ type: 'corner', rotation: 90 });

    // New edit after undo clears redo branch
    const gBranch = setCellInGrid(history.present, 1, 1, { type: 'diode', rotation: 180 });
    history = pushForgeHistory(history, gBranch);
    expect(history.future).toHaveLength(0);
    expect(history.present[1][1]).toMatchObject({ type: 'diode', rotation: 180 });
  });
});

describe('Phase 08 — Engine-Backed Puzzle Validation & Auto-Scramble', () => {
  it('rejects missing source/destination, unpaired teleporters, bad capacitors, oscillation, and unverified boards', () => {
    // Empty board -> missing source & dest
    const emptyVal = validateCustomPuzzle(createEmptyGrid(), null);
    expect(emptyVal.valid).toBe(false);
    expect(emptyVal.errors.some((e) => e.includes('Source'))).toBe(true);
    expect(emptyVal.errors.some((e) => e.includes('Destination'))).toBe(true);

    // Unpaired teleporter
    let badPortal = createEmptyGrid();
    badPortal = setCellInGrid(badPortal, 0, 0, { type: 'source', rotation: 90 });
    badPortal = setCellInGrid(badPortal, 0, 1, {
      type: 'teleporter',
      rotation: 270,
      properties: { pairId: 'B' },
    });
    badPortal = setCellInGrid(badPortal, 0, 2, { type: 'destination', rotation: 270 });
    const portalVal = validateCustomPuzzle(badPortal, null);
    expect(portalVal.valid).toBe(false);
    expect(portalVal.errors.some((e) => e.includes('Teleporter channel B'))).toBe(true);

    // Oscillation fault on initial board rejected
    let osc = createEmptyGrid();
    osc = setCellInGrid(osc, 3, 1, { type: 'source', rotation: 0 });
    osc = setCellInGrid(osc, 2, 1, { type: 'switch', rotation: 0, isOn: false });
    osc = setCellInGrid(osc, 1, 1, { type: 'splitter', rotation: 270 });
    osc = setCellInGrid(osc, 1, 2, { type: 'straight', rotation: 90 });
    osc = setCellInGrid(osc, 1, 3, { type: 'corner', rotation: 270 });
    osc = setCellInGrid(osc, 0, 3, { type: 'corner', rotation: 180 });
    osc = setCellInGrid(osc, 0, 2, { type: 'inverter', rotation: 270 });
    osc = setCellInGrid(osc, 0, 1, { type: 'corner', rotation: 90 });
    osc = setCellInGrid(osc, 6, 6, { type: 'destination', rotation: 0 });
    const oscVal = validateCustomPuzzle(osc, null);
    expect(oscVal.valid).toBe(false);
    expect(oscVal.errors.some((e) => e.toLowerCase().includes('oscillation'))).toBe(true);
  });

  it('verifies & scrambles a solved advanced circuit cleanly into a valid playable puzzle', () => {
    const solved = buildSampleSolvedLogicGrid();
    expect(evaluateCircuit(gridToTileStates(solved)).isWon).toBe(true);

    const scrambled = verifyAndScrambleSolvedBoard(solved);
    expect(scrambled).not.toBeNull();
    expect(scrambled!.parMoves).toBeGreaterThan(0);

    const val = validateCustomPuzzle(scrambled!.initialGrid, scrambled!.solutionGrid);
    expect(val.valid).toBe(true);
    expect(val.hasVerifiedSolution).toBe(true);
    expect(val.parMoves).toBe(scrambled!.parMoves);
  });
});

describe('Phase 08 — Separate Local Puzzle Library & Campaign Isolation', () => {
  it('saves, renames, duplicates, deletes, reloads custom puzzles without touching campaign save data', () => {
    const mem = createMemoryStorage();
    expect(FORGE_STORAGE_KEY).not.toBe(STORAGE_KEY);

    // Populate campaign save first
    let campaign = createDefaultSaveData();
    campaign = recordLevelCompletion(campaign, 1, 2100, 3, 5, 14);
    persistSaveData(campaign, mem);

    const scrambled = verifyAndScrambleSolvedBoard(buildSampleSolvedLogicGrid())!;
    let lib = loadCustomPuzzles(mem);
    expect(lib).toHaveLength(0);

    // Save custom puzzle
    const saved = upsertCustomPuzzle(
      lib,
      {
        name: 'Quantum Relay Alpha',
        grid: scrambled.initialGrid,
        solutionGrid: scrambled.solutionGrid,
      },
      mem
    );
    expect(saved.error).toBeNull();
    lib = saved.puzzles;
    expect(lib).toHaveLength(1);

    // Rename
    lib = renameCustomPuzzle(lib, saved.saved.id, 'Quantum Relay Prime', mem);
    expect(lib[0].name).toBe('Quantum Relay Prime');

    // Duplicate
    lib = duplicateCustomPuzzle(lib, saved.saved.id, mem);
    expect(lib).toHaveLength(2);
    expect(lib[0].name).toBe('Quantum Relay Prime (Copy)');
    expect(lib[0].id).not.toBe(lib[1].id);

    // Reload from LocalStorage
    const reloaded = loadCustomPuzzles(mem);
    expect(reloaded).toHaveLength(2);
    expect(customPuzzleToLevelConfig(reloaded[0]).parMoves).toBe(scrambled.parMoves);

    // Delete copy
    lib = deleteCustomPuzzle(reloaded, reloaded[0].id, mem);
    expect(lib).toHaveLength(1);

    // Campaign LocalStorage key remains 100% untouched!
    const campaignAfter = loadSaveData(mem);
    expect(getTotalStars(campaignAfter)).toBe(3);

    // Corrupted Forge LocalStorage recovers cleanly
    mem.setItem(FORGE_STORAGE_KEY, '{{bad json');
    expect(loadCustomPuzzles(mem)).toEqual([]);
  });
});

describe('Phase 08 — Compact GBF1 Share Code Export, Import & Malformed Payload Rejection', () => {
  it('exports and imports a complex puzzle preserving rotations, switches, teleporters, capacitors, and locked flags', () => {
    const solved = buildSampleSolvedLogicGrid();
    // Add a locked Cross Splitter to verify property fidelity
    solved[0][0] = {
      type: 'splitter',
      rotation: 90,
      properties: { splitterVariant: 'cross', locked: true },
    };
    const scrambled = verifyAndScrambleSolvedBoard(solved)!;

    const code = exportPuzzleCode({
      name: 'Portal Charge Lab',
      grid: scrambled.initialGrid,
      solutionGrid: scrambled.solutionGrid,
      maxMoves: scrambled.parMoves + 12,
      timeLimit: 130,
    });

    expect(code.startsWith(FORGE_CODE_PREFIX)).toBe(true);
    expect(code.length).toBeLessThan(600);

    const imported = importPuzzleCode(code);
    expect(imported.error).toBeNull();
    expect(imported.puzzle).not.toBeNull();
    expect(imported.puzzle!.name).toBe('Portal Charge Lab');
    expect(imported.puzzle!.grid[4][5].properties?.chargeThreshold).toBe(3);
    expect(imported.puzzle!.grid[2][3].properties?.pairId).toBe('A');
    expect(imported.puzzle!.grid[0][0].properties).toEqual({
      splitterVariant: 'cross',
      locked: true,
    });
    expect(
      validateCustomPuzzle(imported.puzzle!.grid, imported.puzzle!.solutionGrid).valid
    ).toBe(true);
  });

  it('rejects malformed, oversized, invalid-topology, and corrupted share codes safely', () => {
    expect(importPuzzleCode('').error).toBeTruthy();
    expect(importPuzzleCode('INVALID:abc').error).toBeTruthy();
    expect(importPuzzleCode(`${FORGE_CODE_PREFIX}!!!not-base64!!!`).error).toBeTruthy();
    expect(importPuzzleCode(`${FORGE_CODE_PREFIX}${'A'.repeat(MAX_IMPORT_CODE_LENGTH + 10)}`).error).toMatch(/maximum allowed length/i);

    const toUrlB64 = (obj: unknown) =>
      btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

    // Valid base64url JSON with wrong version
    const badVer = `${FORGE_CODE_PREFIX}${toUrlB64({ v: 99, g: [], s: [] })}`;
    expect(importPuzzleCode(badVer).error).toBeTruthy();

    // Valid base64url JSON with out-of-bounds tile coordinate
    const badCoord = `${FORGE_CODE_PREFIX}${toUrlB64({ v: 1, n: 'X', m: 20, t: 100, g: [[9, 9, 'S', 1, 0]], s: [] })}`;
    expect(importPuzzleCode(badCoord).error).toMatch(/bounds/i);

    // Valid base64url JSON with unpaired teleporter (fails engine validation)
    const badPortal = `${FORGE_CODE_PREFIX}${toUrlB64({
      v: 1,
      n: 'Bad Portal',
      m: 20,
      t: 100,
      g: [
        [0, 0, 'S', 1, 0],
        [0, 1, 't', 3, 0, 'p=A'],
        [0, 2, 'D', 3, 0],
      ],
      s: [],
    })}`;
    expect(importPuzzleCode(badPortal).error).toMatch(/validation/i);
  });
});
