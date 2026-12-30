import { describe, expect, it } from 'vitest';
import {
  applyHintToBoard,
  createBoardFromLevel,
  evaluateCircuit,
  interactWithTile,
  minClicksToMatch,
} from './circuit';
import { FORGE_STORAGE_KEY } from './forge';
import { getLevelById } from './levels';
import {
  countSignalTypes,
  createReplayAction,
  createReplayRecord,
  deleteReplayRecord,
  describeReplayAction,
  exportReplayJson,
  importReplayJson,
  loadReplays,
  MAX_REPLAY_IMPORT_BYTES,
  reconstructReplayFrame,
  renameReplayRecord,
  REPLAY_FILE_FORMAT,
  REPLAY_STORAGE_KEY,
  saveReplayRecord,
} from './replay';
import { STORAGE_KEY } from './storage';
import type { ReplayAction } from './types';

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

describe('Phase 09 — Deterministic Action Recording, Seeking & Reversing', () => {
  it('records rotate, toggle, restart, hint, and complete actions and reproduces the exact final board deterministically without mutating level config', () => {
    const level20 = getLevelById(20)!; // QUANTUM LOCK: Splitter, Switch(OFF->LOW), Portals A/B, Inverter, Cap(3), Diode, AND
    const originalLevelSnapshot = JSON.stringify(level20);

    let board = createBoardFromLevel(level20);
    const actions: ReplayAction[] = [];
    let ts = 0;

    // 1. Make an exploratory move, then record a Restart action
    const exploratory = interactWithTile(board, 3, 1);
    board = exploratory.board;
    ts += 400;
    actions.push(
      createReplayAction(actions.length, ts, 'rotate', {
        row: 3,
        col: 1,
        rotation: board[3][1].rotation,
        evaluation: evaluateCircuit(board),
      })
    );

    ts += 300;
    actions.push(createReplayAction(actions.length, ts, 'restart'));
    board = createBoardFromLevel(level20);

    // 2. Use 1 Hint on the first unsolved tile
    const hintRes = applyHintToBoard(board, level20);
    expect(hintRes.hintedTile).not.toBeNull();
    board = hintRes.board;
    const hCell = board[hintRes.hintedTile!.row][hintRes.hintedTile!.col];
    ts += 500;
    actions.push(
      createReplayAction(actions.length, ts, 'hint', {
        row: hintRes.hintedTile!.row,
        col: hintRes.hintedTile!.col,
        rotation: hCell.rotation,
        isOn: hCell.isOn,
        evaluation: evaluateCircuit(board),
      })
    );

    // 3. Complete the remaining solution via player rotations & switch toggles
    let liveMoves = 0;
    for (const step of level20.solutionPath) {
      const needed = minClicksToMatch(board[step.row][step.col], step);
      for (let i = 0; i < needed; i++) {
        const res = interactWithTile(board, step.row, step.col);
        board = res.board;
        liveMoves++;
        ts += 250;
        const cell = board[step.row][step.col];
        actions.push(
          createReplayAction(actions.length, ts, res.action === 'toggle' ? 'toggle' : 'rotate', {
            row: step.row,
            col: step.col,
            rotation: cell.rotation,
            isOn: cell.isOn,
            evaluation: evaluateCircuit(board),
          })
        );
      }
    }

    const liveFinalEval = evaluateCircuit(board);
    expect(liveFinalEval.isWon).toBe(true);

    ts += 100;
    actions.push(
      createReplayAction(actions.length, ts, 'complete', { evaluation: liveFinalEval })
    );

    const replay = createReplayRecord({
      mode: 'campaign',
      levelId: level20.id,
      levelName: level20.name,
      initialGrid: level20.initialGrid,
      actions,
      totalMoves: liveMoves,
      elapsedSeconds: 45,
      hintsUsed: 1,
      stars: 2,
      score: 2150,
    });

    // Reconstruct step 0, mid-step (right after restart), and final step
    const frame0 = reconstructReplayFrame(replay, 0);
    expect(frame0.evaluation.isWon).toBe(false);
    expect(frame0.moveCount).toBe(0);
    expect(describeReplayAction(frame0.lastAction)).toBe('INITIAL BOARD STATE');

    const frameAfterRestart = reconstructReplayFrame(replay, 2);
    expect(frameAfterRestart.moveCount).toBe(0);
    expect(frameAfterRestart.hintCount).toBe(0);
    expect(describeReplayAction(frameAfterRestart.lastAction)).toBe('BOARD RESTARTED');

    const frameFinal = reconstructReplayFrame(replay, replay.actions.length);
    expect(frameFinal.evaluation.isWon).toBe(true);
    expect(frameFinal.moveCount).toBe(liveMoves);
    expect(frameFinal.hintCount).toBe(1);
    expect(frameFinal.evaluation.winningPath).toEqual(liveFinalEval.winningPath);
    expect(frameFinal.evaluation.tickCount).toBe(liveFinalEval.tickCount);
    expect(Array.from(frameFinal.evaluation.tileSignals.entries())).toEqual(
      Array.from(liveFinalEval.tileSignals.entries())
    );

    // Signal telemetry reflects charged capacitors, active portals, HIGH, LOW, and gates
    const counts = countSignalTypes(frameFinal.evaluation, frameFinal.board);
    expect(counts.high).toBeGreaterThan(0);
    expect(counts.low).toBeGreaterThan(0);
    expect(counts.capacitorsCharged).toBe(1);
    expect(counts.activePortals).toBe(4);
    expect(counts.logicGatesHigh).toBe(2); // Inverter + AND Gate both HIGH!

    // Seeking backward & forward reproduces bit-for-bit identical frames
    const seekForward = reconstructReplayFrame(replay, 6);
    const seekBackward = reconstructReplayFrame(replay, 6);
    expect(JSON.stringify(seekForward.board)).toBe(JSON.stringify(seekBackward.board));
    expect(seekForward.moveCount).toBe(seekBackward.moveCount);

    // Original Level 20 configuration was NEVER mutated
    expect(JSON.stringify(level20)).toBe(originalLevelSnapshot);
  });

  it('cached forward/backward seeking returns the same frames as fresh reconstruction', () => {
    const lvl1 = getLevelById(1)!;
    let board = createBoardFromLevel(lvl1);
    const actions: ReplayAction[] = [];
    for (const step of lvl1.solutionPath) {
      const needed = minClicksToMatch(board[step.row][step.col], step);
      for (let i = 0; i < needed; i++) {
        board = interactWithTile(board, step.row, step.col).board;
        actions.push(
          createReplayAction(actions.length, actions.length * 300, 'rotate', {
            row: step.row,
            col: step.col,
            rotation: board[step.row][step.col].rotation,
          })
        );
      }
    }
    const replay = createReplayRecord({
      mode: 'campaign',
      levelId: 1,
      levelName: lvl1.name,
      initialGrid: lvl1.initialGrid,
      actions,
      totalMoves: actions.length,
      elapsedSeconds: 8,
      hintsUsed: 0,
      stars: 3,
      score: 2150,
    });
    // A new actions array has a new identity, so reconstructing from it never uses the cached cursor.
    const serialize = (f: ReturnType<typeof reconstructReplayFrame>) =>
      JSON.stringify({
        board: f.board,
        moveCount: f.moveCount,
        hintCount: f.hintCount,
        lastAction: f.lastAction,
        timestampMs: f.timestampMs,
        isWon: f.evaluation.isWon,
        winningPath: f.evaluation.winningPath,
        energized: Array.from(f.evaluation.energized),
        tileSignals: Array.from(f.evaluation.tileSignals.entries()),
        andActiveRoutes: Array.from(f.evaluation.andActiveRoutes),
      });
    const fresh = (step: number) =>
      serialize(reconstructReplayFrame({ ...replay, actions: replay.actions.slice() }, step));

    const total = replay.actions.length;
    const forward = Array.from({ length: total + 1 }, (_, s) => serialize(reconstructReplayFrame(replay, s)));
    for (let s = total; s >= 0; s--) {
      expect(serialize(reconstructReplayFrame(replay, s))).toBe(forward[s]);
    }
    for (let s = 0; s <= total; s++) {
      expect(forward[s]).toBe(fresh(s));
    }
  });
});

