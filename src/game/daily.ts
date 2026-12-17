import {
  createBoardFromLevel,
  evaluateCircuit,
  GRID_SIZE,
  minClicksToMatch,
  normalizeRotation,
  tileKey,
} from './circuit';
import type {
  DailyProgressData,
  DailyPuzzleConfig,
  DailyRecord,
  DailyStats,
  Direction,
  Rotation,
  SolutionStep,
  TileBlueprint,
  TileProperties,
  TileType,
} from './types';

export const DAILY_EPOCH_UTC = '2026-01-01';
const MS_PER_DAY = 86_400_000;

/**
 * Returns the canonical UTC date key (`YYYY-MM-DD`) so every player worldwide
 * gets the exact same puzzle for a given challenge day regardless of local timezone.
 */
export function getUtcDateKey(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidUtcDateKey(dateKey: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function utcDateKeyToMidnightMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addUtcDays(dateKey: string, deltaDays: number): string {
  const ms = utcDateKeyToMidnightMs(dateKey) + deltaDays * MS_PER_DAY;
  return getUtcDateKey(new Date(ms));
}

export function daysBetweenUtcKeys(olderKey: string, newerKey: string): number {
  return Math.round(
    (utcDateKeyToMidnightMs(newerKey) - utcDateKeyToMidnightMs(olderKey)) / MS_PER_DAY
  );
}

export function getDailyChallengeNumber(dateKey: string): number {
  const diff = daysBetweenUtcKeys(DAILY_EPOCH_UTC, dateKey);
  return Math.max(1, diff + 1);
}

export function getMsUntilNextDailyUtc(now: Date = new Date()): number {
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(0, nextMidnight - now.getTime());
}

export function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// ==================== DETERMINISTIC SEEDED PRNG ====================

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seedStr: string): () => number {
  let state = hashSeed(seedStr) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

// ==================== PATH & TILE HELPERS ====================

interface CellSpec {
  row: number;
  col: number;
  type: TileType;
  solvedRotation: Rotation;
  initialRotation?: Rotation;
  solvedOn?: boolean;
  initialOn?: boolean;
  properties?: TileProperties;
}

function dirBetween(r1: number, c1: number, r2: number, c2: number): Direction {
  if (r2 === r1 - 1 && c2 === c1) return 'N';
  if (r2 === r1 + 1 && c2 === c1) return 'S';
  if (r2 === r1 && c2 === c1 + 1) return 'E';
  return 'W';
}

function dirToSingleRotation(dir: Direction): Rotation {
  switch (dir) {
    case 'N':
      return 0;
    case 'E':
      return 90;
    case 'S':
      return 180;
    case 'W':
      return 270;
  }
}

function pairToWire(a: Direction, b: Direction): { type: 'straight' | 'corner'; rotation: Rotation } {
  const set = new Set([a, b]);
  if (set.has('N') && set.has('S')) return { type: 'straight', rotation: 0 };
  if (set.has('E') && set.has('W')) return { type: 'straight', rotation: 90 };
  if (set.has('N') && set.has('E')) return { type: 'corner', rotation: 0 };
  if (set.has('E') && set.has('S')) return { type: 'corner', rotation: 90 };
  if (set.has('S') && set.has('W')) return { type: 'corner', rotation: 180 };
  return { type: 'corner', rotation: 270 };
}

function scrambleRotation(
  type: TileType,
  solved: Rotation,
  rng: () => number
): Rotation {
  if (type === 'straight') {
    return normalizeRotation(solved + 90);
  }
  const steps = pickInt(rng, 1, 2);
  return normalizeRotation(solved + steps * 90);
}

/**
 * Generates a deterministic self-avoiding monotonic-ish path across columns [startCol..endCol]
 * inside rows [minRow..maxRow] so it never self-intersects and always stays inside 7x7 bounds.
 */
function buildSerpentinePath(
  rng: () => number,
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
  minRow = 0,
  maxRow = GRID_SIZE - 1
): Array<{ row: number; col: number }> {
  const pts: Array<{ row: number; col: number }> = [{ row: startRow, col: startCol }];
  let r = startRow;
  let c = startCol;

  // Step 1 right from source
  c += 1;
  pts.push({ row: r, col: c });

  while (c < endCol - 1) {
    const canShift = c < endCol - 1;
    if (canShift && rng() < 0.72) {
      const targetRow = pickInt(rng, minRow, maxRow);
      while (r !== targetRow) {
        r += targetRow > r ? 1 : -1;
        pts.push({ row: r, col: c });
      }
    }
    c += 1;
    pts.push({ row: r, col: c });
  }

  // Align to endRow at col = endCol - 1, then step into endCol
  while (r !== endRow) {
    r += endRow > r ? 1 : -1;
    pts.push({ row: r, col: c });
  }
  pts.push({ row: endRow, col: endCol });
  return pts;
}

function assembleDailyConfig(
  dateKey: string,
  challengeNumber: number,
  archetype: DailyPuzzleConfig['archetype'],
  tierLabel: string,
  name: string,
  difficulty: DailyPuzzleConfig['difficulty'],
  subtitle: string,
  introducedMechanics: TileType[],
  nodes: CellSpec[],
  obstacles: Array<{ row: number; col: number }>,
  decoys: Array<{ row: number; col: number; type: 'straight' | 'corner'; rotation: Rotation }>,
  parTime: number,
  timeLimit: number,
  extraMoveAllowance: number
): DailyPuzzleConfig {
  const initialGrid: TileBlueprint[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => ({
      type: 'empty' as TileType,
      rotation: 0 as Rotation,
    }))
  );

  for (const d of decoys) {
    initialGrid[d.row][d.col] = { type: d.type, rotation: d.rotation };
  }
  for (const ob of obstacles) {
    initialGrid[ob.row][ob.col] = { type: 'obstacle', rotation: 0 };
  }

  const solutionPath: SolutionStep[] = [];
  let exactParMoves = 0;

  for (const node of nodes) {
    const initRot = normalizeRotation(node.initialRotation ?? node.solvedRotation);
    const solvedRot = normalizeRotation(node.solvedRotation);
    const initOn = node.type === 'switch' ? Boolean(node.initialOn ?? false) : undefined;
    const solvedOn = node.type === 'switch' ? Boolean(node.solvedOn ?? true) : undefined;
    const props = node.properties ? { ...node.properties } : undefined;

    initialGrid[node.row][node.col] = {
      type: node.type,
      rotation: initRot,
      isOn: initOn,
      properties: props,
    };

    const step: SolutionStep = {
      row: node.row,
      col: node.col,
      rotation: solvedRot,
      isOn: solvedOn,
    };
    solutionPath.push(step);

    exactParMoves += minClicksToMatch(
      { type: node.type, rotation: initRot, isOn: initOn, properties: props },
      step
    );
  }

  const maxMoves = exactParMoves + extraMoveAllowance;

  return {
    id: 1000 + challengeNumber,
    dateKey,
    challengeNumber,
    archetype,
    tierLabel,
    name,
    sectorId: 8,
    difficulty,
    subtitle,
    introducedMechanics,
    requiredStars: 0,
    parMoves: exactParMoves,
    maxMoves,
    parTime,
    timeLimit,
    starTargets: {
      threeStarMoves: Math.min(maxMoves, exactParMoves + 3),
      threeStarTime: Math.min(timeLimit, parTime + 22),
      twoStarMoves: Math.min(maxMoves, exactParMoves + 8),
      twoStarTime: Math.round(timeLimit * 0.8),
    },
    initialGrid,
    solutionPath,
  };
}

/**
 * Verifies a candidate daily puzzle directly against the real Phase 03B signal engine.
 * Rejects any puzzle that starts solved, fails to solve, has invalid teleporters,
 * or triggers an oscillation fault.
 */
export function validateDailyPuzzle(puzzle: DailyPuzzleConfig): boolean {
  const initialBoard = createBoardFromLevel(puzzle);
  if (initialBoard.length !== GRID_SIZE) return false;
  for (const row of initialBoard) {
    if (row.length !== GRID_SIZE) return false;
  }

  // Validate teleporter pairs (exact count === 2 per pairId)
  const portalCounts = new Map<string, number>();
  let sourceCount = 0;
  let destCount = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = initialBoard[r][c];
      if (cell.type === 'source') sourceCount++;
      if (cell.type === 'destination') destCount++;
      if (cell.type === 'teleporter') {
        const id = cell.properties?.pairId ?? 'A';
        portalCounts.set(id, (portalCounts.get(id) ?? 0) + 1);
      }
    }
  }
  if (sourceCount !== 1 || destCount < 1) return false;
  for (const count of portalCounts.values()) {
    if (count !== 2) return false;
  }

  // Initial board must be stable and NOT already solved
  const initEval = evaluateCircuit(initialBoard);
  if (initEval.circuitStatus !== 'stable' || initEval.faultyTiles.size > 0 || initEval.isWon) {
    return false;
  }

  if (puzzle.parMoves <= 0) return false;

  // Apply exact solutionPath and verify clean stable win
  const solvedBoard = createBoardFromLevel(puzzle);
  for (const step of puzzle.solutionPath) {
    const tile = solvedBoard[step.row]?.[step.col];
    if (!tile) return false;
    if (tile.type === 'switch') {
      tile.isOn = Boolean(step.isOn);
    } else {
      tile.rotation = normalizeRotation(step.rotation);
      tile.visualRotation = tile.rotation;
    }
  }

  const solvedEval = evaluateCircuit(solvedBoard);
  return (
    solvedEval.circuitStatus === 'stable' &&
    solvedEval.faultyTiles.size === 0 &&
    solvedEval.isWon
  );
}

