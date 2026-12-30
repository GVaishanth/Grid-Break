import {
  createBoardFromLevel,
  evaluateCircuit,
  GRID_SIZE,
  minClicksToMatch,
  normalizeRotation,
  tileKey,
} from './circuit';
import type {
  ArcadeSaveData,
  Direction,
  EndlessDifficultyTier,
  EndlessPersonalBest,
  EndlessPuzzleConfig,
  LevelConfig,
  Rotation,
  SolutionStep,
  TileBlueprint,
  TileProperties,
  TileType,
  TimeAttackMedal,
  TimeAttackRecord,
  TimeAttackSetDefinition,
} from './types';

export const ARCADE_STORAGE_KEY = 'gridbreak_arcade_v1';

// ==================== DETERMINISTIC SEEDED PRNG ====================

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createRng(seed: string): () => number {
  let state = hashString(seed) || 1;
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

export function generateRunSeed(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `ENDLESS-${suffix}`;
}

export function hashGridLayout(grid: TileBlueprint[][]): string {
  return JSON.stringify(
    grid.map((row) =>
      row.map((c) => `${c.type}:${c.rotation}:${c.isOn ? 1 : 0}:${c.properties?.pairId ?? ''}:${c.properties?.chargeThreshold ?? ''}`)
    )
  );
}

// ==================== SHARED PUZZLE CONSTRUCTION ====================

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

function dirToRot(dir: Direction): Rotation {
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

function scrambleRot(type: TileType, solved: Rotation, rng: () => number): Rotation {
  if (type === 'straight') return normalizeRotation(solved + 90);
  return normalizeRotation(solved + pickInt(rng, 1, 2) * 90);
}

function buildSerpentinePath(
  rng: () => number,
  startRow: number,
  endRow: number,
  density: number
): Array<{ row: number; col: number }> {
  const pts: Array<{ row: number; col: number }> = [{ row: startRow, col: 0 }];
  let r = startRow;
  let c = 1;
  pts.push({ row: r, col: c });

  while (c < 5) {
    if (rng() < density) {
      const targetRow = pickInt(rng, 0, 6);
      while (r !== targetRow) {
        r += targetRow > r ? 1 : -1;
        pts.push({ row: r, col: c });
      }
    }
    c++;
    pts.push({ row: r, col: c });
  }

  while (r !== endRow) {
    r += endRow > r ? 1 : -1;
    pts.push({ row: r, col: c });
  }
  pts.push({ row: endRow, col: 6 });
  return pts;
}

function assembleArcadeLevel(params: {
  id: number;
  runSeed: string;
  stageNumber: number;
  tier: EndlessDifficultyTier;
  name: string;
  difficulty: LevelConfig['difficulty'];
  subtitle: string;
  introducedMechanics: TileType[];
  nodes: CellSpec[];
  obstacles: Array<{ row: number; col: number }>;
  decoys: Array<{ row: number; col: number; type: 'straight' | 'corner'; rotation: Rotation }>;
  parTime: number;
  timeLimit: number;
  extraMoveAllowance: number;
}): EndlessPuzzleConfig {
  const initialGrid: TileBlueprint[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => ({
      type: 'empty' as TileType,
      rotation: 0 as Rotation,
    }))
  );

  for (const d of params.decoys) {
    initialGrid[d.row][d.col] = { type: d.type, rotation: d.rotation };
  }
  for (const ob of params.obstacles) {
    initialGrid[ob.row][ob.col] = { type: 'obstacle', rotation: 0 };
  }

  const solutionPath: SolutionStep[] = [];
  let exactParMoves = 0;

  for (const node of params.nodes) {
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

  const maxMoves = exactParMoves + params.extraMoveAllowance;

  return {
    id: params.id,
    runSeed: params.runSeed,
    stageNumber: params.stageNumber,
    tier: params.tier,
    name: params.name,
    sectorId: 8,
    difficulty: params.difficulty,
    subtitle: params.subtitle,
    introducedMechanics: params.introducedMechanics,
    requiredStars: 0,
    parMoves: exactParMoves,
    maxMoves,
    parTime: params.parTime,
    timeLimit: params.timeLimit,
    starTargets: {
      threeStarMoves: Math.min(maxMoves, exactParMoves + 3),
      threeStarTime: Math.min(params.timeLimit, params.parTime + 20),
      twoStarMoves: Math.min(maxMoves, exactParMoves + 7),
      twoStarTime: Math.round(params.timeLimit * 0.8),
    },
    initialGrid,
    solutionPath,
  };
}

export function validateArcadePuzzle(puzzle: LevelConfig, minParMoves = 5): boolean {
  const initial = createBoardFromLevel(puzzle);
  if (initial.length !== GRID_SIZE) return false;
  for (const row of initial) {
    if (row.length !== GRID_SIZE) return false;
  }

  let sources = 0;
  let dests = 0;
  const portals = new Map<string, number>();
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = initial[r][c];
      if (cell.type === 'source') sources++;
      if (cell.type === 'destination') dests++;
      if (cell.type === 'teleporter') {
        const id = cell.properties?.pairId ?? 'A';
        portals.set(id, (portals.get(id) ?? 0) + 1);
      }
    }
  }
  if (sources < 1 || dests < 1) return false;
  for (const count of portals.values()) {
    if (count !== 2) return false;
  }

  if (puzzle.parMoves < minParMoves) return false;

  const initEval = evaluateCircuit(initial);
  if (initEval.circuitStatus !== 'stable' || initEval.faultyTiles.size > 0 || initEval.isWon) {
    return false;
  }

  const solved = createBoardFromLevel(puzzle);
  for (const step of puzzle.solutionPath) {
    const tile = solved[step.row]?.[step.col];
    if (!tile) return false;
    if (tile.type === 'switch') tile.isOn = Boolean(step.isOn);
    else {
      tile.rotation = normalizeRotation(step.rotation);
      tile.visualRotation = tile.rotation;
    }
  }
  const solEval = evaluateCircuit(solved);
  return solEval.circuitStatus === 'stable' && solEval.faultyTiles.size === 0 && solEval.isWon;
}