describe('Phase 09 — Replay Storage Persistence & Export/Import Validation', () => {
  it('saves, reloads, renames, deletes replays under isolated key without touching campaign/forge keys', () => {
    const mem = createMemoryStorage();
    expect(REPLAY_STORAGE_KEY).not.toBe(STORAGE_KEY);
    expect(REPLAY_STORAGE_KEY).not.toBe(FORGE_STORAGE_KEY);

    const lvl1 = getLevelById(1)!;
    let board = createBoardFromLevel(lvl1);
    const actions: ReplayAction[] = [];
    for (const step of lvl1.solutionPath) {
      const needed = minClicksToMatch(board[step.row][step.col], step);
      for (let i = 0; i < needed; i++) {
        board = interactWithTile(board, step.row, step.col).board;
        actions.push(
          createReplayAction(actions.length, actions.length * 300, 'rotate', {
            row: step.row,
            col: step.col,
            rotation: board[step.row][step.col].rotation,
          })
        );
      }
    }
    actions.push(createReplayAction(actions.length, 2000, 'complete'));

    const record = createReplayRecord({
      mode: 'campaign',
      levelId: 1,
      levelName: lvl1.name,
      initialGrid: lvl1.initialGrid,
      actions,
      totalMoves: 5,
      elapsedSeconds: 8,
      hintsUsed: 0,
      stars: 3,
      score: 2150,
    });

    let list = saveReplayRecord([], record, mem);
    expect(list).toHaveLength(1);

    // Rename & reload
    list = renameReplayRecord(list, record.id, 'Speedrun L1', mem);
    const reloaded = loadReplays(mem);
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0].name).toBe('Speedrun L1');
    expect(reconstructReplayFrame(reloaded[0], reloaded[0].actions.length).evaluation.isWon).toBe(
      true
    );

    // Export & re-import JSON file cleanly
    const exportedJson = exportReplayJson(reloaded[0]);
    const imported = importReplayJson(exportedJson);
    expect(imported.error).toBeNull();
    expect(imported.replay).not.toBeNull();
    expect(imported.replay!.name).toBe('Speedrun L1');
    expect(imported.replay!.id).not.toBe(reloaded[0].id);
    expect(
      reconstructReplayFrame(imported.replay!, imported.replay!.actions.length).evaluation.isWon
    ).toBe(true);

    // Delete
    const afterDel = deleteReplayRecord(reloaded, record.id, mem);
    expect(afterDel).toHaveLength(0);
    expect(loadReplays(mem)).toEqual([]);

    // Corrupted LocalStorage recovers cleanly
    mem.setItem(REPLAY_STORAGE_KEY, '{broken');
    expect(loadReplays(mem)).toEqual([]);
  });

  it('rejects malformed, wrong-format, oversized, out-of-bounds, and invalid-topology imported replay files', () => {
    expect(importReplayJson('').error).toBeTruthy();
    expect(importReplayJson('not json').error).toBeTruthy();
    expect(importReplayJson(JSON.stringify({ format: 'WRONG', replay: {} })).error).toMatch(
      /format/i
    );
    expect(importReplayJson('x'.repeat(MAX_REPLAY_IMPORT_BYTES + 10)).error).toMatch(/size/i);

    const lvl1 = getLevelById(1)!;
    // Out-of-bounds action coordinate
    const badCoord = JSON.stringify({
      format: REPLAY_FILE_FORMAT,
      replay: {
        name: 'Bad',
        initialGrid: lvl1.initialGrid,
        actions: [{ index: 0, timestampMs: 100, type: 'rotate', row: 99, col: 0 }],
      },
    });
    expect(importReplayJson(badCoord).error).toMatch(/bounds/i);

    // Invalid topology (unpaired teleporter in initialGrid)
    const badGrid = lvl1.initialGrid.map((r) => r.map((c) => ({ ...c })));
    badGrid[0][0] = { type: 'teleporter', rotation: 0, properties: { pairId: 'A' } };
    const badTopology = JSON.stringify({
      format: REPLAY_FILE_FORMAT,
      replay: {
        name: 'Broken Portal Replay',
        initialGrid: badGrid,
        actions: [],
      },
    });
    expect(importReplayJson(badTopology).error).toMatch(/teleporter/i);
  });
});
