import { describe, expect, it } from 'vitest';
import {
  createBoardFromLevel,
  evaluateAndGate,
  evaluateCircuit,
  evaluateInverter,
  evaluateXorGate,
  getTilePortProfile,
  interactWithTile,
  isInteractiveTile,
  mergeSignals,
} from './circuit';
import { LEVELS } from './levels';
import type { Rotation, TileProperties, TileState, TileType } from './types';

function makeEmptyBoard(rows = 5, cols = 5): TileState[][] {
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      row: r,
      col: c,
      type: 'empty' as TileType,
      rotation: 0 as Rotation,
      visualRotation: 0,
    }))
  );
}

function place(
  board: TileState[][],
  row: number,
  col: number,
  type: TileType,
  rotation: Rotation = 0,
  opts?: { isOn?: boolean; properties?: TileProperties }
): void {
  board[row][col] = {
    row,
    col,
    type,
    rotation,
    visualRotation: rotation,
    isOn: type === 'switch' ? Boolean(opts?.isOn) : undefined,
    properties: opts?.properties ? { ...opts.properties } : undefined,
  };
}

describe('Phase 03B — Tri-State Algebra & Port Profiles', () => {
  it('evaluates exact tri-state truth tables for Inverter, AND, and XOR gates', () => {
    // Signal merge
    expect(mergeSignals('off', 'off')).toBe('off');
    expect(mergeSignals('off', 'low')).toBe('low');
    expect(mergeSignals('low', 'high')).toBe('high');
    expect(mergeSignals('high', 'off')).toBe('high');

    // Inverter: OFF must never conjure HIGH
    expect(evaluateInverter('off')).toBe('off');
    expect(evaluateInverter('high')).toBe('low');
    expect(evaluateInverter('low')).toBe('high');

    // AND Gate: any undriven ('off') input produces 'off'
    expect(evaluateAndGate('high', 'high')).toBe('high');
    expect(evaluateAndGate('high', 'low')).toBe('low');
    expect(evaluateAndGate('low', 'high')).toBe('low');
    expect(evaluateAndGate('low', 'low')).toBe('low');
    expect(evaluateAndGate('high', 'off')).toBe('off');
    expect(evaluateAndGate('off', 'high')).toBe('off');
    expect(evaluateAndGate('low', 'off')).toBe('off');
    expect(evaluateAndGate('off', 'off')).toBe('off');

    // XOR Gate: undriven ('off') strictly distinguished from driven 'low'
    expect(evaluateXorGate('high', 'low')).toBe('high');
    expect(evaluateXorGate('low', 'high')).toBe('high');
    expect(evaluateXorGate('high', 'high')).toBe('low');
    expect(evaluateXorGate('low', 'low')).toBe('low');
    expect(evaluateXorGate('high', 'off')).toBe('off');
    expect(evaluateXorGate('off', 'high')).toBe('off');
    expect(evaluateXorGate('low', 'off')).toBe('off');
    expect(evaluateXorGate('off', 'off')).toBe('off');
  });

  it('computes directed port profiles accurately across rotations and respects locked tiles', () => {
    expect(getTilePortProfile({ type: 'diode', rotation: 0 })).toEqual({
      inputs: ['S'],
      outputs: ['N'],
      bidirectional: false,
    });
    expect(getTilePortProfile({ type: 'diode', rotation: 90 })).toEqual({
      inputs: ['W'],
      outputs: ['E'],
      bidirectional: false,
    });
    expect(getTilePortProfile({ type: 'splitter', rotation: 0 })).toEqual({
      inputs: ['S', 'W', 'E'],
      outputs: ['S', 'W', 'E'],
      bidirectional: true,
    });
    expect(
      getTilePortProfile({
        type: 'splitter',
        rotation: 90,
        properties: { splitterVariant: 'cross' },
      })
    ).toEqual({
      inputs: ['W', 'N', 'E', 'S'],
      outputs: ['W', 'N', 'E', 'S'],
      bidirectional: true,
    });
    expect(getTilePortProfile({ type: 'and_gate', rotation: 90 })).toEqual({
      inputs: ['N', 'S'],
      outputs: ['E'],
      bidirectional: false,
    });

    // Locked tile cannot be interacted with
    const board = makeEmptyBoard(1, 2);
    place(board, 0, 0, 'diode', 90, { properties: { locked: true } });
    expect(isInteractiveTile(board[0][0])).toBe(false);
    expect(interactWithTile(board, 0, 0).changed).toBe(false);
  });
});