// ==================== PROGRESSIVE TIER GENERATORS ====================

export function getEndlessTierForStage(stageNumber: number): EndlessDifficultyTier {
  if (stageNumber <= 2) return 'INITIATION';
  if (stageNumber <= 5) return 'SYNAPTIC';
  if (stageNumber <= 8) return 'BIFURCATION';
  if (stageNumber <= 11) return 'QUANTUM';
  return 'SINGULARITY';
}

function buildTierCandidate(
  tier: EndlessDifficultyTier,
  runSeed: string,
  stageNumber: number,
  rng: () => number
): EndlessPuzzleConfig {
  const depthPenalty = Math.max(0, stageNumber - 10);
  const moveBuffer = Math.max(7, 15 - Math.floor(stageNumber / 2));
  const timeLimit = Math.max(75, 115 - depthPenalty * 3);

  if (tier === 'INITIATION') {
    const startRow = pickInt(rng, 1, 5);
    const endRow = pickInt(rng, 1, 5);
    const pts = buildSerpentinePath(rng, startRow, endRow, 0.7);
    const used = new Set(pts.map((p) => tileKey(p.row, p.col)));
    const nodes: CellSpec[] = [];
    let sw = 0;

    for (let i = 0; i < pts.length; i++) {
      const curr = pts[i];
      if (i === 0) {
        nodes.push({
          row: curr.row,
          col: curr.col,
          type: 'source',
          solvedRotation: dirToRot(dirBetween(curr.row, curr.col, pts[1].row, pts[1].col)),
        });
      } else if (i === pts.length - 1) {
        nodes.push({
          row: curr.row,
          col: curr.col,
          type: 'destination',
          solvedRotation: dirToRot(dirBetween(curr.row, curr.col, pts[i - 1].row, pts[i - 1].col)),
        });
      } else {
        const wire = pairToWire(
          dirBetween(curr.row, curr.col, pts[i - 1].row, pts[i - 1].col),
          dirBetween(curr.row, curr.col, pts[i + 1].row, pts[i + 1].col)
        );
        if (wire.type === 'straight' && sw < 2 && i > 1 && i < pts.length - 2 && rng() < 0.45) {
          sw++;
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
            initialRotation: scrambleRot(wire.type, wire.rotation, rng),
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
        if (roll < 0.2 && obstacles.length < 7) obstacles.push({ row: r, col: c });
        else if (roll < 0.44 && decoys.length < 9) {
          decoys.push({
            row: r,
            col: c,
            type: rng() < 0.5 ? 'straight' : 'corner',
            rotation: normalizeRotation(pickInt(rng, 0, 3) * 90),
          });
        }
      }
    }

    return assembleArcadeLevel({
      id: 3000 + stageNumber,
      runSeed,
      stageNumber,
      tier,
      name: `ENDLESS STAGE ${stageNumber}`,
      difficulty: 'EASY',
      subtitle: 'Route power cleanly through switches and firewalls to advance.',
      introducedMechanics: ['switch'],
      nodes,
      obstacles,
      decoys,
      parTime: 36,
      timeLimit,
      extraMoveAllowance: moveBuffer,
    });
  }

  if (tier === 'SYNAPTIC') {
    const startRow = pickInt(rng, 0, 6);
    const midRow = pickInt(rng, 1, 5);
    const endRow = pickInt(rng, 0, 6);

    const pts: Array<{ row: number; col: number }> = [{ row: startRow, col: 0 }];
    let r = startRow;
    pts.push({ row: r, col: 1 });
    while (r !== midRow) {
      r += midRow > r ? 1 : -1;
      pts.push({ row: r, col: 1 });
    }
    pts.push({ row: midRow, col: 2 }, { row: midRow, col: 3 }, { row: midRow, col: 4 }, { row: midRow, col: 5 });
    while (r !== endRow) {
      r += endRow > r ? 1 : -1;
      pts.push({ row: r, col: 5 });
    }
    pts.push({ row: endRow, col: 6 });

    const used = new Set(pts.map((p) => tileKey(p.row, p.col)));
    const nodes: CellSpec[] = [];
    for (let i = 0; i < pts.length; i++) {
      const curr = pts[i];
      if (i === 0) nodes.push({ row: curr.row, col: curr.col, type: 'source', solvedRotation: 90 });
      else if (i === pts.length - 1) nodes.push({ row: curr.row, col: curr.col, type: 'destination', solvedRotation: 270 });
      else if (curr.row === midRow && curr.col === 2) {
        nodes.push({ row: curr.row, col: curr.col, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: true, solvedOn: false });
      } else if (curr.row === midRow && curr.col === 3) {
        nodes.push({ row: curr.row, col: curr.col, type: 'inverter', solvedRotation: 90, initialRotation: scrambleRot('inverter', 90, rng) });
      } else if (curr.row === midRow && curr.col === 4) {
        nodes.push({ row: curr.row, col: curr.col, type: 'diode', solvedRotation: 90, initialRotation: 270 });
      } else {
        const wire = pairToWire(
          dirBetween(curr.row, curr.col, pts[i - 1].row, pts[i - 1].col),
          dirBetween(curr.row, curr.col, pts[i + 1].row, pts[i + 1].col)
        );
        nodes.push({
          row: curr.row,
          col: curr.col,
          type: wire.type,
          solvedRotation: wire.rotation,
          initialRotation: scrambleRot(wire.type, wire.rotation, rng),
        });
      }
    }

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

    return assembleArcadeLevel({
      id: 3000 + stageNumber,
      runSeed,
      stageNumber,
      tier,
      name: `SYNAPTIC STAGE ${stageNumber}`,
      difficulty: 'MEDIUM',
      subtitle: 'Toggle the Switch OFF to invert LOW into HIGH, then forward-align the Diode.',
      introducedMechanics: ['inverter', 'diode'],
      nodes,
      obstacles,
      decoys,
      parTime: 44,
      timeLimit,
      extraMoveAllowance: moveBuffer,
    });
  }

  if (tier === 'BIFURCATION') {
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

    for (let r = splitRow - 1; r > topRow; r--) {
      nodes.push({ row: r, col: 2, type: 'straight', solvedRotation: 0, initialRotation: 90 });
    }
    nodes.push({ row: topRow, col: 2, type: 'corner', solvedRotation: 90, initialRotation: scrambleRot('corner', 90, rng) });
    for (let c = 3; c <= 5; c++) {
      nodes.push(
        c === topDiodeCol
          ? { row: topRow, col: c, type: 'diode', solvedRotation: 90, initialRotation: 270 }
          : { row: topRow, col: c, type: 'straight', solvedRotation: 90, initialRotation: 0 }
      );
    }
    nodes.push({ row: topRow, col: 6, type: 'destination', solvedRotation: 270 });

    for (let r = splitRow + 1; r < botRow; r++) {
      nodes.push({ row: r, col: 2, type: 'straight', solvedRotation: 0, initialRotation: 90 });
    }
    nodes.push({ row: botRow, col: 2, type: 'corner', solvedRotation: 0, initialRotation: scrambleRot('corner', 0, rng) });
    for (let c = 3; c <= 5; c++) {
      nodes.push(
        c === botSwitchCol
          ? { row: botRow, col: c, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true }
          : { row: botRow, col: c, type: 'straight', solvedRotation: 90, initialRotation: 0 }
      );
    }
    nodes.push({ row: botRow, col: 6, type: 'destination', solvedRotation: 270 });

    const obstacles = [
      { row: splitRow, col: 3 },
      { row: splitRow, col: 4 },
      { row: splitRow, col: 5 },
    ];
    const used = new Set([
      ...nodes.map((n) => tileKey(n.row, n.col)),
      ...obstacles.map((o) => tileKey(o.row, o.col)),
    ]);
    const decoys: Array<{ row: number; col: number; type: 'straight' | 'corner'; rotation: Rotation }> = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 1; c <= 5; c++) {
        if (!used.has(tileKey(r, c)) && rng() < 0.4 && decoys.length < 10) {
          decoys.push({
            row: r,
            col: c,
            type: rng() < 0.5 ? 'straight' : 'corner',
            rotation: normalizeRotation(pickInt(rng, 0, 3) * 90),
          });
        }
      }
    }

    return assembleArcadeLevel({
      id: 3000 + stageNumber,
      runSeed,
      stageNumber,
      tier,
      name: `SPLIT STAGE ${stageNumber}`,
      difficulty: 'HARD',
      subtitle: 'Split current to power both Destination cores simultaneously.',
      introducedMechanics: ['splitter', 'diode'],
      nodes,
      obstacles,
      decoys,
      parTime: 48,
      timeLimit,
      extraMoveAllowance: moveBuffer,
    });
  }

  if (tier === 'QUANTUM') {
    const srcRow = pickInt(rng, 0, 2);
    const entryRow = pickInt(rng, 4, 6);
    const exitRow = pickInt(rng, 0, 2);
    const destRow = pickInt(rng, 4, 6);
    const capThresh = pickInt(rng, 2, 3);

    const nodes: CellSpec[] = [
      { row: srcRow, col: 0, type: 'source', solvedRotation: 90 },
      { row: srcRow, col: 1, type: 'corner', solvedRotation: 180, initialRotation: scrambleRot('corner', 180, rng) },
    ];
    for (let r = srcRow + 1; r < entryRow; r++) {
      nodes.push(
        r === srcRow + 1
          ? { row: r, col: 1, type: 'capacitor', solvedRotation: 180, initialRotation: 0, properties: { chargeThreshold: capThresh } }
          : { row: r, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 }
      );
    }
    nodes.push(
      { row: entryRow, col: 1, type: 'corner', solvedRotation: 0, initialRotation: scrambleRot('corner', 0, rng) },
      { row: entryRow, col: 2, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'A' } },
      { row: exitRow, col: 4, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'A' } },
      { row: exitRow, col: 5, type: 'corner', solvedRotation: 180, initialRotation: scrambleRot('corner', 180, rng) }
    );
    for (let r = exitRow + 1; r < destRow; r++) {
      nodes.push(
        r === exitRow + 1
          ? { row: r, col: 5, type: 'diode', solvedRotation: 180, initialRotation: 0 }
          : { row: r, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 }
      );
    }
    nodes.push(
      { row: destRow, col: 5, type: 'corner', solvedRotation: 0, initialRotation: scrambleRot('corner', 0, rng) },
      { row: destRow, col: 6, type: 'destination', solvedRotation: 270 }
    );

    const obstacles = Array.from({ length: GRID_SIZE }, (_, r) => ({ row: r, col: 3 }));
    const used = new Set([
      ...nodes.map((n) => tileKey(n.row, n.col)),
      ...obstacles.map((o) => tileKey(o.row, o.col)),
    ]);
    const decoys: Array<{ row: number; col: number; type: 'straight' | 'corner'; rotation: Rotation }> = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      for (const c of [1, 2, 4, 5]) {
        if (!used.has(tileKey(r, c)) && rng() < 0.42 && decoys.length < 11) {
          decoys.push({
            row: r,
            col: c,
            type: rng() < 0.5 ? 'straight' : 'corner',
            rotation: normalizeRotation(pickInt(rng, 0, 3) * 90),
          });
        }
      }
    }

    return assembleArcadeLevel({
      id: 3000 + stageNumber,
      runSeed,
      stageNumber,
      tier,
      name: `QUANTUM STAGE ${stageNumber}`,
      difficulty: 'HARD',
      subtitle: 'Charge the Capacitor, teleport across the sealed wall, and clear the Diode.',
      introducedMechanics: ['teleporter', 'capacitor', 'diode'],
      nodes,
      obstacles,
      decoys,
      parTime: 52,
      timeLimit,
      extraMoveAllowance: moveBuffer,
    });
  }

  // SINGULARITY tier (12+): Full AND/XOR convergence + Capacitor + Diode + Switch + Splitter
  const useXor = rng() < 0.5;
  const gateType: 'and_gate' | 'xor_gate' = useXor ? 'xor_gate' : 'and_gate';
  const topRow = pickInt(rng, 0, 1);
  const botRow = pickInt(rng, 5, 6);
  const capThresh = pickInt(rng, 2, 3);

  const nodes: CellSpec[] = [
    { row: 3, col: 0, type: 'source', solvedRotation: 90 },
    { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
  ];
  for (let r = 2; r > topRow; r--) {
    nodes.push({ row: r, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }
  nodes.push(
    { row: topRow, col: 1, type: 'corner', solvedRotation: 90, initialRotation: scrambleRot('corner', 90, rng) },
    { row: topRow, col: 2, type: 'capacitor', solvedRotation: 90, initialRotation: 270, properties: { chargeThreshold: capThresh } },
    { row: topRow, col: 3, type: 'diode', solvedRotation: 90, initialRotation: 270 },
    { row: topRow, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
    { row: topRow, col: 5, type: 'corner', solvedRotation: 180, initialRotation: scrambleRot('corner', 180, rng) }
  );
  for (let r = topRow + 1; r <= 2; r++) {
    nodes.push({ row: r, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }

  for (let r = 4; r < botRow; r++) {
    nodes.push({ row: r, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }
  nodes.push(
    { row: botRow, col: 1, type: 'corner', solvedRotation: 0, initialRotation: scrambleRot('corner', 0, rng) },
    { row: botRow, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
    {
      row: botRow,
      col: 3,
      type: 'switch',
      solvedRotation: 90,
      initialRotation: 90,
      initialOn: useXor,
      solvedOn: !useXor,
    },
    { row: botRow, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
    { row: botRow, col: 5, type: 'corner', solvedRotation: 270, initialRotation: scrambleRot('corner', 270, rng) }
  );
  for (let r = botRow - 1; r >= 4; r--) {
    nodes.push({ row: r, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 });
  }

  nodes.push(
    { row: 3, col: 5, type: gateType, solvedRotation: 90, initialRotation: scrambleRot(gateType, 90, rng) },
    { row: 3, col: 6, type: 'destination', solvedRotation: 270 }
  );

  const obstacles = [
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
      if (!used.has(tileKey(r, c)) && rng() < 0.45 && decoys.length < 10) {
        decoys.push({
          row: r,
          col: c,
          type: rng() < 0.5 ? 'straight' : 'corner',
          rotation: normalizeRotation(pickInt(rng, 0, 3) * 90),
        });
      }
    }
  }

  return assembleArcadeLevel({
    id: 3000 + stageNumber,
    runSeed,
    stageNumber,
    tier,
    name: `SINGULARITY STAGE ${stageNumber}`,
    difficulty: 'EXPERT',
    subtitle: useXor
      ? 'Balance charged HIGH and driven LOW into the XOR gate before time runs out.'
      : 'Charge the Capacitor and close the lower breaker to drive dual HIGH into AND.',
    introducedMechanics: ['splitter', 'capacitor', 'diode', gateType],
    nodes,
    obstacles,
    decoys,
    parTime: 56,
    timeLimit,
    extraMoveAllowance: moveBuffer,
  });
}

/**
 * Deterministically generates and engine-validates an Endless Mode stage for `(runSeed, stageNumber)`.
 * Prevents duplicates against `seenHashes` and rejects trivial or unsolvable boards.
 */
export function generateEndlessStage(
  runSeed: string,
  stageNumber: number,
  seenHashes?: Set<string>
): EndlessPuzzleConfig {
  const safeStage = Math.max(1, Math.floor(stageNumber));
  const safeSeed = runSeed.trim().length > 0 ? runSeed.trim().toUpperCase() : 'ENDLESS-ALPHA';
  const tier = getEndlessTierForStage(safeStage);

  for (let attempt = 0; attempt < 28; attempt++) {
    const rng = createRng(`GRIDBREAK-ENDLESS::${safeSeed}::S${safeStage}::A${attempt}`);
    const candidate = buildTierCandidate(tier, safeSeed, safeStage, rng);
    const hash = hashGridLayout(candidate.initialGrid);
    if (seenHashes && seenHashes.has(hash) && attempt < 20) {
      continue;
    }
    if (validateArcadePuzzle(candidate, 5)) {
      return candidate;
    }
  }

  // Deterministic guaranteed-valid fallback
  const fallbackRng = createRng(`GRIDBREAK-ENDLESS-FB::${safeSeed}::S${safeStage}`);
  return buildTierCandidate('SINGULARITY', safeSeed, safeStage, fallbackRng);
}

// ==================== TIME ATTACK FIXED SETS ====================

export const TIME_ATTACK_SETS: TimeAttackSetDefinition[] = [
  {
    id: 'voltage-sprint',
    name: 'VOLTAGE SPRINT',
    subtitle: '3-stage high-speed gauntlet across Relay, Inversion, and Bifurcation circuits.',
    difficulty: 'MEDIUM',
    puzzleCount: 3,
    countdownSeconds: 150,
    medalThresholds: {
      platinumTime: 55,
      goldTime: 85,
      silverTime: 115,
      bronzeTime: 150,
    },
    seeds: ['TA-VS-01', 'TA-VS-02', 'TA-VS-03'],
  },
  {
    id: 'quantum-rush',
    name: 'QUANTUM RUSH',
    subtitle: '4-stage mid-tier gauntlet combining Inverters, Splitters, Portals, and Capacitors.',
    difficulty: 'HARD',
    puzzleCount: 4,
    countdownSeconds: 220,
    medalThresholds: {
      platinumTime: 95,
      goldTime: 135,
      silverTime: 175,
      bronzeTime: 220,
    },
    seeds: ['TA-QR-01', 'TA-QR-02', 'TA-QR-03', 'TA-QR-04'],
  },
  {
    id: 'singularity-blitz',
    name: 'SINGULARITY BLITZ',
    subtitle: '5-stage expert gauntlet spanning every advanced logic mechanic under clock pressure.',
    difficulty: 'EXPERT',
    puzzleCount: 5,
    countdownSeconds: 290,
    medalThresholds: {
      platinumTime: 135,
      goldTime: 185,
      silverTime: 235,
      bronzeTime: 290,
    },
    seeds: ['TA-SB-01', 'TA-SB-02', 'TA-SB-03', 'TA-SB-04', 'TA-SB-05'],
  },
];

const SET_TIER_SEQUENCES: Record<string, EndlessDifficultyTier[]> = {
  'voltage-sprint': ['INITIATION', 'SYNAPTIC', 'BIFURCATION'],
  'quantum-rush': ['SYNAPTIC', 'BIFURCATION', 'QUANTUM', 'SINGULARITY'],
  'singularity-blitz': ['INITIATION', 'SYNAPTIC', 'BIFURCATION', 'QUANTUM', 'SINGULARITY'],
};

export function getTimeAttackSetById(id: string): TimeAttackSetDefinition | undefined {
  return TIME_ATTACK_SETS.find((s) => s.id === id);
}

/**
 * Deterministically builds the fixed, verified puzzle sequence for a Time Attack set.
 */
export function buildTimeAttackPuzzles(setId: string): EndlessPuzzleConfig[] {
  const def = getTimeAttackSetById(setId) ?? TIME_ATTACK_SETS[0];
  const tiers = SET_TIER_SEQUENCES[def.id] ?? ['INITIATION', 'SYNAPTIC', 'BIFURCATION'];
  const puzzles: EndlessPuzzleConfig[] = [];

  for (let i = 0; i < def.seeds.length; i++) {
    const tier = tiers[i % tiers.length];
    const seed = def.seeds[i];
    let chosen: EndlessPuzzleConfig | null = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      const rng = createRng(`GRIDBREAK-TA::${def.id}::${seed}::${attempt}`);
      const candidate = buildTierCandidate(tier, seed, i + 1, rng);
      candidate.name = `${def.name} ${i + 1}/${def.puzzleCount}`;
      candidate.timeLimit = def.countdownSeconds;
      if (validateArcadePuzzle(candidate, 5)) {
        chosen = candidate;
        break;
      }
    }
    if (!chosen) {
      const fallback = generateEndlessStage(seed, i + 1);
      fallback.name = `${def.name} ${i + 1}/${def.puzzleCount}`;
      fallback.timeLimit = def.countdownSeconds;
      chosen = fallback;
    }
    puzzles.push(chosen);
  }

  return puzzles;
}

// ==================== SEPARATE ARCADE SCORING RULES ====================

export interface EndlessStageScoreBreakdown {
  stageBase: number;
  efficiencyBonus: number;
  speedBonus: number;
  hintPenalty: number;
  multiplier: number;
  stageScore: number;
}

/**
 * Dedicated Endless Mode scoring formula (completely independent from campaign scoring).
 */
export function calculateEndlessStageScore(
  stage: EndlessPuzzleConfig,
  moves: number,
  elapsedSeconds: number,
  hintsUsed: number
): EndlessStageScoreBreakdown {
  const stageBase = 500 + stage.stageNumber * 250;
  const extraMoves = Math.max(0, moves - stage.parMoves);
  const efficiencyBonus = Math.max(0, 400 - extraMoves * 35);
  const speedRatio = Math.max(0, 1 - elapsedSeconds / Math.max(1, stage.timeLimit));
  const speedBonus = Math.round(350 * speedRatio);
  const hintPenalty = hintsUsed * 120;
  const multiplier = Number((1 + Math.min(1.5, (stage.stageNumber - 1) * 0.1)).toFixed(2));
  const raw = Math.max(150, stageBase + efficiencyBonus + speedBonus - hintPenalty);
  const stageScore = Math.round(raw * multiplier);

  return {
    stageBase,
    efficiencyBonus,
    speedBonus,
    hintPenalty,
    multiplier,
    stageScore,
  };
}

const MEDAL_RANK: Record<TimeAttackMedal, number> = {
  NONE: 0,
  BRONZE: 1,
  SILVER: 2,
  GOLD: 3,
  PLATINUM: 4,
};

const MEDAL_BONUS: Record<TimeAttackMedal, number> = {
  NONE: 0,
  BRONZE: 250,
  SILVER: 600,
  GOLD: 1200,
  PLATINUM: 2000,
};

export function evaluateTimeAttackMedal(
  setDef: TimeAttackSetDefinition,
  elapsedSeconds: number,
  completed: boolean
): TimeAttackMedal {
  if (!completed || elapsedSeconds > setDef.countdownSeconds) return 'NONE';
  if (elapsedSeconds <= setDef.medalThresholds.platinumTime) return 'PLATINUM';
  if (elapsedSeconds <= setDef.medalThresholds.goldTime) return 'GOLD';
  if (elapsedSeconds <= setDef.medalThresholds.silverTime) return 'SILVER';
  return 'BRONZE';
}

export interface TimeAttackScoreBreakdown {
  clearBase: number;
  timeRemainingBonus: number;
  moveBonus: number;
  medalBonus: number;
  hintPenalty: number;
  totalScore: number;
  medal: TimeAttackMedal;
}

/**
 * Dedicated Time Attack scoring & medal formula (independent from campaign scoring).
 */
export function calculateTimeAttackScore(
  setDef: TimeAttackSetDefinition,
  totalMoves: number,
  totalParMoves: number,
  elapsedSeconds: number,
  totalHints: number,
  completed: boolean
): TimeAttackScoreBreakdown {
  const medal = evaluateTimeAttackMedal(setDef, elapsedSeconds, completed);
  if (!completed) {
    return {
      clearBase: 0,
      timeRemainingBonus: 0,
      moveBonus: 0,
      medalBonus: 0,
      hintPenalty: 0,
      totalScore: 0,
      medal: 'NONE',
    };
  }

  const remainingSeconds = Math.max(0, setDef.countdownSeconds - elapsedSeconds);
  const clearBase = setDef.puzzleCount * 1000;
  const timeRemainingBonus = remainingSeconds * 25;
  const extraMoves = Math.max(0, totalMoves - totalParMoves);
  const moveBonus = Math.max(0, 1200 - extraMoves * 20);
  const medalBonus = MEDAL_BONUS[medal];
  const hintPenalty = totalHints * 200;
  const totalScore = Math.max(
    500,
    clearBase + timeRemainingBonus + moveBonus + medalBonus - hintPenalty
  );

  return {
    clearBase,
    timeRemainingBonus,
    moveBonus,
    medalBonus,
    hintPenalty,
    totalScore,
    medal,
  };
}

// ==================== ISOLATED ARCADE PERSISTENCE ====================

export function createDefaultArcadeSave(): ArcadeSaveData {
  return {
    endless: {
      highestLevel: 0,
      bestScore: 0,
      bestTotalMoves: null,
      bestTotalTime: null,
      bestSeed: null,
      runsPlayed: 0,
      totalLevelsCleared: 0,
    },
    timeAttack: {},
  };
}

export function loadArcadeSave(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): ArcadeSaveData {
  if (!storage) return createDefaultArcadeSave();
  try {
    const raw = storage.getItem(ARCADE_STORAGE_KEY);
    if (!raw) return createDefaultArcadeSave();
    const parsed = JSON.parse(raw) as Partial<ArcadeSaveData>;
    const e = parsed.endless;
    const endless: EndlessPersonalBest = {
      highestLevel: typeof e?.highestLevel === 'number' ? Math.max(0, Math.floor(e.highestLevel)) : 0,
      bestScore: typeof e?.bestScore === 'number' ? Math.max(0, Math.floor(e.bestScore)) : 0,
      bestTotalMoves: typeof e?.bestTotalMoves === 'number' ? Math.max(0, Math.floor(e.bestTotalMoves)) : null,
      bestTotalTime: typeof e?.bestTotalTime === 'number' ? Math.max(0, Math.floor(e.bestTotalTime)) : null,
      bestSeed: typeof e?.bestSeed === 'string' ? e.bestSeed.slice(0, 32) : null,
      runsPlayed: typeof e?.runsPlayed === 'number' ? Math.max(0, Math.floor(e.runsPlayed)) : 0,
      totalLevelsCleared:
        typeof e?.totalLevelsCleared === 'number' ? Math.max(0, Math.floor(e.totalLevelsCleared)) : 0,
    };

    const timeAttack: Record<string, TimeAttackRecord> = {};
    if (parsed.timeAttack && typeof parsed.timeAttack === 'object') {
      for (const [setId, val] of Object.entries(parsed.timeAttack)) {
        if (!val || typeof val !== 'object') continue;
        const rec = val as Partial<TimeAttackRecord>;
        const medal =
          rec.bestMedal === 'PLATINUM' ||
          rec.bestMedal === 'GOLD' ||
          rec.bestMedal === 'SILVER' ||
          rec.bestMedal === 'BRONZE'
            ? rec.bestMedal
            : 'NONE';
        timeAttack[setId] = {
          setId,
          completedCount:
            typeof rec.completedCount === 'number' ? Math.max(0, Math.floor(rec.completedCount)) : 0,
          bestScore: typeof rec.bestScore === 'number' ? Math.max(0, Math.floor(rec.bestScore)) : 0,
          bestTimeSeconds:
            typeof rec.bestTimeSeconds === 'number' ? Math.max(0, Math.floor(rec.bestTimeSeconds)) : null,
          bestMoves: typeof rec.bestMoves === 'number' ? Math.max(0, Math.floor(rec.bestMoves)) : null,
          bestMedal: medal,
        };
      }
    }

    return { endless, timeAttack };
  } catch {
    return createDefaultArcadeSave();
  }
}

export function persistArcadeSave(
  data: ArcadeSaveData,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(ARCADE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function recordEndlessRun(
  current: ArcadeSaveData,
  run: {
    levelsCleared: number;
    runScore: number;
    totalMoves: number;
    totalTimeSeconds: number;
    seed: string;
  },
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): { data: ArcadeSaveData; isNewRecord: boolean } {
  const prev = current.endless;
  const beatScore = run.runScore > prev.bestScore;
  const beatLevel = run.levelsCleared > prev.highestLevel;
  const isNewRecord = run.levelsCleared > 0 && (beatScore || beatLevel);

  const nextEndless: EndlessPersonalBest = {
    highestLevel: Math.max(prev.highestLevel, run.levelsCleared),
    bestScore: Math.max(prev.bestScore, run.runScore),
    bestTotalMoves: beatScore
      ? run.totalMoves
      : prev.bestTotalMoves,
    bestTotalTime: beatScore
      ? run.totalTimeSeconds
      : prev.bestTotalTime,
    bestSeed: beatScore || beatLevel ? run.seed : prev.bestSeed,
    runsPlayed: prev.runsPlayed + 1,
    totalLevelsCleared: prev.totalLevelsCleared + Math.max(0, run.levelsCleared),
  };

  const next: ArcadeSaveData = {
    ...current,
    endless: nextEndless,
  };
  persistArcadeSave(next, storage);
  return { data: next, isNewRecord };
}

export function recordTimeAttackRun(
  current: ArcadeSaveData,
  run: {
    setId: string;
    score: number;
    elapsedSeconds: number;
    totalMoves: number;
    medal: TimeAttackMedal;
  },
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): { data: ArcadeSaveData; isNewBest: boolean } {
  const prev = current.timeAttack[run.setId];
  const prevMedalRank = prev ? MEDAL_RANK[prev.bestMedal] : 0;
  const newMedalRank = MEDAL_RANK[run.medal];

  const isNewBest =
    !prev ||
    run.score > prev.bestScore ||
    prev.bestTimeSeconds === null ||
    run.elapsedSeconds < prev.bestTimeSeconds ||
    newMedalRank > prevMedalRank;

  const updated: TimeAttackRecord = {
    setId: run.setId,
    completedCount: (prev?.completedCount ?? 0) + 1,
    bestScore: Math.max(prev?.bestScore ?? 0, run.score),
    bestTimeSeconds:
      prev?.bestTimeSeconds != null
        ? Math.min(prev.bestTimeSeconds, run.elapsedSeconds)
        : run.elapsedSeconds,
    bestMoves: prev?.bestMoves != null ? Math.min(prev.bestMoves, run.totalMoves) : run.totalMoves,
    bestMedal: newMedalRank >= prevMedalRank ? run.medal : prev!.bestMedal,
  };

  const next: ArcadeSaveData = {
    ...current,
    timeAttack: {
      ...current.timeAttack,
      [run.setId]: updated,
    },
  };
  persistArcadeSave(next, storage);
  return { data: next, isNewBest };
}

export function getTimeAttackMedalsEarned(data: ArcadeSaveData): number {
  return Object.values(data.timeAttack).filter((r) => r.bestMedal !== 'NONE').length;
}
