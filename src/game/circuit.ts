import type {
  CapacitorRuntimeState,
  CircuitEvaluation,
  CircuitStatus,
  DirectedSignalEdge,
  Direction,
  LevelConfig,
  Rotation,
  ScoreBreakdown,
  SignalState,
  SolutionStep,
  TeleporterRole,
  TickSnapshot,
  TileBlueprint,
  TilePortProfile,
  TileState,
  TileType,
} from './types';

export const GRID_SIZE = 7;

export const DIRECTION_DELTAS: Record<Direction, { dr: number; dc: number }> = {
  N: { dr: -1, dc: 0 },
  E: { dr: 0, dc: 1 },
  S: { dr: 1, dc: 0 },
  W: { dr: 0, dc: -1 },
};

export const OPPOSITE_DIRECTION: Record<Direction, Direction> = {
  N: 'S',
  E: 'W',
  S: 'N',
  W: 'E',
};

const DIR_ORDER: Direction[] = ['N', 'E', 'S', 'W'];

const MAX_COMBINATIONAL_PASSES = 24;
const MAX_SIMULATION_TICKS = 16;

export function tileKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function normalizeRotation(angle: number): Rotation {
  const mod = ((angle % 360) + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) {
    return mod;
  }
  return 0;
}

export function rotateDirection(dir: Direction, rotation: Rotation): Direction {
  const steps = rotation / 90;
  const idx = DIR_ORDER.indexOf(dir);
  return DIR_ORDER[(idx + steps) % 4];
}

export function mergeSignals(a: SignalState | undefined, b: SignalState | undefined): SignalState {
  if (a === 'high' || b === 'high') return 'high';
  if (a === 'low' || b === 'low') return 'low';
  return 'off';
}

export function evaluateInverter(input: SignalState): SignalState {
  if (input === 'high') return 'low';
  if (input === 'low') return 'high';
  return 'off';
}

/**
 * Precise tri-state AND gate:
 * - Any undriven ('off') input produces 'off' (no output created).
 * - HIGH + HIGH = HIGH.
 * - HIGH + LOW / LOW + HIGH / LOW + LOW = LOW.
 */
export function evaluateAndGate(inA: SignalState, inB: SignalState): SignalState {
  if (inA === 'off' || inB === 'off') return 'off';
  if (inA === 'high' && inB === 'high') return 'high';
  return 'low';
}

/**
 * Precise tri-state XOR gate:
 * - Undriven ('off') inputs are strictly distinguished from driven 'low': any 'off' input -> 'off'.
 * - HIGH + LOW / LOW + HIGH = HIGH.
 * - HIGH + HIGH / LOW + LOW = LOW.
 */
export function evaluateXorGate(inA: SignalState, inB: SignalState): SignalState {
  if (inA === 'off' || inB === 'off') return 'off';
  return inA !== inB ? 'high' : 'low';
}

/**
 * Returns the structured directional input/output port profile of any tile type.
 */
export function getTilePortProfile(
  tile: Pick<TileBlueprint, 'type' | 'rotation' | 'isOn' | 'properties'>
): TilePortProfile {
  const rot = normalizeRotation(tile.rotation);
  switch (tile.type) {
    case 'empty':
    case 'obstacle':
      return { inputs: [], outputs: [], bidirectional: false };

    case 'straight': {
      const dirs: Direction[] = rot === 0 || rot === 180 ? ['N', 'S'] : ['E', 'W'];
      return { inputs: dirs, outputs: dirs, bidirectional: true };
    }

    case 'corner': {
      const dirs: Direction[] = [rotateDirection('N', rot), rotateDirection('E', rot)];
      return { inputs: dirs, outputs: dirs, bidirectional: true };
    }

    case 'source':
      return { inputs: [], outputs: [rotateDirection('N', rot)], bidirectional: false };

    case 'destination':
      return { inputs: [rotateDirection('N', rot)], outputs: [], bidirectional: false };

    case 'switch': {
      const dirs: Direction[] = rot === 0 || rot === 180 ? ['N', 'S'] : ['E', 'W'];
      return {
        inputs: dirs,
        outputs: dirs,
        bidirectional: Boolean(tile.isOn),
      };
    }

    case 'splitter': {
      const dirs: Direction[] =
        tile.properties?.splitterVariant === 'cross'
          ? [
              rotateDirection('S', rot),
              rotateDirection('W', rot),
              rotateDirection('N', rot),
              rotateDirection('E', rot),
            ]
          : [rotateDirection('S', rot), rotateDirection('W', rot), rotateDirection('E', rot)];
      return { inputs: dirs, outputs: dirs, bidirectional: true };
    }

    case 'diode':
    case 'inverter':
    case 'capacitor':
      return {
        inputs: [rotateDirection('S', rot)],
        outputs: [rotateDirection('N', rot)],
        bidirectional: false,
      };

    case 'and_gate':
    case 'xor_gate':
      return {
        inputs: [rotateDirection('W', rot), rotateDirection('E', rot)],
        outputs: [rotateDirection('N', rot)],
        bidirectional: false,
      };

    case 'teleporter': {
      const port = rotateDirection('N', rot);
      return { inputs: [port], outputs: [port], bidirectional: true };
    }
  }
}