// ==================== 5 DETERMINISTIC ARCHETYPE GENERATORS ====================

function generateConduitRelay(
  dateKey: string,
  challengeNumber: number,
  rng: () => number
): DailyPuzzleConfig {
  const startRow = pickInt(rng, 1, 5);
  const endRow = pickInt(rng, 1, 5);
  const pts = buildSerpentinePath(rng, startRow, 0, endRow, 6, 0, 6);

  const used = new Set(pts.map((p) => tileKey(p.row, p.col)));
  const nodes: CellSpec[] = [];
  let switchesPlaced = 0;

  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    if (i === 0) {
      const next = pts[1];
      nodes.push({
        row: curr.row,
        col: curr.col,
        type: 'source',
        solvedRotation: dirToSingleRotation(dirBetween(curr.row, curr.col, next.row, next.col)),
      });
    } else if (i === pts.length - 1) {
      const prev = pts[i - 1];
      nodes.push({
        row: curr.row,
        col: curr.col,
        type: 'destination',
        solvedRotation: dirToSingleRotation(dirBetween(curr.row, curr.col, prev.row, prev.col)),
      });
    } else {
      const prev = pts[i - 1];
      const next = pts[i + 1];
      const d1 = dirBetween(curr.row, curr.col, prev.row, prev.col);
      const d2 = dirBetween(curr.row, curr.col, next.row, next.col);
      const wire = pairToWire(d1, d2);
      if (wire.type === 'straight' && switchesPlaced < 2 && i > 1 && i < pts.length - 2 && rng() < 0.45) {
        switchesPlaced++;
        nodes.push({
          row: curr.row,
          col: curr.col,
          type: 'switch',
          solvedRotation: wire.rotation,
          initialRotation: wire.rotation,
          initialOn: false,
          solvedOn: true,
        });
      } else {
        nodes.push({
          row: curr.row,
          col: curr.col,
          type: wire.type,
          solvedRotation: wire.rotation,
          initialRotation: scrambleRotation(wire.type, wire.rotation, rng),
        });
      }
    }
  }

  const obstacles: Array<{ row: number; col: number }> = [];
  const decoys: Array<{ row: number; col: number; type: 'straight' | 'corner'; rotation: Rotation }> = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 1; c <= 5; c++) {
      if (used.has(tileKey(r, c))) continue;
      const roll = rng();
      if (roll < 0.24 && obstacles.length < 9) {
        obstacles.push({ row: r, col: c });
      } else if (roll < 0.5 && decoys.length < 10) {
        decoys.push({
          row: r,
          col: c,
          type: rng() < 0.5 ? 'straight' : 'corner',
          rotation: normalizeRotation(pickInt(rng, 0, 3) * 90),
        });
      }
    }
  }

  return assembleDailyConfig(
    dateKey,
    challengeNumber,
    'conduit_relay',
    'TIER I // CONDUIT RELAY',
    `DAILY RELAY #${challengeNumber}`,
    'MEDIUM',
    'Route current across the daily relay grid and engage every required circuit breaker.',
    ['switch'],
    nodes,
    obstacles,
    decoys,
    46,
    125,
    16
  );
}