describe('Phase 03B — Splitter, Diode & Inverter Mechanics', () => {
  it('fans out a single input across multiple outputs on Splitter (T-junction & Cross)', () => {
    const board = makeEmptyBoard(3, 3);
    // Source at (2,1) facing N -> Cross Splitter at (1,1) -> fans out to W, E, N
    place(board, 2, 1, 'source', 0);
    place(board, 1, 1, 'splitter', 0, { properties: { splitterVariant: 'cross' } });
    place(board, 1, 0, 'destination', 90);
    place(board, 1, 2, 'destination', 270);
    place(board, 0, 1, 'destination', 180);

    const res = evaluateCircuit(board);
    expect(res.circuitStatus).toBe('stable');
    expect(res.isWon).toBe(true);
    expect(res.tileSignals.get('1,0')).toBe('high');
    expect(res.tileSignals.get('1,2')).toBe('high');
    expect(res.tileSignals.get('0,1')).toBe('high');

    // T-junction splitter (default) has no N opening at rot 0 -> only W and E receive power
    const tBoard = makeEmptyBoard(3, 3);
    place(tBoard, 2, 1, 'source', 0);
    place(tBoard, 1, 1, 'splitter', 0); // S, W, E
    place(tBoard, 1, 0, 'straight', 90);
    place(tBoard, 1, 2, 'straight', 90);
    place(tBoard, 0, 1, 'straight', 0); // NOT connected to T-junction's closed N face
    const tRes = evaluateCircuit(tBoard);
    expect(tRes.tileSignals.get('1,0')).toBe('high');
    expect(tRes.tileSignals.get('1,2')).toBe('high');
    expect(tRes.tileSignals.get('0,1')).toBeUndefined();
  });

  it('permits forward conduction and strictly blocks reverse flow on Diode', () => {
    const forward = makeEmptyBoard(1, 3);
    place(forward, 0, 0, 'source', 90);
    place(forward, 0, 1, 'diode', 90); // in: W, out: E
    place(forward, 0, 2, 'destination', 270);
    expect(evaluateCircuit(forward).isWon).toBe(true);

    // Reverse diode (rot 270 -> in: E, out: W) blocks current from W and logs blocked port
    const reverse = makeEmptyBoard(1, 3);
    place(reverse, 0, 0, 'source', 90);
    place(reverse, 0, 1, 'diode', 270);
    place(reverse, 0, 2, 'destination', 270);
    const revEval = evaluateCircuit(reverse);
    expect(revEval.isWon).toBe(false);
    expect(revEval.energized.has('0,2')).toBe(false);
    expect(revEval.trace.blockedPorts.get('0,1')?.has('W')).toBe(true);
    expect(revEval.trace.edges.some((e) => e.blocked && e.toKey === '0,1')).toBe(true);
  });

  it('evaluates Inverter cleanly: HIGH -> LOW, Switch(OFF) LOW -> HIGH, undriven OFF -> OFF', () => {
    // Undriven inverter must NOT conjure HIGH
    const floating = makeEmptyBoard(1, 2);
    place(floating, 0, 0, 'inverter', 90); // in: W (nothing), out: E
    place(floating, 0, 1, 'destination', 270);
    const floatRes = evaluateCircuit(floating);
    expect(floatRes.isWon).toBe(false);
    expect(floatRes.tileSignals.get('0,0')).toBeUndefined();

    // Source HIGH -> Inverter -> LOW (Destination NOT powered)
    const highIn = makeEmptyBoard(1, 3);
    place(highIn, 0, 0, 'source', 90);
    place(highIn, 0, 1, 'inverter', 90);
    place(highIn, 0, 2, 'destination', 270);
    const highRes = evaluateCircuit(highIn);
    expect(highRes.isWon).toBe(false);
    expect(highRes.tileSignals.get('0,1')).toBe('low');
    expect(highRes.tileSignals.get('0,2')).toBe('low');

    // Source HIGH -> Switch(OFF) emits LOW -> Inverter emits HIGH -> Destination wins!
    const lowIn = makeEmptyBoard(1, 4);
    place(lowIn, 0, 0, 'source', 90);
    place(lowIn, 0, 1, 'switch', 90, { isOn: false });
    place(lowIn, 0, 2, 'inverter', 90);
    place(lowIn, 0, 3, 'destination', 270);
    const lowRes = evaluateCircuit(lowIn);
    expect(lowRes.circuitStatus).toBe('stable');
    expect(lowRes.isWon).toBe(true);
    expect(lowRes.tileSignals.get('0,1')).toBe('low');
    expect(lowRes.tileSignals.get('0,2')).toBe('high');
    expect(lowRes.tileSignals.get('0,3')).toBe('high');
  });
});