/**
 * Returns the conductive openings of a tile (backward-compatible with Phases 01–02).
 * - empty / obstacle / OFF switch: []
 * - passive & directed tiles: union of active input and output ports
 */
export function getTileOpenings(
  tile: Pick<TileBlueprint, 'type' | 'rotation' | 'isOn' | 'properties'>
): Direction[] {
  if (tile.type === 'switch' && !tile.isOn) {
    return [];
  }
  const profile = getTilePortProfile(tile);
  return Array.from(new Set([...profile.inputs, ...profile.outputs]));
}

const INTERACTIVE_TYPES = new Set<TileType>([
  'straight',
  'corner',
  'switch',
  'splitter',
  'diode',
  'inverter',
  'and_gate',
  'xor_gate',
  'teleporter',
  'capacitor',
]);

export function isInteractiveTile(
  tileOrType: TileType | Pick<TileBlueprint, 'type' | 'properties'>
): boolean {
  if (typeof tileOrType === 'string') {
    return INTERACTIVE_TYPES.has(tileOrType);
  }
  if (tileOrType.properties?.locked) {
    return false;
  }
  return INTERACTIVE_TYPES.has(tileOrType.type);
}

export function createBoardFromLevel(level: LevelConfig): TileState[][] {
  return level.initialGrid.map((row, r) =>
    row.map((cell, c) => ({
      row: r,
      col: c,
      type: cell.type,
      rotation: normalizeRotation(cell.rotation),
      visualRotation: normalizeRotation(cell.rotation),
      isOn: cell.type === 'switch' ? Boolean(cell.isOn) : undefined,
      properties: cell.properties ? { ...cell.properties } : undefined,
    }))
  );
}

export function interactWithTile(
  board: TileState[][],
  row: number,
  col: number
): { board: TileState[][]; changed: boolean; action: 'rotate' | 'toggle' | null } {
  const target = board[row]?.[col];
  if (!target || !isInteractiveTile(target)) {
    return { board, changed: false, action: null };
  }

  // Structural sharing: only the clicked row and cell are copied. Every other tile object is reused,
  // so the board stays immutable for callers and unchanged tiles keep their identity for rendering.
  const nextBoard = board.slice();
  nextBoard[row] = board[row].slice();
  const tile: TileState = {
    ...target,
    properties: target.properties ? { ...target.properties } : undefined,
  };
  nextBoard[row][col] = tile;

  if (tile.type === 'switch') {
    tile.isOn = !tile.isOn;
    return { board: nextBoard, changed: true, action: 'toggle' };
  }

  tile.visualRotation += 90;
  tile.rotation = normalizeRotation(tile.rotation + 90);
  return { board: nextBoard, changed: true, action: 'rotate' };
}

function getCapacitorThreshold(tile: TileState): number {
  const raw = tile.properties?.chargeThreshold;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    return Math.floor(raw);
  }
  return 2;
}

function isLogicGate(type: TileType): boolean {
  return type === 'inverter' || type === 'and_gate' || type === 'xor_gate';
}

interface CombinationalPassResult {
  tileSignals: Map<string, SignalState>;
  portInputs: Map<string, Partial<Record<Direction, SignalState>>>;
  portOutputs: Map<string, Partial<Record<Direction, SignalState>>>;
  edges: DirectedSignalEdge[];
  blockedPorts: Map<string, Set<Direction>>;
  teleporterRoles: Map<string, TeleporterRole>;
  activeConnections: Map<string, Set<Direction>>;
  nextGateOutputs: Map<string, SignalState>;
}

/** Board-constant data shared by every flood of one evaluation: cell keys and port profiles. */
interface BoardContext {
  rows: number;
  cols: number;
  keys: string[];
  profiles: TilePortProfile[];
}

const DIR_INDEX: Record<Direction, number> = { N: 0, E: 1, S: 2, W: 3 };

function buildBoardContext(board: TileState[][]): BoardContext {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const keys: string[] = new Array(rows * cols);
  const profiles: TilePortProfile[] = new Array(rows * cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      keys[r * cols + c] = tileKey(r, c);
      profiles[r * cols + c] = getTilePortProfile(board[r][c]);
    }
  }
  return { rows, cols, keys, profiles };
}

/**
 * Executes a single fresh signal flood from all active drivers (sources, capacitors,
 * and current combinational gate outputs) through passive conductors, directed diodes,
 * splitters, switches, and validated teleporter pairs.
 *
 * Hot-path notes: emit and edge dedupe use numeric ids; teleporter edges keep their string id,
 * which carries the pair id. Both kinds share one Map, so edges keep their insertion order.
 */