function generateSynapticInversion(
  dateKey: string,
  challengeNumber: number,
  rng: () => number
): DailyPuzzleConfig {
  const startRow = pickInt(rng, 1, 5);
  const midRow = pickInt(rng, 1, 5);
  const endRow = pickInt(rng, 1, 5);

  // Guaranteed horizontal straight segment across cols 1-2-3-4-5 on midRow for Switch(OFF) + Inverter + Diode!
  const pts: Array<{ row: number; col: number }> = [{ row: startRow, col: 0 }];
  let r = startRow;
  pts.push({ row: r, col: 1 });
  while (r !== midRow) {
    r += midRow > r ? 1 : -1;
    pts.push({ row: r, col: 1 });
  }
  pts.push({ row: midRow, col: 2 }); // Switch OFF (emits LOW)
  pts.push({ row: midRow, col: 3 }); // Inverter (LOW -> HIGH)
  pts.push({ row: midRow, col: 4 }); // Diode (forward HIGH)
  pts.push({ row: midRow, col: 5 });
  while (r !== endRow) {
    r += endRow > r ? 1 : -1;
    pts.push({ row: r, col: 5 });
  }
  pts.push({ row: endRow, col: 6 });

  const used = new Set(pts.map((p) => tileKey(p.row, p.col)));
  const nodes: CellSpec[] = [];

  for (let i = 0; i < pts.length; i++) {
    const curr = pts[i];
    if (i === 0) {
      nodes.push({ row: curr.row, col: curr.col, type: 'source', solvedRotation: 90 });
    } else if (i === pts.length - 1) {
      nodes.push({ row: curr.row, col: curr.col, type: 'destination', solvedRotation: 270 });
    } else if (curr.row === midRow && curr.col === 2) {
      nodes.push({
        row: curr.row,
        col: curr.col,
        type: 'switch',
        solvedRotation: 90,
        initialRotation: 90,
        initialOn: true,
        solvedOn: false,
      });
    } else if (curr.row === midRow && curr.col === 3) {
      nodes.push({
        row: curr.row,
        col: curr.col,
        type: 'inverter',
        solvedRotation: 90,
        initialRotation: scrambleRotation('inverter', 90, rng),
      });
    } else if (curr.row === midRow && curr.col === 4) {
      nodes.push({
        row: curr.row,
        col: curr.col,
        type: 'diode',
        solvedRotation: 90,
        initialRotation: 270,
      });
    } else {
      const prev = pts[i - 1];
      const next = pts[i + 1];
      const wire = pairToWire(
        dirBetween(curr.row, curr.col, prev.row, prev.col),
        dirBetween(curr.row, curr.col, next.row, next.col)
      );
      nodes.push({
        row: curr.row,
        col: curr.col,
        type: wire.type,
        solvedRotation: wire.rotation,
        initialRotation: scrambleRotation(wire.type, wire.rotation, rng),
      });
    }
  }

  // Seal col 3 except at midRow so Inverter cannot be bypassed
  const obstacles: Array<{ row: number; col: number }> = [];
  for (let row = 0; row < GRID_SIZE; row++) {
    if (row !== midRow) {
      obstacles.push({ row, col: 3 });
      used.add(tileKey(row, 3));
    }
  }

  const decoys: Array<{ row: number; col: number; type: 'straight' | 'corner'; rotation: Rotation }> = [];
  for (let row = 0; row < GRID_SIZE; row++) {
    for (const col of [1, 2, 4, 5]) {
      if (!used.has(tileKey(row, col)) && rng() < 0.42 && decoys.length < 10) {
        decoys.push({
          row,
          col,
          type: rng() < 0.5 ? 'straight' : 'corner',
          rotation: normalizeRotation(pickInt(rng, 0, 3) * 90),
        });
      }
    }
  }

  return assembleDailyConfig(
    dateKey,
    challengeNumber,
    'synaptic_inversion',
    'TIER II // SYNAPTIC LOGIC',
    `DAILY INVERTER #${challengeNumber}`,
    'HARD',
    'Flip the inline Switch OFF to drive LOW into the Inverter, then pass HIGH through the Diode.',
    ['inverter', 'diode'],
    nodes,
    obstacles,
    decoys,
    50,
    130,
    16
  );
}