describe('Phase 03B — Board-Level AND & XOR Gate Truth Tables', () => {
  function buildDualGateBoard(
    gateType: 'and_gate' | 'xor_gate',
    leftMode: 'off' | 'low' | 'high',
    rightMode: 'off' | 'low' | 'high'
  ): TileState[][] {
    // Gate at (1, 2) rot 0: inputs W (1,1) and E (1,3), output N (0,2) -> Destination (0,2)
    const board = makeEmptyBoard(2, 5);
    place(board, 1, 2, gateType, 0);
    place(board, 0, 2, 'destination', 180);

    if (leftMode === 'high') {
      place(board, 1, 0, 'source', 90);
      place(board, 1, 1, 'straight', 90);
    } else if (leftMode === 'low') {
      place(board, 1, 0, 'source', 90);
      place(board, 1, 1, 'switch', 90, { isOn: false });
    }

    if (rightMode === 'high') {
      place(board, 1, 4, 'source', 270);
      place(board, 1, 3, 'straight', 90);
    } else if (rightMode === 'low') {
      place(board, 1, 4, 'source', 270);
      place(board, 1, 3, 'switch', 90, { isOn: false });
    }

    return board;
  }

  it('AND gate: when both inputs are HIGH, both input routes are on the winning path', () => {
    const solved = evaluateCircuit(buildDualGateBoard('and_gate', 'high', 'high'));
    expect(solved.isWon).toBe(true);
    // Both sources, both input routes, the gate and the output route are all powering the destination.
    for (const key of ['1,0', '1,1', '1,2', '1,3', '1,4', '0,2']) {
      expect(solved.winningPath).toContain(key);
    }
    // Causes come before the tiles they power: the destination is last.
    expect(solved.winningPath[solved.winningPath.length - 1]).toBe('0,2');
    expect(solved.winningPath.indexOf('1,1')).toBeLessThan(solved.winningPath.indexOf('1,2'));
    expect(solved.winningPath.indexOf('1,3')).toBeLessThan(solved.winningPath.indexOf('1,2'));
  });

  it('AND gate: active routes follow the gate evaluation during play, not the solved state', () => {
    // Unsolved: the destination is removed, so nothing is on the winning path, yet the gate is HIGH.
    const unsolved = buildDualGateBoard('and_gate', 'high', 'high');
    unsolved[0][2] = { ...unsolved[0][2], type: 'empty', properties: undefined };
    const playing = evaluateCircuit(unsolved);
    expect(playing.isWon).toBe(false);
    expect(playing.winningPath).toEqual([]);
    expect(playing.andActiveRoutes.has('1,1')).toBe(true);
    expect(playing.andActiveRoutes.has('1,3')).toBe(true);
    expect(playing.andActiveRoutes.has('0,2')).toBe(false);

    // Solved: the output route is active as well.
    const solved = evaluateCircuit(buildDualGateBoard('and_gate', 'high', 'high'));
    expect(solved.andActiveRoutes).toEqual(new Set(['1,1', '1,3', '0,2']));

    // One input LOW: the gate is LOW, so no AND route is active.
    const oneLow = evaluateCircuit(buildDualGateBoard('and_gate', 'high', 'low'));
    expect(oneLow.andActiveRoutes.size).toBe(0);
  });

  it('verifies complete AND gate board behavior including undriven rejection', () => {
    expect(evaluateCircuit(buildDualGateBoard('and_gate', 'high', 'high')).isWon).toBe(true);

    const hiLo = evaluateCircuit(buildDualGateBoard('and_gate', 'high', 'low'));
    expect(hiLo.isWon).toBe(false);
    expect(hiLo.tileSignals.get('1,2')).toBe('low');

    const loLo = evaluateCircuit(buildDualGateBoard('and_gate', 'low', 'low'));
    expect(loLo.isWon).toBe(false);
    expect(loLo.tileSignals.get('1,2')).toBe('low');

    // Undriven right input produces NO output ('off')
    const hiOff = evaluateCircuit(buildDualGateBoard('and_gate', 'high', 'off'));
    expect(hiOff.isWon).toBe(false);
    expect(hiOff.tileSignals.get('1,2')).toBeUndefined();
    expect(hiOff.trace.gateInputs.get('1,2')).toEqual({ W: 'high', E: 'off' });
  });

  it('verifies complete XOR gate board behavior distinguishing OFF from driven LOW', () => {
    expect(evaluateCircuit(buildDualGateBoard('xor_gate', 'high', 'low')).isWon).toBe(true);
    expect(evaluateCircuit(buildDualGateBoard('xor_gate', 'low', 'high')).isWon).toBe(true);

    const hiHi = evaluateCircuit(buildDualGateBoard('xor_gate', 'high', 'high'));
    expect(hiHi.isWon).toBe(false);
    expect(hiHi.tileSignals.get('1,2')).toBe('low');

    const loLo = evaluateCircuit(buildDualGateBoard('xor_gate', 'low', 'low'));
    expect(loLo.isWon).toBe(false);
    expect(loLo.tileSignals.get('1,2')).toBe('low');

    // CRITICAL: HIGH + undriven OFF must NOT activate XOR (must return 'off', NOT 'high'!)
    const hiOff = evaluateCircuit(buildDualGateBoard('xor_gate', 'high', 'off'));
    expect(hiOff.isWon).toBe(false);
    expect(hiOff.tileSignals.get('1,2')).toBeUndefined();
    expect(hiOff.trace.gateInputs.get('1,2')).toEqual({ W: 'high', E: 'off' });
  });
});