function runSignalFlood(
  board: TileState[][],
  ctx: BoardContext,
  gateOutputs: Map<string, SignalState>,
  capacitorOutputs: Map<string, SignalState>,
  teleporterPartners: Map<string, { row: number; col: number; pairId: string }>
): CombinationalPassResult {
  const { rows, cols, keys, profiles } = ctx;
  const cellCount = rows * cols;

  const tileSignals = new Map<string, SignalState>();
  const portInputs = new Map<string, Partial<Record<Direction, SignalState>>>();
  const portOutputs = new Map<string, Partial<Record<Direction, SignalState>>>();
  const blockedPorts = new Map<string, Set<Direction>>();
  const activeConnections = new Map<string, Set<Direction>>();
  const edgeMap = new Map<number | string, DirectedSignalEdge>();
  const teleporterEntryKeys = new Set<string>();
  const teleporterExitKeys = new Set<string>();

  const setPortInput = (key: string, dir: Direction, sig: SignalState) => {
    let rec = portInputs.get(key);
    if (!rec) {
      rec = {};
      portInputs.set(key, rec);
    }
    rec[dir] = mergeSignals(rec[dir], sig);
  };

  const setPortOutput = (key: string, dir: Direction, sig: SignalState) => {
    let rec = portOutputs.get(key);
    if (!rec) {
      rec = {};
      portOutputs.set(key, rec);
    }
    rec[dir] = mergeSignals(rec[dir], sig);
  };

  const markBlocked = (key: string, dir: Direction) => {
    let set = blockedPorts.get(key);
    if (!set) {
      set = new Set();
      blockedPorts.set(key, set);
    }
    set.add(dir);
  };

  const markActiveConn = (key: string, dir: Direction) => {
    let set = activeConnections.get(key);
    if (!set) {
      set = new Set();
      activeConnections.set(key, set);
    }
    set.add(dir);
  };

  const recordEdge = (edge: DirectedSignalEdge, fromIdx: number, toIdx: number) => {
    const blockedBit = edge.blocked ? 1 : 0;
    const id: number | string =
      edge.viaTeleporterPair === undefined
        ? ((fromIdx * cellCount + toIdx) * 4 + DIR_INDEX[edge.direction]) * 2 + blockedBit
        : `${edge.fromKey}->${edge.toKey}:${edge.direction}:${edge.viaTeleporterPair}:${blockedBit ? 'B' : 'O'}`;
    const existing = edgeMap.get(id);
    if (!existing || (existing.signal !== 'high' && edge.signal === 'high')) {
      edgeMap.set(id, edge);
    }
  };

  // Queue items represent a driven signal ('high' or 'low') being emitted out of (row, col) in `outDir`
  // OR arriving at a teleporter exit portal.
  interface EmitTask {
    row: number;
    col: number;
    outDir: Direction;
    signal: 'high' | 'low';
  }

  const queue: EmitTask[] = [];
  let head = 0;
  const visitedEmits = new Set<number>();

  const enqueueEmit = (row: number, col: number, outDir: Direction, signal: 'high' | 'low') => {
    const idx = row * cols + col;
    const visitId = (idx * 4 + DIR_INDEX[outDir]) * 2 + (signal === 'high' ? 1 : 0);
    if (visitedEmits.has(visitId)) return;
    visitedEmits.add(visitId);
    const key = keys[idx];
    setPortOutput(key, outDir, signal);
    tileSignals.set(key, mergeSignals(tileSignals.get(key), signal));
    queue.push({ row, col, outDir, signal });
  };

  // Seed all active drivers: Sources, Capacitors (current tick output), and Logic Gates (current pass output)
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = board[r][c];
      const key = keys[r * cols + c];
      const profile = profiles[r * cols + c];

      if (tile.type === 'source') {
        for (const outDir of profile.outputs) {
          enqueueEmit(r, c, outDir, 'high');
        }
      } else if (tile.type === 'capacitor') {
        const capSig = capacitorOutputs.get(key) ?? 'off';
        if (capSig === 'high' || capSig === 'low') {
          for (const outDir of profile.outputs) {
            enqueueEmit(r, c, outDir, capSig);
          }
        }
      } else if (isLogicGate(tile.type)) {
        const gateSig = gateOutputs.get(key) ?? 'off';
        if (gateSig === 'high' || gateSig === 'low') {
          for (const outDir of profile.outputs) {
            enqueueEmit(r, c, outDir, gateSig);
          }
        }
      }
    }
  }

  // BFS propagation across physical neighbors and validated teleporter pairs (FIFO, head index).
  while (head < queue.length) {
    const task = queue[head++];
    const fromIdx = task.row * cols + task.col;
    const fromKey = keys[fromIdx];
    const { dr, dc } = DIRECTION_DELTAS[task.outDir];
    const nr = task.row + dr;
    const nc = task.col + dc;

    if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) {
      continue;
    }

    const nIdx = nr * cols + nc;
    const neighbor = board[nr][nc];
    const neighborKey = keys[nIdx];
    const entryDir = OPPOSITE_DIRECTION[task.outDir];
    const neighborProfile = profiles[nIdx];

    // Check if neighbor accepts incoming signal on entryDir
    if (!neighborProfile.inputs.includes(entryDir)) {
      // Detect reverse-blocked port on directed tiles (e.g., diode output, splitter output, gate output)
      if (neighborProfile.outputs.includes(entryDir)) {
        markBlocked(neighborKey, entryDir);
        recordEdge(
          {
            fromKey,
            toKey: neighborKey,
            direction: task.outDir,
            signal: task.signal,
            blocked: true,
          },
          fromIdx,
          nIdx
        );
      }
      continue;
    }

    // Valid physical connection from `fromKey` -> `neighborKey`
    setPortInput(neighborKey, entryDir, task.signal);
    recordEdge(
      {
        fromKey,
        toKey: neighborKey,
        direction: task.outDir,
        signal: task.signal,
      },
      fromIdx,
      nIdx
    );

    if (task.signal === 'high') {
      // Preserve legacy activeConnections for HIGH current (excluding OFF switches)
      if (neighbor.type !== 'switch' || neighbor.isOn) {
        markActiveConn(fromKey, task.outDir);
        markActiveConn(neighborKey, entryDir);
      }
    }

    // Route through neighbor according to its tile type
    switch (neighbor.type) {
      case 'straight':
      case 'corner': {
        tileSignals.set(neighborKey, mergeSignals(tileSignals.get(neighborKey), task.signal));
        for (const outDir of neighborProfile.outputs) {
          if (outDir !== entryDir) {
            enqueueEmit(nr, nc, outDir, task.signal);
          }
        }
        break;
      }

      case 'switch': {
        if (neighbor.isOn) {
          tileSignals.set(neighborKey, mergeSignals(tileSignals.get(neighborKey), task.signal));
          for (const outDir of neighborProfile.outputs) {
            if (outDir !== entryDir) {
              enqueueEmit(nr, nc, outDir, task.signal);
            }
          }
        } else {
          // OFF switch blocks HIGH electricity (preserving Levels 1–10) and emits driven LOW downstream
          markBlocked(neighborKey, entryDir);
          tileSignals.set(neighborKey, mergeSignals(tileSignals.get(neighborKey), 'low'));
          const oppDir = OPPOSITE_DIRECTION[entryDir];
          if (neighborProfile.outputs.includes(oppDir)) {
            enqueueEmit(nr, nc, oppDir, 'low');
          }
        }
        break;
      }

      case 'splitter': {
        tileSignals.set(neighborKey, mergeSignals(tileSignals.get(neighborKey), task.signal));
        for (const outDir of neighborProfile.outputs) {
          if (outDir !== entryDir) {
            enqueueEmit(nr, nc, outDir, task.signal);
          }
        }
        break;
      }

      case 'diode': {
        tileSignals.set(neighborKey, mergeSignals(tileSignals.get(neighborKey), task.signal));
        for (const outDir of neighborProfile.outputs) {
          enqueueEmit(nr, nc, outDir, task.signal);
        }
        break;
      }

      case 'teleporter': {
        tileSignals.set(neighborKey, mergeSignals(tileSignals.get(neighborKey), task.signal));
        const partner = teleporterPartners.get(neighborKey);
        if (partner) {
          const partnerIdx = partner.row * cols + partner.col;
          const partnerKey = keys[partnerIdx];
          const partnerProfile = profiles[partnerIdx];
          teleporterEntryKeys.add(neighborKey);
          teleporterExitKeys.add(partnerKey);
          tileSignals.set(partnerKey, mergeSignals(tileSignals.get(partnerKey), task.signal));

          for (const exitDir of partnerProfile.outputs) {
            recordEdge(
              {
                fromKey: neighborKey,
                toKey: partnerKey,
                direction: exitDir,
                signal: task.signal,
                viaTeleporterPair: partner.pairId,
              },
              nIdx,
              partnerIdx
            );
            enqueueEmit(partner.row, partner.col, exitDir, task.signal);
          }
        }
        break;
      }

      case 'destination': {
        tileSignals.set(neighborKey, mergeSignals(tileSignals.get(neighborKey), task.signal));
        break;
      }

      case 'capacitor':
      case 'inverter':
      case 'and_gate':
      case 'xor_gate':
        // Inputs recorded in portInputs; evaluated after flood completes
        break;
    }
  }

  // Evaluate next combinational gate outputs from the freshly flooded portInputs
  const nextGateOutputs = new Map<string, SignalState>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = board[r][c];
      if (!isLogicGate(tile.type)) continue;

      const idx = r * cols + c;
      const key = keys[idx];
      const profile = profiles[idx];
      const inputs = portInputs.get(key) ?? {};

      let outSig: SignalState = 'off';
      if (tile.type === 'inverter') {
        const inSig = inputs[profile.inputs[0]] ?? 'off';
        outSig = evaluateInverter(inSig);
      } else if (tile.type === 'and_gate') {
        const inA = inputs[profile.inputs[0]] ?? 'off';
        const inB = inputs[profile.inputs[1]] ?? 'off';
        outSig = evaluateAndGate(inA, inB);
      } else if (tile.type === 'xor_gate') {
        const inA = inputs[profile.inputs[0]] ?? 'off';
        const inB = inputs[profile.inputs[1]] ?? 'off';
        outSig = evaluateXorGate(inA, inB);
      }

      nextGateOutputs.set(key, outSig);
      if (outSig !== 'off') {
        tileSignals.set(key, outSig);
      }
    }
  }

  // Classify teleporter visual roles (entry / exit / bidirectional / idle)
  const teleporterRoles = new Map<string, TeleporterRole>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c].type !== 'teleporter') continue;
      const key = keys[r * cols + c];
      const isEntry = teleporterEntryKeys.has(key);
      const isExit = teleporterExitKeys.has(key);
      if (isEntry && isExit) {
        teleporterRoles.set(key, 'bidirectional');
      } else if (isEntry) {
        teleporterRoles.set(key, 'entry');
      } else if (isExit) {
        teleporterRoles.set(key, 'exit');
      } else {
        teleporterRoles.set(key, 'idle');
      }
    }
  }

  return {
    tileSignals,
    portInputs,
    portOutputs,
    edges: Array.from(edgeMap.values()),
    blockedPorts,
    teleporterRoles,
    activeConnections,
    nextGateOutputs,
  };
}