function generateDualBifurcation(
  dateKey: string,
  challengeNumber: number,
  rng: () => number
): DailyPuzzleConfig {
  const splitRow = pickInt(rng, 2, 4);
  const topRow = pickInt(rng, 0, splitRow - 2);
  const botRow = pickInt(rng, splitRow + 2, 6);
  const topDiodeCol = pickInt(rng, 3, 4);
  const botSwitchCol = pickInt(rng, 3, 4);

  const nodes: CellSpec[] = [
    { row: splitRow, col: 0, type: 'source', solvedRotation: 90 },
    { row: splitRow, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
    { row: splitRow, col: 2, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
  ];

  // Upper branch
  for (let r = splitRow - 1; r > topRow; r--) {
    nodes.push({ row: r, col: 2, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }
  nodes.push({ row: topRow, col: 2, type: 'corner', solvedRotation: 90, initialRotation: scrambleRotation('corner', 90, rng) });
  for (let c = 3; c <= 5; c++) {
    if (c === topDiodeCol) {
      nodes.push({ row: topRow, col: c, type: 'diode', solvedRotation: 90, initialRotation: 270 });
    } else {
      nodes.push({ row: topRow, col: c, type: 'straight', solvedRotation: 90, initialRotation: 0 });
    }
  }
  nodes.push({ row: topRow, col: 6, type: 'destination', solvedRotation: 270 });

  // Lower branch
  for (let r = splitRow + 1; r < botRow; r++) {
    nodes.push({ row: r, col: 2, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }
  nodes.push({ row: botRow, col: 2, type: 'corner', solvedRotation: 0, initialRotation: scrambleRotation('corner', 0, rng) });
  for (let c = 3; c <= 5; c++) {
    if (c === botSwitchCol) {
      nodes.push({
        row: botRow,
        col: c,
        type: 'switch',
        solvedRotation: 90,
        initialRotation: 90,
        initialOn: false,
        solvedOn: true,
      });
    } else {
      nodes.push({ row: botRow, col: c, type: 'straight', solvedRotation: 90, initialRotation: 0 });
    }
  }
  nodes.push({ row: botRow, col: 6, type: 'destination', solvedRotation: 270 });

  const used = new Set(nodes.map((n) => tileKey(n.row, n.col)));
  const obstacles: Array<{ row: number; col: number }> = [
    { row: splitRow, col: 3 },
    { row: splitRow, col: 4 },
    { row: splitRow, col: 5 },
  ];
  for (const ob of obstacles) used.add(tileKey(ob.row, ob.col));

  const decoys: Array<{ row: number; col: number; type: 'straight' | 'corner'; rotation: Rotation }> = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 1; c <= 5; c++) {
      if (!used.has(tileKey(r, c)) && rng() < 0.35 && decoys.length < 10) {
        decoys.push({
          row: r,
          col: c,
          type: rng() < 0.5 ? 'straight' : 'corner',
          rotation: normalizeRotation(pickInt(rng, 0, 3) * 90),
        });
      }
    }
  }

  return assembleDailyConfig(
    dateKey,
    challengeNumber,
    'dual_bifurcation',
    'TIER III // BIFURCATION',
    `DAILY SPLIT #${challengeNumber}`,
    'HARD',
    'Split current across both parallel branches to power both Destination cores simultaneously.',
    ['splitter', 'diode'],
    nodes,
    obstacles,
    decoys,
    52,
    135,
    16
  );
}

function generateQuantumPortal(
  dateKey: string,
  challengeNumber: number,
  rng: () => number
): DailyPuzzleConfig {
  const srcRow = pickInt(rng, 0, 2);
  const entryRow = pickInt(rng, 4, 6);
  const exitRow = pickInt(rng, 0, 2);
  const destRow = pickInt(rng, 4, 6);
  const capThreshold = pickInt(rng, 2, 3);

  const nodes: CellSpec[] = [];
  // West: (srcRow, 0) -> (srcRow, 1) -> down col 1 to entryRow -> (entryRow, 2) Portal A (W)
  nodes.push({ row: srcRow, col: 0, type: 'source', solvedRotation: 90 });
  nodes.push({ row: srcRow, col: 1, type: 'corner', solvedRotation: 180, initialRotation: scrambleRotation('corner', 180, rng) });
  for (let r = srcRow + 1; r < entryRow; r++) {
    if (r === srcRow + 1) {
      nodes.push({
        row: r,
        col: 1,
        type: 'capacitor',
        solvedRotation: 180,
        initialRotation: 0,
        properties: { chargeThreshold: capThreshold },
      });
    } else {
      nodes.push({ row: r, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 });
    }
  }
  nodes.push({ row: entryRow, col: 1, type: 'corner', solvedRotation: 0, initialRotation: scrambleRotation('corner', 0, rng) });
  nodes.push({
    row: entryRow,
    col: 2,
    type: 'teleporter',
    solvedRotation: 270,
    initialRotation: 90,
    properties: { pairId: 'A' },
  });

  // East: (exitRow, 4) Portal A (E) -> (exitRow, 5) -> down col 5 (with Diode) to destRow -> (destRow, 6)
  nodes.push({
    row: exitRow,
    col: 4,
    type: 'teleporter',
    solvedRotation: 90,
    initialRotation: 270,
    properties: { pairId: 'A' },
  });
  nodes.push({ row: exitRow, col: 5, type: 'corner', solvedRotation: 180, initialRotation: scrambleRotation('corner', 180, rng) });
  for (let r = exitRow + 1; r < destRow; r++) {
    if (r === exitRow + 1) {
      nodes.push({ row: r, col: 5, type: 'diode', solvedRotation: 180, initialRotation: 0 });
    } else {
      nodes.push({ row: r, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 });
    }
  }
  nodes.push({ row: destRow, col: 5, type: 'corner', solvedRotation: 0, initialRotation: scrambleRotation('corner', 0, rng) });
  nodes.push({ row: destRow, col: 6, type: 'destination', solvedRotation: 270 });

  const used = new Set(nodes.map((n) => tileKey(n.row, n.col)));
  const obstacles: Array<{ row: number; col: number }> = [];
  // Sealed column 3 wall forcing quantum jump via Portal A
  for (let r = 0; r < GRID_SIZE; r++) {
    obstacles.push({ row: r, col: 3 });
    used.add(tileKey(r, 3));
  }

  const decoys: Array<{ row: number; col: number; type: 'straight' | 'corner'; rotation: Rotation }> = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (const c of [1, 2, 4, 5]) {
      if (!used.has(tileKey(r, c)) && rng() < 0.36 && decoys.length < 10) {
        decoys.push({
          row: r,
          col: c,
          type: rng() < 0.5 ? 'straight' : 'corner',
          rotation: normalizeRotation(pickInt(rng, 0, 3) * 90),
        });
      }
    }
  }

  return assembleDailyConfig(
    dateKey,
    challengeNumber,
    'quantum_portal',
    'TIER IV // QUANTUM BRIDGE',
    `DAILY PORTAL #${challengeNumber}`,
    'HARD',
    'Charge the Capacitor, jump the sealed firewall through Portal A, and pass through the Diode.',
    ['teleporter', 'capacitor', 'diode'],
    nodes,
    obstacles,
    decoys,
    56,
    140,
    17
  );
}

function generateLogicConvergence(
  dateKey: string,
  challengeNumber: number,
  rng: () => number
): DailyPuzzleConfig {
  const useXor = rng() < 0.5;
  const gateType: 'and_gate' | 'xor_gate' = useXor ? 'xor_gate' : 'and_gate';
  const topRow = pickInt(rng, 0, 1);
  const botRow = pickInt(rng, 5, 6);
  const capThreshold = pickInt(rng, 2, 3);

  const nodes: CellSpec[] = [
    { row: 3, col: 0, type: 'source', solvedRotation: 90 },
    { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
  ];

  // Upper lane: Capacitor -> Diode -> Gate N (always HIGH)
  for (let r = 2; r > topRow; r--) {
    nodes.push({ row: r, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }
  nodes.push({ row: topRow, col: 1, type: 'corner', solvedRotation: 90, initialRotation: scrambleRotation('corner', 90, rng) });
  nodes.push({
    row: topRow,
    col: 2,
    type: 'capacitor',
    solvedRotation: 90,
    initialRotation: 270,
    properties: { chargeThreshold: capThreshold },
  });
  nodes.push({ row: topRow, col: 3, type: 'diode', solvedRotation: 90, initialRotation: 270 });
  nodes.push({ row: topRow, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 });
  nodes.push({ row: topRow, col: 5, type: 'corner', solvedRotation: 180, initialRotation: scrambleRotation('corner', 180, rng) });
  for (let r = topRow + 1; r <= 2; r++) {
    nodes.push({ row: r, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }

  // Lower lane: for AND -> Switch(ON) = HIGH; for XOR -> Switch(OFF) = driven LOW
  for (let r = 4; r < botRow; r++) {
    nodes.push({ row: r, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }
  nodes.push({ row: botRow, col: 1, type: 'corner', solvedRotation: 0, initialRotation: scrambleRotation('corner', 0, rng) });
  nodes.push({ row: botRow, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 });
  nodes.push({
    row: botRow,
    col: 3,
    type: 'switch',
    solvedRotation: 90,
    initialRotation: 90,
    initialOn: useXor ? true : false,
    solvedOn: useXor ? false : true,
  });
  nodes.push({ row: botRow, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 });
  nodes.push({ row: botRow, col: 5, type: 'corner', solvedRotation: 270, initialRotation: scrambleRotation('corner', 270, rng) });
  for (let r = botRow - 1; r >= 4; r--) {
    nodes.push({ row: r, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }

  // Convergence Gate -> Destination
  nodes.push({
    row: 3,
    col: 5,
    type: gateType,
    solvedRotation: 90,
    initialRotation: scrambleRotation(gateType, 90, rng),
  });
  nodes.push({ row: 3, col: 6, type: 'destination', solvedRotation: 270 });

  const obstacles: Array<{ row: number; col: number }> = [
    { row: 3, col: 2 },
    { row: 3, col: 3 },
    { row: 3, col: 4 },
    { row: 2, col: 3 },
    { row: 4, col: 3 },
    { row: 2, col: 6 },
    { row: 4, col: 6 },
  ];

  const used = new Set([
    ...nodes.map((n) => tileKey(n.row, n.col)),
    ...obstacles.map((o) => tileKey(o.row, o.col)),
  ]);

  const decoys: Array<{ row: number; col: number; type: 'straight' | 'corner'; rotation: Rotation }> = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 1; c <= 5; c++) {
      if (!used.has(tileKey(r, c)) && rng() < 0.35 && decoys.length < 8) {
        decoys.push({
          row: r,
          col: c,
          type: rng() < 0.5 ? 'straight' : 'corner',
          rotation: normalizeRotation(pickInt(rng, 0, 3) * 90),
        });
      }
    }
  }

  return assembleDailyConfig(
    dateKey,
    challengeNumber,
    'logic_convergence',
    `TIER V // ${useXor ? 'XOR' : 'AND'} CONVERGENCE`,
    `DAILY ${useXor ? 'XOR' : 'AND'} #${challengeNumber}`,
    'EXPERT',
    useXor
      ? 'Feed charged HIGH into the upper XOR pin and driven LOW into the lower pin.'
      : 'Charge the upper Capacitor and close the lower Switch to deliver dual HIGH into AND.',
    ['splitter', 'capacitor', 'diode', gateType],
    nodes,
    obstacles,
    decoys,
    62,
    150,
    18
  );
}

const ARCHETYPE_GENERATORS = [
  generateConduitRelay,
  generateSynapticInversion,
  generateDualBifurcation,
  generateQuantumPortal,
  generateLogicConvergence,
];

/**
 * Generates a verified, deterministic Daily Circuit Challenge puzzle for a UTC date key (`YYYY-MM-DD`).
 * Every player receives the exact same puzzle for the same date, validated through `evaluateCircuit`.
 */
export function generateDailyPuzzle(dateKey: string = getUtcDateKey()): DailyPuzzleConfig {
  const safeKey = isValidUtcDateKey(dateKey) ? dateKey : getUtcDateKey();
  const challengeNumber = getDailyChallengeNumber(safeKey);
  const primaryIdx = (challengeNumber - 1) % ARCHETYPE_GENERATORS.length;

  for (let attempt = 0; attempt < 24; attempt++) {
    const gen = ARCHETYPE_GENERATORS[(primaryIdx + Math.floor(attempt / 6)) % ARCHETYPE_GENERATORS.length];
    const rng = createRng(`GRIDBREAK-DAILY::${safeKey}::v1::${attempt}`);
    const candidate = gen(safeKey, challengeNumber, rng);
    if (validateDailyPuzzle(candidate)) {
      return candidate;
    }
  }

  // Deterministic guaranteed-valid fallback (should never be hit in practice)
  const fallbackRng = createRng(`GRIDBREAK-DAILY-FALLBACK::${safeKey}`);
  return generateLogicConvergence(safeKey, challengeNumber, fallbackRng);
}

// ==================== DAILY STATISTICS & STREAK ENGINE ====================

export function createEmptyDailyProgress(): DailyProgressData {
  return { records: {} };
}

/**
 * Computes comprehensive Daily Challenge statistics from saved daily records.
 * Streaks follow strict consecutive UTC calendar days; current streak stays active
 * if completed today OR yesterday (giving players until UTC midnight to extend it).
 */
export function computeDailyStats(
  daily: DailyProgressData | undefined,
  todayUtcKey: string = getUtcDateKey()
): DailyStats {
  const records = Object.values(daily?.records ?? {});
  const attemptedCount = records.length;
  const completedRecords = records.filter((r) => r.completed);
  const completedCount = completedRecords.length;

  if (completedCount === 0) {
    return {
      completedCount: 0,
      attemptedCount,
      currentStreak: 0,
      longestStreak: 0,
      bestMoves: null,
      bestTime: null,
      averageStars: 0,
      averageScore: 0,
      averageMoves: 0,
    };
  }

  const completedDateKeys = Array.from(
    new Set(completedRecords.map((r) => r.dateKey).filter(isValidUtcDateKey))
  ).sort();

  // Compute longest streak across all completed dates
  let longestStreak = 1;
  let running = 1;
  for (let i = 1; i < completedDateKeys.length; i++) {
    if (daysBetweenUtcKeys(completedDateKeys[i - 1], completedDateKeys[i]) === 1) {
      running++;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 1;
    }
  }

  // Compute active current streak anchored at todayUtcKey (or yesterdayUtcKey)
  const completedSet = new Set(completedDateKeys);
  const yesterdayKey = addUtcDays(todayUtcKey, -1);
  let cursor: string | null = completedSet.has(todayUtcKey)
    ? todayUtcKey
    : completedSet.has(yesterdayKey)
      ? yesterdayKey
      : null;

  let currentStreak = 0;
  while (cursor && completedSet.has(cursor)) {
    currentStreak++;
    cursor = addUtcDays(cursor, -1);
  }

  let bestMoves = Infinity;
  let bestTime = Infinity;
  let totalStars = 0;
  let totalScore = 0;
  let totalMoves = 0;

  for (const rec of completedRecords) {
    if (rec.moves < bestMoves) bestMoves = rec.moves;
    if (rec.elapsedSeconds < bestTime) bestTime = rec.elapsedSeconds;
    totalStars += rec.stars;
    totalScore += rec.score;
    totalMoves += rec.moves;
  }

  return {
    completedCount,
    attemptedCount,
    currentStreak,
    longestStreak,
    bestMoves: Number.isFinite(bestMoves) ? bestMoves : null,
    bestTime: Number.isFinite(bestTime) ? bestTime : null,
    averageStars: Number((totalStars / completedCount).toFixed(2)),
    averageScore: Math.round(totalScore / completedCount),
    averageMoves: Number((totalMoves / completedCount).toFixed(1)),
  };
}

/**
 * Records the single official Daily Challenge attempt for a given `dateKey`.
 * - If an official record ALREADY exists for `dateKey`, it is NEVER overwritten (practice attempts
 *   cannot alter or overwrite the official daily record).
 */
export function recordOfficialDailyAttempt(
  daily: DailyProgressData | undefined,
  record: DailyRecord
): { daily: DailyProgressData; recorded: boolean } {
  const existing = daily?.records ?? {};
  if (existing[record.dateKey]) {
    return {
      daily: { records: { ...existing } },
      recorded: false,
    };
  }

  return {
    daily: {
      records: {
        ...existing,
        [record.dateKey]: {
          ...record,
          stars: Math.min(3, Math.max(0, Math.floor(record.stars))),
          score: Math.max(0, Math.floor(record.score)),
          moves: Math.max(0, Math.floor(record.moves)),
          elapsedSeconds: Math.max(0, Math.floor(record.elapsedSeconds)),
          hintsUsed: Math.max(0, Math.floor(record.hintsUsed)),
        },
      },
    },
    recorded: true,
  };
}