describe('Phase 03B — Teleporter Pairing, Channel Isolation & Loop Safety', () => {
  it('transports signals cleanly across paired portals with entry/exit role clarity and isolates channels', () => {
    const board = makeEmptyBoard(3, 5);
    place(board, 0, 0, 'source', 90);
    place(board, 0, 1, 'teleporter', 270, { properties: { pairId: 'A' } }); // port W receives from source
    place(board, 0, 2, 'obstacle'); // sealed wall between portals
    place(board, 2, 3, 'teleporter', 90, { properties: { pairId: 'A' } }); // port E emits to dest
    place(board, 2, 4, 'destination', 270);

    // Unrelated channel B pair stays isolated
    place(board, 2, 0, 'teleporter', 90, { properties: { pairId: 'B' } });
    place(board, 0, 4, 'teleporter', 270, { properties: { pairId: 'B' } });

    const res = evaluateCircuit(board);
    expect(res.circuitStatus).toBe('stable');
    expect(res.isWon).toBe(true);
    expect(res.trace.teleporterRoles.get('0,1')).toBe('entry');
    expect(res.trace.teleporterRoles.get('2,3')).toBe('exit');
    expect(res.trace.teleporterRoles.get('2,0')).toBe('idle');
    expect(res.tileSignals.get('2,0')).toBeUndefined();
  });

  it('flags unpaired or >2-portal channels as invalid_topology and handles portal loops safely', () => {
    // Unpaired portal
    const unpaired = makeEmptyBoard(1, 3);
    place(unpaired, 0, 0, 'source', 90);
    place(unpaired, 0, 1, 'teleporter', 270, { properties: { pairId: 'C' } });
    place(unpaired, 0, 2, 'destination', 270);
    const unpairedRes = evaluateCircuit(unpaired);
    expect(unpairedRes.circuitStatus).toBe('invalid_topology');
    expect(unpairedRes.faultyTiles.has('0,1')).toBe(true);
    expect(unpairedRes.isWon).toBe(false);

    // Direct portal-to-portal loop terminates cleanly without hanging
    const loop = makeEmptyBoard(2, 3);
    place(loop, 0, 0, 'source', 90);
    place(loop, 0, 1, 'splitter', 90); // in: W, out: N, S
    place(loop, 1, 1, 'teleporter', 0, { properties: { pairId: 'A' } }); // port N
    place(loop, 1, 2, 'teleporter', 270, { properties: { pairId: 'A' } }); // port W (back to 1,1)
    const loopRes = evaluateCircuit(loop);
    expect(loopRes.circuitStatus).toBe('stable');
    expect(loopRes.tileSignals.get('1,1')).toBe('high');
    expect(loopRes.tileSignals.get('1,2')).toBe('high');
  });
});