/** Same entries, same values: equivalent to comparing serializeMap() output, without building strings. */
function sameGateOutputs(a: Map<string, SignalState>, b: Map<string, SignalState>): boolean {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) {
    if (b.get(k) !== v) return false;
  }
  return true;
}

function serializeMap(map: Map<string, SignalState | number>): string {
  return Array.from(map.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('|');
}

/**
 * Computes energizedDepth and winningPath from sources to destination along active signal edges.
 */
function computePathTelemetry(
  board: TileState[][],
  andGateKeys: Set<string>,
  edges: DirectedSignalEdge[],
  tileSignals: Map<string, SignalState>,
  isWon: boolean,
  destKeys: string[]
): { energizedDepth: Map<string, number>; winningPath: string[] } {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;

  const adj = new Map<string, Array<{ to: string; signal: SignalState }>>();
  for (const edge of edges) {
    if (edge.blocked || edge.signal === 'off') continue;
    let list = adj.get(edge.fromKey);
    if (!list) {
      list = [];
      adj.set(edge.fromKey, list);
    }
    list.push({ to: edge.toKey, signal: edge.signal });
  }

  const energizedDepth = new Map<string, number>();
  const parent = new Map<string, string | null>();
  const queue: Array<{ key: string; depth: number }> = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c].type === 'source') {
        const key = tileKey(r, c);
        energizedDepth.set(key, 0);
        parent.set(key, null);
        queue.push({ key, depth: 0 });
      }
    }
  }

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const neighbors = adj.get(curr.key) ?? [];
    // Prefer HIGH edges first so winning path chooses clean energized conduits
    neighbors.sort((a, b) => (a.signal === 'high' ? 0 : 1) - (b.signal === 'high' ? 0 : 1));
    for (const next of neighbors) {
      if (!energizedDepth.has(next.to)) {
        energizedDepth.set(next.to, curr.depth + 1);
        parent.set(next.to, curr.key);
        queue.push({ key: next.to, depth: curr.depth + 1 });
      }
    }
  }

  // Keep energizedDepth strictly for energized ('high') tiles plus sources
  for (const key of Array.from(energizedDepth.keys())) {
    if (tileSignals.get(key) !== 'high') {
      energizedDepth.delete(key);
    }
  }

  // An AND gate emits HIGH only when BOTH inputs are HIGH, so every HIGH input route is a cause of
  // its output. The BFS parent records only one of them, so AND gates take all HIGH inputs instead.
  // Every other tile keeps its single BFS parent, so linear paths are unchanged.
  const highInputsOfAnd = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.blocked || edge.signal !== 'high') continue;
    if (!andGateKeys.has(edge.toKey)) continue;
    let list = highInputsOfAnd.get(edge.toKey);
    if (!list) {
      list = [];
      highInputsOfAnd.set(edge.toKey, list);
    }
    if (!list.includes(edge.fromKey)) list.push(edge.fromKey);
  }

  const causesOf = (key: string): string[] => {
    const andInputs = highInputsOfAnd.get(key);
    if (andInputs) return [...andInputs].sort();
    const p = parent.get(key);
    return p ? [p] : [];
  };

  const winningPath: string[] = [];
  if (isWon && destKeys.length > 0) {
    // Post-order walk: causes are emitted before the tiles they power, source to destination.
    const emitted = new Set<string>();
    const inProgress = new Set<string>();
    const emit = (key: string): void => {
      if (emitted.has(key) || inProgress.has(key)) return;
      inProgress.add(key);
      for (const cause of causesOf(key)) emit(cause);
      inProgress.delete(key);
      emitted.add(key);
      winningPath.push(key);
    };
    for (const dk of destKeys) {
      if (!parent.has(dk)) continue;
      emit(dk);
    }
  }

  return { energizedDepth, winningPath };
}

/**
 * Deterministic discrete-tick signal-processing engine.
 * - 100% pure and idempotent: repeated calls on an unchanged board return identical results.
 * - Backward-compatible with all Legacy Level 1–10 boards.
 * - Supports tri-state logic (off/low/high), directed ports, splitters, diodes,
 *   inverters, AND/XOR gates, paired teleporters, discrete-tick capacitors, and cycle detection.
 */
export function evaluateCircuit(board: TileState[][]): CircuitEvaluation {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;

  const sourceKeys: string[] = [];
  const destKeys: string[] = [];
  const capacitorKeys: string[] = [];
  const teleportersByPair = new Map<string, Array<{ row: number; col: number; key: string }>>();
  const andGateKeys = new Set<string>();

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = board[r][c];
      const key = tileKey(r, c);
      if (tile.type === 'and_gate') {
        andGateKeys.add(key);
      }
      if (tile.type === 'source') {
        sourceKeys.push(key);
      } else if (tile.type === 'destination') {
        destKeys.push(key);
      } else if (tile.type === 'capacitor') {
        capacitorKeys.push(key);
      } else if (tile.type === 'teleporter') {
        const pairId = tile.properties?.pairId ?? 'A';
        const list = teleportersByPair.get(pairId) ?? [];
        list.push({ row: r, col: c, key });
        teleportersByPair.set(pairId, list);
      }
    }
  }

  const faultyTiles = new Set<string>();
  let circuitStatus: CircuitStatus = 'stable';
  let invalidReason: string | null = null;

  // Validate teleporter pairs (each pairId must have exactly 2 portals)
  const teleporterPartners = new Map<string, { row: number; col: number; pairId: string }>();
  for (const [pairId, list] of teleportersByPair.entries()) {
    if (list.length === 2) {
      teleporterPartners.set(list[0].key, {
        row: list[1].row,
        col: list[1].col,
        pairId,
      });
      teleporterPartners.set(list[1].key, {
        row: list[0].row,
        col: list[0].col,
        pairId,
      });
    } else {
      circuitStatus = 'invalid_topology';
      invalidReason = `Teleporter channel ${pairId} requires exactly 2 paired portals (found ${list.length}).`;
      for (const item of list) {
        faultyTiles.add(item.key);
      }
    }
  }

  // Initialize discrete-tick capacitor state (never mutates board)
  const capCharges = new Map<string, number>();
  for (const key of capacitorKeys) {
    capCharges.set(key, 0);
  }

  const tickHistory: TickSnapshot[] = [];
  const seenTickStates = new Map<string, number>();
  const ctx = buildBoardContext(board);
  let finalPass: CombinationalPassResult | null = null;
  let ticksExecuted = 0;

  for (let tick = 0; tick < MAX_SIMULATION_TICKS; tick++) {
    ticksExecuted = tick + 1;

    // Determine each capacitor's emitted signal for this discrete tick
    const capOutputs = new Map<string, SignalState>();
    for (const key of capacitorKeys) {
      const [rStr, cStr] = key.split(',');
      const tile = board[Number(rStr)][Number(cStr)];
      const threshold = getCapacitorThreshold(tile);
      const charge = capCharges.get(key) ?? 0;
      if (charge >= threshold) {
        capOutputs.set(key, 'high');
      } else if (charge > 0) {
        capOutputs.set(key, 'low');
      } else {
        capOutputs.set(key, 'off');
      }
    }

    // Solve combinational gates to a fixed point within this tick
    let gateOutputs = new Map<string, SignalState>();
    const seenPassHashes = new Map<string, Map<string, SignalState>>();
    let passResult = runSignalFlood(board, ctx, gateOutputs, capOutputs, teleporterPartners);
    let oscillated = false;

    for (let pass = 0; pass < MAX_COMBINATIONAL_PASSES; pass++) {
      if (sameGateOutputs(gateOutputs, passResult.nextGateOutputs)) {
        // Combinational steady state achieved
        break;
      }

      const nextHash = serializeMap(passResult.nextGateOutputs);
      if (seenPassHashes.has(nextHash)) {
        // Combinational feedback oscillation detected (e.g. odd-inverter loop)
        oscillated = true;
        const priorOutputs = seenPassHashes.get(nextHash)!;
        for (const [k, sig] of passResult.nextGateOutputs.entries()) {
          if (gateOutputs.get(k) !== sig || priorOutputs.get(k) !== gateOutputs.get(k)) {
            faultyTiles.add(k);
          }
        }
        circuitStatus = 'oscillation_fault';
        invalidReason = 'Unstable feedback oscillation detected in logic circuit.';
        break;
      }

      seenPassHashes.set(serializeMap(gateOutputs), new Map(gateOutputs));
      gateOutputs = passResult.nextGateOutputs;
      passResult = runSignalFlood(board, ctx, gateOutputs, capOutputs, teleporterPartners);
    }

    finalPass = passResult;

    // Snapshot this tick for Signal Trace / verification
    const snapSignals: Record<string, SignalState> = {};
    for (const [k, v] of passResult.tileSignals.entries()) {
      snapSignals[k] = v;
    }
    const snapCharges: Record<string, number> = {};
    for (const [k, v] of capCharges.entries()) {
      snapCharges[k] = v;
    }
    tickHistory.push({
      tick,
      tileSignals: snapSignals,
      capacitorCharges: snapCharges,
    });

    if (oscillated) {
      break;
    }

    // No capacitors -> single tick is complete
    if (capacitorKeys.length === 0) {
      break;
    }

    // Advance capacitor charges for the next discrete tick
    const nextCapCharges = new Map<string, number>();
    let anyCapChanged = false;

    for (const key of capacitorKeys) {
      const [rStr, cStr] = key.split(',');
      const tile = board[Number(rStr)][Number(cStr)];
      const threshold = getCapacitorThreshold(tile);
      const profile = getTilePortProfile(tile);
      const inDir = profile.inputs[0];
      const inSig = passResult.portInputs.get(key)?.[inDir] ?? 'off';
      const prevCharge = capCharges.get(key) ?? 0;

      const nextCharge = inSig === 'high' ? Math.min(threshold, prevCharge + 1) : 0;
      nextCapCharges.set(key, nextCharge);
      if (nextCharge !== prevCharge) {
        anyCapChanged = true;
      }
    }

    if (!anyCapChanged) {
      break;
    }

    const tickStateHash = `${serializeMap(nextCapCharges)}::${serializeMap(gateOutputs)}`;
    if (seenTickStates.has(tickStateHash)) {
      // Cross-tick temporal oscillation (e.g., capacitor charging then inverting its own feed)
      circuitStatus = 'oscillation_fault';
      invalidReason = 'Temporal feedback oscillation detected across capacitor ticks.';
      for (const key of capacitorKeys) {
        faultyTiles.add(key);
      }
      break;
    }
    seenTickStates.set(tickStateHash, tick);

    for (const [k, v] of nextCapCharges.entries()) {
      capCharges.set(k, v);
    }
  }

  // The tick loop assigns finalPass before any break, so it is set whenever the loop runs.
  const resolvedPass: CombinationalPassResult =
    finalPass ?? runSignalFlood(board, ctx, new Map(), new Map(), teleporterPartners);

  // Assemble runtime capacitor summary
  const capacitorCharges = new Map<string, CapacitorRuntimeState>();
  for (const key of capacitorKeys) {
    const [rStr, cStr] = key.split(',');
    const tile = board[Number(rStr)][Number(cStr)];
    const threshold = getCapacitorThreshold(tile);
    const charge = capCharges.get(key) ?? 0;
    capacitorCharges.set(key, {
      charge,
      threshold,
      discharged: charge >= threshold,
    });
  }

  // Assemble energized set (strictly HIGH tiles — 100% compatible with Levels 1–10)
  const energized = new Set<string>();
  for (const [key, sig] of resolvedPass.tileSignals.entries()) {
    if (sig === 'high') {
      energized.add(key);
    }
  }
  for (const srcKey of sourceKeys) {
    energized.add(srcKey);
    resolvedPass.tileSignals.set(srcKey, 'high');
  }

  // Evaluate win condition: stable circuit + all destinations receiving HIGH
  const allDestinationsPowered =
    destKeys.length > 0 && destKeys.every((dk) => resolvedPass.tileSignals.get(dk) === 'high');
  const isWon = circuitStatus === 'stable' && allDestinationsPowered;

  const { energizedDepth, winningPath } = computePathTelemetry(
    board,
    andGateKeys,
    resolvedPass.edges,
    resolvedPass.tileSignals,
    isWon,
    destKeys
  );

  // Collect gate input snapshots for Signal Trace visualization
  const gateInputs = new Map<string, Partial<Record<Direction, SignalState>>>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tile = board[r][c];
      if (isLogicGate(tile.type) || tile.type === 'diode' || tile.type === 'capacitor') {
        const key = tileKey(r, c);
        const profile = getTilePortProfile(tile);
        const rec: Partial<Record<Direction, SignalState>> = {};
        const observed = resolvedPass.portInputs.get(key) ?? {};
        for (const inDir of profile.inputs) {
          rec[inDir] = observed[inDir] ?? 'off';
        }
        gateInputs.set(key, rec);
      }
    }
  }

  // Active AND-gate routes, derived from the final pass: a gate whose evaluated output is HIGH drives
  // its HIGH input edges and its HIGH output edge. Both input routes and the output route are marked.
  const andActiveRoutes = new Set<string>();
  for (const edge of resolvedPass.edges) {
    if (edge.blocked || edge.signal !== 'high') continue;
    if (andGateKeys.has(edge.toKey) && resolvedPass.nextGateOutputs.get(edge.toKey) === 'high') {
      andActiveRoutes.add(edge.fromKey);
    }
    if (andGateKeys.has(edge.fromKey) && resolvedPass.nextGateOutputs.get(edge.fromKey) === 'high') {
      andActiveRoutes.add(edge.toKey);
    }
  }

  return {
    energized,
    energizedDepth,
    activeConnections: resolvedPass.activeConnections,
    isWon,
    winningPath,
    andActiveRoutes,
    tileSignals: resolvedPass.tileSignals,
    portInputs: resolvedPass.portInputs,
    portOutputs: resolvedPass.portOutputs,
    capacitorCharges,
    tickCount: ticksExecuted,
    circuitStatus,
    faultyTiles,
    invalidReason,
    trace: {
      edges: resolvedPass.edges,
      blockedPorts: resolvedPass.blockedPorts,
      gateInputs,
      teleporterRoles: resolvedPass.teleporterRoles,
      tickHistory,
    },
  };
}