describe('Phase 03B — Capacitor Discrete-Tick Charging & Strict Determinism', () => {
  it('charges deterministically across discrete ticks and is 100% idempotent on repeated calls', () => {
    const board = makeEmptyBoard(1, 3);
    place(board, 0, 0, 'source', 90);
    place(board, 0, 1, 'capacitor', 90, { properties: { chargeThreshold: 3 } }); // in: W, out: E
    place(board, 0, 2, 'destination', 270);

    const snapshotBefore = JSON.stringify(board);

    const eval1 = evaluateCircuit(board);
    const eval2 = evaluateCircuit(board);
    const eval3 = evaluateCircuit(board);

    // Board must NEVER be mutated by evaluation
    expect(JSON.stringify(board)).toBe(snapshotBefore);

    // Discrete tick history progresses strictly 0 -> 1 -> 2 -> 3
    expect(eval1.trace.tickHistory.map((t) => t.capacitorCharges['0,1'])).toEqual([0, 1, 2, 3]);
    expect(eval1.trace.tickHistory[0].tileSignals['0,2']).toBeUndefined();
    expect(eval1.trace.tickHistory[1].tileSignals['0,2']).toBe('low');
    expect(eval1.trace.tickHistory[2].tileSignals['0,2']).toBe('low');
    expect(eval1.trace.tickHistory[3].tileSignals['0,2']).toBe('high');

    expect(eval1.capacitorCharges.get('0,1')).toEqual({
      charge: 3,
      threshold: 3,
      discharged: true,
    });
    expect(eval1.isWon).toBe(true);

    // Repeated evaluations on unchanged board return identical state (no accumulation/reset bugs)
    expect(eval2.tickCount).toBe(eval1.tickCount);
    expect(eval2.capacitorCharges.get('0,1')).toEqual(eval1.capacitorCharges.get('0,1'));
    expect(eval3.capacitorCharges.get('0,1')).toEqual(eval1.capacitorCharges.get('0,1'));
  });
});

describe('Phase 03B — Oscillation Detection & Backward Compatibility', () => {
  it('detects unstable combinational inverter feedback loops and blocks winning', () => {
    const oscBoard = makeEmptyBoard(4, 4);
    place(oscBoard, 3, 1, 'source', 0);
    place(oscBoard, 2, 1, 'switch', 0, { isOn: false }); // injects LOW into (1,1) S
    place(oscBoard, 1, 1, 'splitter', 270); // ports: E, N, S
    place(oscBoard, 1, 2, 'straight', 90);
    place(oscBoard, 1, 3, 'corner', 270); // W-N
    place(oscBoard, 0, 3, 'corner', 180); // S-W
    place(oscBoard, 0, 2, 'inverter', 270); // in: E, out: W
    place(oscBoard, 0, 1, 'corner', 90); // E-S -> feeds back into (1,1) N

    const oscRes = evaluateCircuit(oscBoard);
    expect(oscRes.circuitStatus).toBe('oscillation_fault');
    expect(oscRes.faultyTiles.has('0,2')).toBe(true);
    expect(oscRes.invalidReason).toBeTruthy();
    expect(oscRes.isWon).toBe(false);
  });

  it('detects temporal capacitor-inverter feedback oscillations cleanly without hanging', () => {
    const tempOsc = makeEmptyBoard(4, 5);
    place(tempOsc, 3, 1, 'source', 0);
    place(tempOsc, 2, 1, 'switch', 0, { isOn: false }); // injects LOW into (1,1) S
    place(tempOsc, 1, 1, 'splitter', 270); // ports: E, N, S
    place(tempOsc, 1, 2, 'inverter', 90); // in: W (LOW -> HIGH), out: E
    place(tempOsc, 1, 3, 'capacitor', 90, { properties: { chargeThreshold: 2 } }); // charges on HIGH, then emits HIGH!
    place(tempOsc, 1, 4, 'corner', 270); // W-N
    place(tempOsc, 0, 4, 'corner', 180); // S-W
    place(tempOsc, 0, 3, 'straight', 90);
    place(tempOsc, 0, 2, 'straight', 90);
    place(tempOsc, 0, 1, 'corner', 90); // E-S -> feeds Capacitor HIGH back into (1,1) N, flipping Inverter LOW!

    const res = evaluateCircuit(tempOsc);
    expect(res.circuitStatus).toBe('oscillation_fault');
    expect(res.faultyTiles.has('1,3')).toBe(true);
    expect(res.isWon).toBe(false);
  });

  it('preserves 100% backward compatibility with all 10 existing levels', () => {
    for (const level of LEVELS) {
      const board = createBoardFromLevel(level);
      const res = evaluateCircuit(board);
      expect(res.circuitStatus).toBe('stable');
      expect(res.isWon).toBe(false);
      expect(res.tickCount).toBe(1);
      expect(res.faultyTiles.size).toBe(0);
    }
  });
});