function sameDirections(a: Direction[], b: Direction[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((dir) => b.includes(dir));
}

function samePortProfile(a: TilePortProfile, b: TilePortProfile): boolean {
  return sameDirections(a.inputs, b.inputs) && sameDirections(a.outputs, b.outputs);
}

export function isTileMatchingSolution(tile: TileState, step: SolutionStep): boolean {
  if (tile.type === 'switch') {
    return Boolean(tile.isOn) === Boolean(step.isOn);
  }
  const currentProfile = getTilePortProfile(tile);
  const targetProfile = getTilePortProfile({
    type: tile.type,
    rotation: step.rotation,
    isOn: step.isOn,
    properties: tile.properties,
  });
  return samePortProfile(currentProfile, targetProfile);
}

/**
 * Computes minimum clockwise clicks required for a single tile to match its target solution state.
 */
export function minClicksToMatch(
  tile: Pick<TileBlueprint, 'type' | 'rotation' | 'isOn' | 'properties'>,
  step: SolutionStep
): number {
  if (tile.properties?.locked) {
    return 0;
  }
  if (tile.type === 'switch') {
    return Boolean(tile.isOn) === Boolean(step.isOn) ? 0 : 1;
  }
  if (!isInteractiveTile(tile)) {
    return 0;
  }
  const targetProfile = getTilePortProfile({
    type: tile.type,
    rotation: step.rotation,
    properties: tile.properties,
  });
  for (let clicks = 0; clicks < 4; clicks++) {
    const candidateRot = normalizeRotation(tile.rotation + clicks * 90);
    const candidateProfile = getTilePortProfile({
      type: tile.type,
      rotation: candidateRot,
      properties: tile.properties,
    });
    if (samePortProfile(candidateProfile, targetProfile)) {
      return clicks;
    }
  }
  return 0;
}

/**
 * Finds the next unsolved interactive tile along the level's verified solution path
 * (ordered from source toward destination) and returns an updated board with that tile fixed.
 */
export function applyHintToBoard(
  board: TileState[][],
  level: LevelConfig
): { board: TileState[][]; hintedTile: { row: number; col: number } | null } {
  for (const step of level.solutionPath) {
    const tile = board[step.row]?.[step.col];
    if (!tile || !isInteractiveTile(tile)) {
      continue;
    }
    if (!isTileMatchingSolution(tile, step)) {
      const nextBoard = board.map((r) =>
        r.map((cell) => ({
          ...cell,
          properties: cell.properties ? { ...cell.properties } : undefined,
        }))
      );
      const target = nextBoard[step.row][step.col];
      if (target.type === 'switch') {
        target.isOn = Boolean(step.isOn);
      } else {
        const clicks = minClicksToMatch(target, step);
        target.visualRotation += clicks * 90;
        target.rotation = normalizeRotation(target.rotation + clicks * 90);
      }
      return {
        board: nextBoard,
        hintedTile: { row: step.row, col: step.col },
      };
    }
  }

  return { board, hintedTile: null };
}

export function calculateScore(
  level: LevelConfig,
  moves: number,
  elapsedSeconds: number,
  hintsUsed: number
): ScoreBreakdown {
  const baseScore = 1000 + level.id * 150;
  const extraMoves = Math.max(0, moves - level.parMoves);
  const moveBonus = Math.max(0, 500 - extraMoves * 45);

  const timeWindow = Math.max(1, level.timeLimit - level.parTime);
  const extraTime = Math.max(0, elapsedSeconds - level.parTime);
  const timeRatio = Math.max(0, 1 - extraTime / timeWindow);
  const timeBonus = Math.round(500 * timeRatio);

  const hintPenalty = hintsUsed * 150;
  const totalScore = Math.max(250, baseScore + moveBonus + timeBonus - hintPenalty);

  let stars: 1 | 2 | 3 = 1;
  if (
    moves <= level.starTargets.threeStarMoves &&
    elapsedSeconds <= level.starTargets.threeStarTime &&
    hintsUsed === 0
  ) {
    stars = 3;
  } else if (
    moves <= level.starTargets.twoStarMoves &&
    elapsedSeconds <= level.starTargets.twoStarTime
  ) {
    stars = 2;
  }

  return {
    baseScore,
    moveBonus,
    timeBonus,
    hintPenalty,
    totalScore,
    stars,
  };
}
