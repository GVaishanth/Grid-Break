import { GRID_SIZE, minClicksToMatch, normalizeRotation } from './circuit';
import type {
  LevelConfig,
  Rotation,
  SectorDefinition,
  SectorId,
  SolutionStep,
  TileBlueprint,
  TileProperties,
  TileType,
} from './types';

export const SECTORS: SectorDefinition[] = [
  {
    id: 1,
    code: 'SECTOR 01',
    name: 'INITIATION',
    levelIds: [1, 2, 3],
  },
  {
    id: 2,
    code: 'SECTOR 02',
    name: 'CONVERGENCE',
    levelIds: [4, 5],
  },
  {
    id: 3,
    code: 'SECTOR 03',
    name: 'OVERLOAD',
    levelIds: [6, 7, 8],
  },
  {
    id: 4,
    code: 'SECTOR 04',
    name: 'CORE BREACH',
    levelIds: [9, 10],
  },
  {
    id: 5,
    code: 'SECTOR 05',
    name: 'SYNAPTIC',
    levelIds: [11, 12, 13, 14, 15],
  },
  {
    id: 6,
    code: 'SECTOR 06',
    name: 'QUANTUM',
    levelIds: [16, 17, 18, 19, 20],
  },
  {
    id: 7,
    code: 'SECTOR 07',
    name: 'CRITICAL',
    levelIds: [21, 22, 23, 24, 25],
  },
  {
    id: 8,
    code: 'SECTOR 08',
    name: 'SINGULARITY',
    levelIds: [26, 27, 28, 29, 30],
  },
];

export const LEVEL_STAR_REQUIREMENTS: Record<number, number> = {
  1: 0,
  2: 2,
  3: 4,
  4: 6,
  5: 9,
  6: 12,
  7: 15,
  8: 18,
  9: 22,
  10: 25,
  11: 27,
  12: 29,
  13: 31,
  14: 34,
  15: 36,
  16: 39,
  17: 41,
  18: 44,
  19: 47,
  20: 50,
  21: 53,
  22: 56,
  23: 59,
  24: 62,
  25: 65,
  26: 68,
  27: 71,
  28: 74,
  29: 77,
  30: 80,
};

interface PathNodeSpec {
  row: number;
  col: number;
  type: TileType;
  solvedRotation: Rotation;
  initialRotation?: Rotation;
  solvedOn?: boolean;
  initialOn?: boolean;
  properties?: TileProperties;
}

interface ExtraTileSpec {
  row: number;
  col: number;
  type: TileType;
  rotation?: Rotation;
  isOn?: boolean;
  properties?: TileProperties;
}

interface LevelDraft {
  id: number;
  name: string;
  sectorId: SectorId;
  difficulty: LevelConfig['difficulty'];
  subtitle: string;
  introducedMechanics?: TileType[];
  parTime: number;
  timeLimit: number;
  extraMoveAllowance: number;
  threeStarMoveBuffer: number;
  twoStarMoveBuffer: number;
  threeStarTimeBuffer: number;
  path: PathNodeSpec[];
  extras: ExtraTileSpec[];
}

function buildLevel(draft: LevelDraft): LevelConfig {
  const initialGrid: TileBlueprint[][] = Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => ({
      type: 'empty' as TileType,
      rotation: 0 as Rotation,
    }))
  );

  for (const extra of draft.extras) {
    initialGrid[extra.row][extra.col] = {
      type: extra.type,
      rotation: normalizeRotation(extra.rotation ?? 0),
      isOn: extra.type === 'switch' ? Boolean(extra.isOn) : undefined,
      properties: extra.properties ? { ...extra.properties } : undefined,
    };
  }

  const solutionPath: SolutionStep[] = [];
  let exactParMoves = 0;

  for (const node of draft.path) {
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

  const maxMoves = exactParMoves + draft.extraMoveAllowance;

  return {
    id: draft.id,
    name: draft.name,
    sectorId: draft.sectorId,
    difficulty: draft.difficulty,
    subtitle: draft.subtitle,
    introducedMechanics: draft.introducedMechanics,
    requiredStars: LEVEL_STAR_REQUIREMENTS[draft.id] ?? 0,
    parMoves: exactParMoves,
    maxMoves,
    parTime: draft.parTime,
    timeLimit: draft.timeLimit,
    starTargets: {
      threeStarMoves: Math.min(maxMoves, exactParMoves + draft.threeStarMoveBuffer),
      threeStarTime: Math.min(draft.timeLimit, draft.parTime + draft.threeStarTimeBuffer),
      twoStarMoves: Math.min(maxMoves, exactParMoves + draft.twoStarMoveBuffer),
      twoStarTime: Math.round(draft.timeLimit * 0.8),
    },
    initialGrid,
    solutionPath,
  };
}

const LEVEL_DRAFTS: LevelDraft[] = [
  // =========================================================================
  // SECTOR 01 — INITIATION (Levels 1–3)
  // =========================================================================

  // LEVEL 1: LINEAR CIRCUIT — Beginner. Basic straight electrical connections.
  {
    id: 1,
    name: 'LINEAR CIRCUIT',
    sectorId: 1,
    difficulty: 'EASY',
    subtitle: 'Align the linear conduit from the Emitter straight to the Core Receiver.',
    parTime: 18,
    timeLimit: 80,
    extraMoveAllowance: 9,
    threeStarMoveBuffer: 2,
    twoStarMoveBuffer: 5,
    threeStarTimeBuffer: 17,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 5, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 2, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 1, col: 2, type: 'corner', rotation: 90 },
      { row: 5, col: 4, type: 'corner', rotation: 270 },
    ],
  },

  // LEVEL 2: CORNER NETWORK — Beginner. Directional changes and corner tiles.
  {
    id: 2,
    name: 'CORNER NETWORK',
    sectorId: 1,
    difficulty: 'EASY',
    subtitle: 'Rotate corner conduits to steer current cleanly across the stepped network.',
    parTime: 30,
    timeLimit: 100,
    extraMoveAllowance: 14,
    threeStarMoveBuffer: 2,
    twoStarMoveBuffer: 6,
    threeStarTimeBuffer: 18,
    path: [
      { row: 1, col: 0, type: 'source', solvedRotation: 90 },
      { row: 1, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 2, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 2, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 2, col: 3, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      { row: 3, col: 3, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 4, col: 3, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 4, col: 4, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 5, col: 4, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 5, col: 5, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 1, col: 4, type: 'obstacle' },
      { row: 3, col: 1, type: 'obstacle' },
      { row: 3, col: 5, type: 'obstacle' },
      { row: 2, col: 1, type: 'corner', rotation: 180 },
      { row: 3, col: 2, type: 'corner', rotation: 90 },
      { row: 3, col: 4, type: 'corner', rotation: 270 },
      { row: 4, col: 5, type: 'corner', rotation: 0 },
    ],
  },

  // LEVEL 3: BLOCKED PASSAGE — Beginner/Intermediate. Obstacles and perimeter detour.
  {
    id: 3,
    name: 'BLOCKED PASSAGE',
    sectorId: 1,
    difficulty: 'EASY',
    subtitle: 'The central firewall seals the upper lanes. Route power beneath the barrier.',
    parTime: 35,
    timeLimit: 110,
    extraMoveAllowance: 14,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 7,
    threeStarTimeBuffer: 18,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      { row: 4, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 6, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 6, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 6, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 6, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 6, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 5, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 5, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 3, type: 'obstacle' },
      { row: 1, col: 3, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 5, col: 3, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 4, col: 4, type: 'obstacle' },
      // Decoy upper lane leading into the sealed firewall at (0,3)
      { row: 2, col: 1, type: 'straight', rotation: 90 },
      { row: 1, col: 1, type: 'corner', rotation: 90 },
      { row: 1, col: 2, type: 'straight', rotation: 0 },
      { row: 0, col: 1, type: 'corner', rotation: 180 },
      { row: 0, col: 2, type: 'straight', rotation: 90 },
      { row: 2, col: 5, type: 'straight', rotation: 0 },
      { row: 1, col: 5, type: 'corner', rotation: 270 },
      { row: 1, col: 4, type: 'straight', rotation: 90 },
    ],
  },

  // =========================================================================
  // SECTOR 02 — CONVERGENCE (Levels 4–5)
  // =========================================================================

  // LEVEL 4: SPLIT CURRENT — Intermediate. Twin diverging channels around central core.
  {
    id: 4,
    name: 'SPLIT CURRENT',
    sectorId: 2,
    difficulty: 'MEDIUM',
    subtitle: 'Two parallel conduits diverge around the core. Trace the unblocked convergence.',
    parTime: 40,
    timeLimit: 120,
    extraMoveAllowance: 15,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 7,
    threeStarTimeBuffer: 20,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 2, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 2, col: 2, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 1, col: 2, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 4, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      { row: 2, col: 4, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 2, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 5, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 3, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 4, col: 5, type: 'obstacle' },
      { row: 5, col: 5, type: 'obstacle' },
      // Mirror lower channel blocked at convergence by (4,5) and (5,5)
      { row: 4, col: 1, type: 'corner', rotation: 0 },
      { row: 4, col: 2, type: 'corner', rotation: 180 },
      { row: 5, col: 2, type: 'corner', rotation: 0 },
      { row: 5, col: 3, type: 'straight', rotation: 90 },
      { row: 5, col: 4, type: 'corner', rotation: 270 },
      { row: 4, col: 4, type: 'straight', rotation: 0 },
      { row: 3, col: 2, type: 'straight', rotation: 0 },
      { row: 3, col: 4, type: 'straight', rotation: 0 },
    ],
  },

  // LEVEL 5: SWITCH MATRIX — Intermediate. Multi-switch relay routing with decoy breaker.
  {
    id: 5,
    name: 'SWITCH MATRIX',
    sectorId: 2,
    difficulty: 'MEDIUM',
    subtitle: 'Close both live inline switches to route power while ignoring the dead relay.',
    parTime: 45,
    timeLimit: 125,
    extraMoveAllowance: 16,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 7,
    threeStarTimeBuffer: 20,
    path: [
      { row: 6, col: 0, type: 'source', solvedRotation: 0 },
      { row: 5, col: 0, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 4, col: 0, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 4, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 2, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 4, col: 3, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 3, col: 3, type: 'switch', solvedRotation: 0, initialRotation: 0, initialOn: false, solvedOn: true },
      { row: 2, col: 3, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 2, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 2, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 1, col: 5, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 1, col: 6, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 0, col: 6, type: 'destination', solvedRotation: 180 },
    ],
    extras: [
      { row: 3, col: 0, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 2, col: 2, type: 'obstacle' },
      { row: 4, col: 4, type: 'obstacle' },
      { row: 3, col: 5, type: 'obstacle' },
      { row: 0, col: 4, type: 'obstacle' },
      { row: 1, col: 3, type: 'obstacle' },
      // Decoy upper-left switch & branches
      { row: 1, col: 1, type: 'corner', rotation: 90 },
      { row: 1, col: 2, type: 'switch', rotation: 90, isOn: false },
      { row: 2, col: 1, type: 'straight', rotation: 0 },
      { row: 5, col: 2, type: 'corner', rotation: 180 },
      { row: 5, col: 3, type: 'straight', rotation: 90 },
      { row: 5, col: 4, type: 'corner', rotation: 270 },
      { row: 3, col: 4, type: 'corner', rotation: 0 },
      { row: 1, col: 4, type: 'straight', rotation: 90 },
      { row: 2, col: 6, type: 'straight', rotation: 0 },
    ],
  },

  // =========================================================================
  // SECTOR 03 — OVERLOAD (Levels 6–8)
  // =========================================================================

  // LEVEL 6: DOUBLE JUNCTION — Advanced. Interconnected twin-switch pathways.
  {
    id: 6,
    name: 'DOUBLE JUNCTION',
    sectorId: 3,
    difficulty: 'HARD',
    subtitle: 'Link both relay junctions across interconnected chambers without short-routing.',
    parTime: 54,
    timeLimit: 140,
    extraMoveAllowance: 17,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 8,
    threeStarTimeBuffer: 22,
    path: [
      { row: 0, col: 0, type: 'source', solvedRotation: 90 },
      { row: 0, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 0, col: 2, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      { row: 1, col: 2, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 2, col: 2, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 2, col: 3, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 2, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 2, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 4, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 4, col: 4, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 4, col: 3, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 5, col: 3, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 5, col: 4, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 6, col: 4, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 6, col: 5, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 6, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 1, col: 1, type: 'obstacle' },
      { row: 1, col: 4, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 5, col: 2, type: 'obstacle' },
      { row: 5, col: 5, type: 'obstacle' },
      { row: 1, col: 6, type: 'obstacle' },
      { row: 0, col: 3, type: 'corner', rotation: 90 },
      { row: 0, col: 4, type: 'straight', rotation: 0 },
      { row: 0, col: 5, type: 'corner', rotation: 180 },
      { row: 1, col: 3, type: 'straight', rotation: 90 },
      { row: 2, col: 1, type: 'straight', rotation: 90 },
      { row: 3, col: 1, type: 'corner', rotation: 0 },
      { row: 4, col: 1, type: 'straight', rotation: 0 },
      { row: 4, col: 2, type: 'corner', rotation: 180 },
      { row: 3, col: 3, type: 'straight', rotation: 0 },
      { row: 6, col: 2, type: 'straight', rotation: 90 },
      { row: 6, col: 3, type: 'corner', rotation: 270 },
      { row: 3, col: 6, type: 'corner', rotation: 270 },
      { row: 4, col: 6, type: 'straight', rotation: 0 },
    ],
  },

  // LEVEL 7: RESTRICTED GRID — Advanced. Heavily constrained board + tight move budget.
  {
    id: 7,
    name: 'RESTRICTED GRID',
    sectorId: 3,
    difficulty: 'HARD',
    subtitle: 'Strict move allocation inside a fortified vault. Plan every rotation carefully.',
    parTime: 48,
    timeLimit: 115,
    extraMoveAllowance: 8,
    threeStarMoveBuffer: 2,
    twoStarMoveBuffer: 5,
    threeStarTimeBuffer: 20,
    path: [
      { row: 0, col: 3, type: 'source', solvedRotation: 90 },
      { row: 0, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 0, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 1, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 2, col: 5, type: 'switch', solvedRotation: 0, initialRotation: 0, initialOn: false, solvedOn: true },
      { row: 3, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 5, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 3, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 5, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 4, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 3, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 3, col: 3, type: 'destination', solvedRotation: 180 },
    ],
    extras: [
      // Heavy firewall walls constraining the grid
      { row: 0, col: 0, type: 'obstacle' },
      { row: 1, col: 0, type: 'obstacle' },
      { row: 2, col: 0, type: 'obstacle' },
      { row: 1, col: 1, type: 'obstacle' },
      { row: 1, col: 2, type: 'obstacle' },
      { row: 2, col: 2, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 2, col: 4, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 6, col: 2, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 6, col: 4, type: 'obstacle' },
      { row: 0, col: 6, type: 'obstacle' },
      { row: 3, col: 6, type: 'obstacle' },
      // Minimal decoys inside remaining cells
      { row: 1, col: 3, type: 'straight', rotation: 90 },
      { row: 1, col: 4, type: 'corner', rotation: 270 },
      { row: 3, col: 1, type: 'corner', rotation: 90 },
      { row: 4, col: 4, type: 'corner', rotation: 0 },
      { row: 6, col: 5, type: 'corner', rotation: 270 },
      { row: 6, col: 1, type: 'corner', rotation: 0 },
    ],
  },

  // LEVEL 8: FALSE CONNECTION — Advanced. Misleading routes & dead-end decoy relays.
  {
    id: 8,
    name: 'FALSE CONNECTION',
    sectorId: 3,
    difficulty: 'HARD',
    subtitle: 'Decoy conduits lead to sealed receiver faces. Trace the true south-entry chain.',
    parTime: 60,
    timeLimit: 145,
    extraMoveAllowance: 16,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 8,
    threeStarTimeBuffer: 24,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 0 },
      { row: 2, col: 0, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 1, col: 0, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 1, col: 1, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 1, col: 2, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      { row: 2, col: 2, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 2, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 3, col: 3, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 3, col: 4, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 4, col: 4, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 4, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 5, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 5, col: 6, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 6, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 180 },
    ],
    extras: [
      { row: 2, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 2, col: 5, type: 'obstacle' },
      { row: 4, col: 5, type: 'obstacle' },
      { row: 4, col: 1, type: 'obstacle' },
      { row: 5, col: 1, type: 'obstacle' },
      { row: 0, col: 3, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      // False Connection #1: Upper line feeding into closed North face of (3,6)
      { row: 1, col: 3, type: 'straight', rotation: 90 },
      { row: 1, col: 4, type: 'straight', rotation: 90 },
      { row: 1, col: 5, type: 'switch', rotation: 90, isOn: false },
      { row: 1, col: 6, type: 'corner', rotation: 180 },
      { row: 2, col: 6, type: 'straight', rotation: 0 },
      // False Connection #2: Direct straight wire aiming at closed West face of (3,6)
      { row: 3, col: 5, type: 'straight', rotation: 90 },
      // False Connection #3: Lower-left decoy switch corridor
      { row: 4, col: 2, type: 'straight', rotation: 0 },
      { row: 5, col: 2, type: 'switch', rotation: 90, isOn: false },
      { row: 5, col: 3, type: 'corner', rotation: 270 },
      { row: 3, col: 1, type: 'corner', rotation: 90 },
      { row: 2, col: 1, type: 'straight', rotation: 0 },
      { row: 2, col: 4, type: 'corner', rotation: 0 },
      { row: 0, col: 1, type: 'straight', rotation: 90 },
      { row: 0, col: 2, type: 'corner', rotation: 180 },
      { row: 6, col: 4, type: 'corner', rotation: 0 },
      { row: 6, col: 5, type: 'straight', rotation: 90 },
    ],
  },

  // =========================================================================
  // SECTOR 04 — CORE BREACH (Levels 9–10)
  // =========================================================================

  // LEVEL 9: REACTOR NETWORK — Expert. Complex multi-switch zig-zag reactor matrix.
  {
    id: 9,
    name: 'REACTOR NETWORK',
    sectorId: 4,
    difficulty: 'EXPERT',
    subtitle: 'Thread high-voltage output through the saturated reactor matrix.',
    parTime: 70,
    timeLimit: 160,
    extraMoveAllowance: 19,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 9,
    threeStarTimeBuffer: 25,
    path: [
      { row: 6, col: 1, type: 'source', solvedRotation: 0 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 5, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 3, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 4, col: 3, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 3, col: 5, type: 'switch', solvedRotation: 0, initialRotation: 0, initialOn: false, solvedOn: true },
      { row: 2, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 2, col: 3, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 1, col: 3, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 1, col: 2, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 0, col: 2, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 0, col: 3, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 0, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 0, col: 5, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 4, col: 1, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 1, col: 4, type: 'obstacle' },
      { row: 5, col: 5, type: 'obstacle' },
      { row: 2, col: 1, type: 'obstacle' },
      { row: 6, col: 4, type: 'obstacle' },
      { row: 0, col: 0, type: 'corner', rotation: 90 },
      { row: 0, col: 1, type: 'straight', rotation: 0 },
      { row: 1, col: 0, type: 'straight', rotation: 90 },
      { row: 1, col: 1, type: 'corner', rotation: 270 },
      { row: 2, col: 2, type: 'corner', rotation: 90 },
      { row: 3, col: 1, type: 'straight', rotation: 0 },
      { row: 3, col: 3, type: 'switch', rotation: 0, isOn: false },
      { row: 4, col: 2, type: 'corner', rotation: 180 },
      { row: 5, col: 4, type: 'straight', rotation: 90 },
      { row: 6, col: 2, type: 'corner', rotation: 0 },
      { row: 6, col: 3, type: 'straight', rotation: 90 },
      { row: 1, col: 5, type: 'corner', rotation: 180 },
      { row: 1, col: 6, type: 'straight', rotation: 0 },
      { row: 2, col: 6, type: 'switch', rotation: 0, isOn: false },
      { row: 3, col: 6, type: 'straight', rotation: 90 },
      { row: 4, col: 6, type: 'corner', rotation: 0 },
      { row: 5, col: 0, type: 'straight', rotation: 90 },
      { row: 4, col: 0, type: 'corner', rotation: 90 },
    ],
  },

  // LEVEL 10: CORE OVERLOAD — Expert. Final full-board master circuit.
  {
    id: 10,
    name: 'CORE OVERLOAD',
    sectorId: 4,
    difficulty: 'EXPERT',
    subtitle: 'Final breach. Route full grid load across all four quadrants and three relays.',
    parTime: 85,
    timeLimit: 180,
    extraMoveAllowance: 20,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 10,
    threeStarTimeBuffer: 25,
    path: [
      { row: 0, col: 0, type: 'source', solvedRotation: 180 },
      { row: 1, col: 0, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 1, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 2, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 0, col: 2, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 0, col: 3, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 0, col: 4, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      { row: 1, col: 4, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 2, col: 4, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 2, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 5, type: 'switch', solvedRotation: 0, initialRotation: 0, initialOn: false, solvedOn: true },
      { row: 4, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 4, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 4, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 5, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 2, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 5, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 6, col: 1, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 6, col: 0, type: 'destination', solvedRotation: 90 },
    ],
    extras: [
      { row: 0, col: 1, type: 'obstacle' },
      { row: 2, col: 1, type: 'obstacle' },
      { row: 2, col: 2, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 1, col: 5, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 5, col: 0, type: 'obstacle' },
      { row: 6, col: 4, type: 'obstacle' },
      // Decoy switch & saturated full-board grid
      { row: 3, col: 1, type: 'switch', rotation: 0, isOn: false },
      { row: 2, col: 3, type: 'straight', rotation: 90 },
      { row: 1, col: 3, type: 'corner', rotation: 180 },
      { row: 2, col: 0, type: 'straight', rotation: 90 },
      { row: 3, col: 0, type: 'corner', rotation: 0 },
      { row: 4, col: 0, type: 'corner', rotation: 90 },
      { row: 4, col: 1, type: 'straight', rotation: 0 },
      { row: 3, col: 4, type: 'corner', rotation: 180 },
      { row: 4, col: 3, type: 'straight', rotation: 90 },
      { row: 0, col: 5, type: 'corner', rotation: 180 },
      { row: 0, col: 6, type: 'straight', rotation: 0 },
      { row: 1, col: 6, type: 'corner', rotation: 270 },
      { row: 2, col: 6, type: 'straight', rotation: 90 },
      { row: 3, col: 6, type: 'corner', rotation: 180 },
      { row: 4, col: 6, type: 'straight', rotation: 0 },
      { row: 5, col: 5, type: 'corner', rotation: 0 },
      { row: 5, col: 6, type: 'corner', rotation: 270 },
      { row: 6, col: 2, type: 'straight', rotation: 90 },
      { row: 6, col: 3, type: 'corner', rotation: 0 },
      { row: 6, col: 5, type: 'straight', rotation: 0 },
    ],
  },

  // =========================================================================
  // SECTOR 05 — SYNAPTIC (Levels 11–15)
  // =========================================================================

  // LEVEL 11: BIFURCATION — Splitter introduction (1 Source -> Splitter -> 2 Destinations)
  {
    id: 11,
    name: 'BIFURCATION',
    sectorId: 5,
    difficulty: 'MEDIUM',
    subtitle: 'Use the Splitter junction to energize both Destination cores simultaneously.',
    introducedMechanics: ['splitter'],
    parTime: 42,
    timeLimit: 120,
    extraMoveAllowance: 14,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 7,
    threeStarTimeBuffer: 20,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 2, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper branch -> Destination 1 at (1,6)
      { row: 2, col: 2, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 1, col: 2, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 5, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 6, type: 'destination', solvedRotation: 270 },
      // Lower branch -> Destination 2 at (5,6)
      { row: 4, col: 2, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 2, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 4, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 4, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 3, col: 3, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 3, col: 5, type: 'obstacle' },
      { row: 2, col: 4, type: 'obstacle' },
      { row: 0, col: 3, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 2, col: 1, type: 'corner', rotation: 90 },
      { row: 4, col: 1, type: 'corner', rotation: 180 },
      { row: 2, col: 5, type: 'straight', rotation: 0 },
    ],
  },

  // LEVEL 12: ONE-WAY BUS — Diode introduction (strict forward alignment through 3 bottlenecks)
  {
    id: 12,
    name: 'ONE-WAY BUS',
    sectorId: 5,
    difficulty: 'MEDIUM',
    subtitle: 'Diodes conduct strictly in one direction. Orient all three forward along the bus.',
    introducedMechanics: ['diode'],
    parTime: 40,
    timeLimit: 115,
    extraMoveAllowance: 14,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 7,
    threeStarTimeBuffer: 20,
    path: [
      { row: 2, col: 0, type: 'source', solvedRotation: 90 },
      { row: 2, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 2, col: 2, type: 'diode', solvedRotation: 90, initialRotation: 270 },
      { row: 2, col: 3, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 3, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 4, col: 3, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 4, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 3, col: 5, type: 'diode', solvedRotation: 0, initialRotation: 180 },
      { row: 2, col: 5, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 2, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 2, type: 'obstacle' },
      { row: 1, col: 2, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 5, col: 2, type: 'obstacle' },
      { row: 6, col: 2, type: 'obstacle' },
      { row: 1, col: 4, type: 'obstacle' },
      { row: 2, col: 4, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 5, col: 4, type: 'obstacle' },
      { row: 1, col: 5, type: 'obstacle' },
      { row: 3, col: 6, type: 'obstacle' },
      { row: 3, col: 1, type: 'corner', rotation: 90 },
      { row: 4, col: 1, type: 'straight', rotation: 0 },
      { row: 1, col: 3, type: 'straight', rotation: 90 },
      { row: 5, col: 3, type: 'corner', rotation: 0 },
      { row: 5, col: 5, type: 'corner', rotation: 270 },
    ],
  },

  // LEVEL 13: SIGNAL INVERSION — Inverter introduction (Switch OFF -> LOW -> Inverter -> HIGH)
  {
    id: 13,
    name: 'SIGNAL INVERSION',
    sectorId: 5,
    difficulty: 'MEDIUM',
    subtitle: 'Toggle the Switch OFF to feed driven LOW into the Inverter and flip it HIGH.',
    introducedMechanics: ['inverter'],
    parTime: 44,
    timeLimit: 120,
    extraMoveAllowance: 14,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 7,
    threeStarTimeBuffer: 20,
    path: [
      { row: 1, col: 0, type: 'source', solvedRotation: 90 },
      { row: 1, col: 1, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      { row: 2, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 3, col: 2, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: true, solvedOn: false },
      { row: 3, col: 3, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 4, col: 3, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 4, col: 4, type: 'inverter', solvedRotation: 90, initialRotation: 270 },
      { row: 4, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 3, col: 5, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 2, type: 'obstacle' },
      { row: 1, col: 2, type: 'obstacle' },
      { row: 2, col: 2, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 5, col: 2, type: 'obstacle' },
      { row: 6, col: 2, type: 'obstacle' },
      { row: 0, col: 4, type: 'obstacle' },
      { row: 1, col: 4, type: 'obstacle' },
      { row: 2, col: 4, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 5, col: 4, type: 'obstacle' },
      { row: 6, col: 4, type: 'obstacle' },
      { row: 4, col: 1, type: 'straight', rotation: 0 },
      { row: 2, col: 3, type: 'corner', rotation: 90 },
      { row: 2, col: 5, type: 'straight', rotation: 90 },
      { row: 5, col: 3, type: 'corner', rotation: 180 },
    ],
  },

  // LEVEL 14: DUAL CONSENSUS — AND Gate introduction (Splitter -> two HIGH branches -> AND Gate)
  {
    id: 14,
    name: 'DUAL CONSENSUS',
    sectorId: 5,
    difficulty: 'HARD',
    subtitle: 'AND Gates emit HIGH only when both inputs are HIGH. Feed both lanes into the gate.',
    introducedMechanics: ['and_gate', 'splitter'],
    parTime: 50,
    timeLimit: 135,
    extraMoveAllowance: 16,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 8,
    threeStarTimeBuffer: 22,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper lane -> AND N input
      { row: 2, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 1, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Lower lane -> AND S input
      { row: 4, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 3, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 5, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Convergence
      { row: 3, col: 5, type: 'and_gate', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 3, col: 2, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 2, col: 6, type: 'obstacle' },
      { row: 4, col: 6, type: 'obstacle' },
      { row: 2, col: 2, type: 'corner', rotation: 180 },
      { row: 4, col: 2, type: 'corner', rotation: 90 },
      { row: 2, col: 4, type: 'corner', rotation: 270 },
      { row: 4, col: 4, type: 'corner', rotation: 0 },
    ],
  },

  // LEVEL 15: SYNAPTIC BRIDGE — Sector 05 Boss (Splitter + Diode + Inverter + AND Gate)
  {
    id: 15,
    name: 'SYNAPTIC BRIDGE',
    sectorId: 5,
    difficulty: 'HARD',
    subtitle: 'Combine Diode routing and Switch-Inverter logic to satisfy both AND Gate inputs.',
    introducedMechanics: ['splitter', 'diode', 'inverter', 'and_gate'],
    parTime: 65,
    timeLimit: 155,
    extraMoveAllowance: 18,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 9,
    threeStarTimeBuffer: 24,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper lane: Diode
      { row: 2, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 1, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 1, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 3, type: 'diode', solvedRotation: 90, initialRotation: 270 },
      { row: 1, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      { row: 2, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Lower lane: Switch OFF -> LOW -> Inverter -> HIGH
      { row: 4, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 5, col: 2, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: true, solvedOn: false },
      { row: 5, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 4, type: 'inverter', solvedRotation: 90, initialRotation: 270 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Convergence
      { row: 3, col: 5, type: 'and_gate', solvedRotation: 90, initialRotation: 270 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 3, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 2, col: 6, type: 'obstacle' },
      { row: 4, col: 6, type: 'obstacle' },
      { row: 2, col: 2, type: 'corner', rotation: 90 },
      { row: 4, col: 2, type: 'corner', rotation: 180 },
      { row: 2, col: 4, type: 'corner', rotation: 270 },
      { row: 4, col: 4, type: 'corner', rotation: 0 },
    ],
  },

  // =========================================================================
  // SECTOR 06 — QUANTUM (Levels 16–20)
  // =========================================================================

  // LEVEL 16: PHASE JUMP — Teleporter introduction (1 paired channel across sealed wall)
  {
    id: 16,
    name: 'PHASE JUMP',
    sectorId: 6,
    difficulty: 'HARD',
    subtitle: 'A solid firewall bisects the grid. Bridge the gap through Teleporter channel A.',
    introducedMechanics: ['teleporter'],
    parTime: 52,
    timeLimit: 135,
    extraMoveAllowance: 16,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 8,
    threeStarTimeBuffer: 22,
    path: [
      // West chamber
      { row: 1, col: 0, type: 'source', solvedRotation: 90 },
      { row: 1, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 2, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 2, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 2, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 3, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 1, type: 'teleporter', solvedRotation: 0, initialRotation: 180, properties: { pairId: 'A' } },
      // East chamber
      { row: 1, col: 5, type: 'teleporter', solvedRotation: 180, initialRotation: 0, properties: { pairId: 'A' } },
      { row: 2, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 3, col: 4, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 4, col: 4, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 4, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 5, col: 5, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      // Full vertical firewall bisecting column 3
      { row: 0, col: 3, type: 'obstacle' },
      { row: 1, col: 3, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 5, col: 3, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 2, col: 1, type: 'corner', rotation: 180 },
      { row: 4, col: 2, type: 'straight', rotation: 90 },
      { row: 5, col: 2, type: 'corner', rotation: 270 },
      { row: 2, col: 4, type: 'corner', rotation: 90 },
      { row: 4, col: 5, type: 'straight', rotation: 0 },
      { row: 1, col: 4, type: 'straight', rotation: 90 },
    ],
  },

  // LEVEL 17: TWIN WORMHOLE — Multiple Teleporter Pairs (A & B across 3 sealed chambers)
  {
    id: 17,
    name: 'TWIN WORMHOLE',
    sectorId: 6,
    difficulty: 'HARD',
    subtitle: 'Jump three sealed vaults sequentially using Teleporter pairs A and B.',
    introducedMechanics: ['teleporter', 'diode'],
    parTime: 58,
    timeLimit: 145,
    extraMoveAllowance: 17,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 9,
    threeStarTimeBuffer: 24,
    path: [
      // Chamber 1 (West)
      { row: 0, col: 0, type: 'source', solvedRotation: 180 },
      { row: 1, col: 0, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 2, col: 0, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 2, col: 1, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 4, col: 1, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 0, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 0, type: 'teleporter', solvedRotation: 0, initialRotation: 270, properties: { pairId: 'A' } },
      // Chamber 2 (Center)
      { row: 1, col: 3, type: 'teleporter', solvedRotation: 180, initialRotation: 90, properties: { pairId: 'A' } },
      { row: 2, col: 3, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 3, type: 'diode', solvedRotation: 180, initialRotation: 90 },
      { row: 4, col: 3, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 3, type: 'teleporter', solvedRotation: 0, initialRotation: 270, properties: { pairId: 'B' } },
      // Chamber 3 (East)
      { row: 1, col: 5, type: 'teleporter', solvedRotation: 90, initialRotation: 0, properties: { pairId: 'B' } },
      { row: 1, col: 6, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 6, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 6, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 3, col: 5, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      // Wall 1 (col 2)
      { row: 0, col: 2, type: 'obstacle' },
      { row: 1, col: 2, type: 'obstacle' },
      { row: 2, col: 2, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 5, col: 2, type: 'obstacle' },
      { row: 6, col: 2, type: 'obstacle' },
      // Wall 2 (col 4)
      { row: 0, col: 4, type: 'obstacle' },
      { row: 1, col: 4, type: 'obstacle' },
      { row: 2, col: 4, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 4, col: 4, type: 'obstacle' },
      { row: 5, col: 4, type: 'obstacle' },
      { row: 6, col: 4, type: 'obstacle' },
      // Light decoys
      { row: 0, col: 1, type: 'corner', rotation: 180 },
      { row: 1, col: 1, type: 'straight', rotation: 90 },
      { row: 6, col: 1, type: 'corner', rotation: 0 },
      { row: 2, col: 5, type: 'straight', rotation: 0 },
      { row: 4, col: 6, type: 'corner', rotation: 270 },
    ],
  },

  // LEVEL 18: CHARGE BUFFER — Capacitor introduction (2 sequential discrete-tick Capacitors)
  {
    id: 18,
    name: 'CHARGE BUFFER',
    sectorId: 6,
    difficulty: 'HARD',
    subtitle: 'Align both Capacitors forward to accumulate full charge and release HIGH output.',
    introducedMechanics: ['capacitor'],
    parTime: 48,
    timeLimit: 130,
    extraMoveAllowance: 14,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 7,
    threeStarTimeBuffer: 22,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 2, type: 'capacitor', solvedRotation: 90, initialRotation: 270, properties: { chargeThreshold: 2 } },
      { row: 3, col: 3, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 2, col: 3, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 1, col: 3, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 5, type: 'switch', solvedRotation: 0, initialRotation: 0, initialOn: false, solvedOn: true },
      { row: 3, col: 5, type: 'capacitor', solvedRotation: 180, initialRotation: 0, properties: { chargeThreshold: 3 } },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 2, type: 'obstacle' },
      { row: 1, col: 2, type: 'obstacle' },
      { row: 2, col: 2, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 5, col: 2, type: 'obstacle' },
      { row: 6, col: 2, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 4, col: 4, type: 'obstacle' },
      { row: 3, col: 6, type: 'obstacle' },
      { row: 4, col: 6, type: 'obstacle' },
      { row: 2, col: 1, type: 'corner', rotation: 90 },
      { row: 4, col: 1, type: 'straight', rotation: 0 },
      { row: 4, col: 3, type: 'corner', rotation: 180 },
      { row: 5, col: 3, type: 'straight', rotation: 90 },
      { row: 5, col: 4, type: 'corner', rotation: 270 },
      { row: 2, col: 4, type: 'corner', rotation: 0 },
    ],
  },

  // LEVEL 19: PHASE CONVERGENCE — Teleporter + Splitter + Capacitor + AND Gate
  {
    id: 19,
    name: 'PHASE CONVERGENCE',
    sectorId: 6,
    difficulty: 'HARD',
    subtitle: 'Split current across Capacitor and Diode branches, teleport both, and converge at AND.',
    introducedMechanics: ['teleporter', 'splitter', 'capacitor', 'and_gate'],
    parTime: 64,
    timeLimit: 150,
    extraMoveAllowance: 18,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 9,
    threeStarTimeBuffer: 24,
    path: [
      // West side
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper West -> Capacitor -> Portal A
      { row: 2, col: 1, type: 'capacitor', solvedRotation: 0, initialRotation: 180, properties: { chargeThreshold: 2 } },
      { row: 1, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 2, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'A' } },
      // Lower West -> Diode -> Portal B
      { row: 4, col: 1, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 2, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'B' } },
      // East side: Portal A -> AND N
      { row: 1, col: 4, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'A' } },
      { row: 1, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // East side: Portal B -> AND S
      { row: 5, col: 4, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'B' } },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Convergence
      { row: 3, col: 5, type: 'and_gate', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 3, type: 'obstacle' },
      { row: 1, col: 3, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 5, col: 3, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 2, col: 6, type: 'obstacle' },
      { row: 4, col: 6, type: 'obstacle' },
      { row: 2, col: 2, type: 'corner', rotation: 180 },
      { row: 4, col: 2, type: 'corner', rotation: 90 },
      { row: 2, col: 4, type: 'corner', rotation: 270 },
      { row: 4, col: 4, type: 'corner', rotation: 0 },
    ],
  },

  // LEVEL 20: QUANTUM LOCK — Sector 06 Boss (All Synaptic & Quantum mechanics combined)
  {
    id: 20,
    name: 'QUANTUM LOCK',
    sectorId: 6,
    difficulty: 'EXPERT',
    subtitle: 'Teleport driven LOW into the Inverter and charge the Capacitor to unlock AND.',
    introducedMechanics: ['teleporter', 'inverter', 'capacitor', 'diode', 'and_gate'],
    parTime: 80,
    timeLimit: 180,
    extraMoveAllowance: 21,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 10,
    threeStarTimeBuffer: 25,
    path: [
      // West Reactor
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper West: Switch OFF (emits LOW) -> Portal A
      { row: 2, col: 1, type: 'switch', solvedRotation: 0, initialRotation: 0, initialOn: true, solvedOn: false },
      { row: 1, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 1, col: 2, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'A' } },
      // Lower West: Diode -> Portal B
      { row: 4, col: 1, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 5, col: 2, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'B' } },
      // East Quantum Lock — Upper: Portal A (LOW) -> Inverter (HIGH) -> Diode -> AND N
      { row: 0, col: 4, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'A' } },
      { row: 0, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 1, col: 5, type: 'inverter', solvedRotation: 180, initialRotation: 0 },
      { row: 2, col: 5, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      // East Quantum Lock — Lower: Portal B (HIGH) -> Capacitor(3) -> Straight -> AND S
      { row: 6, col: 4, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'B' } },
      { row: 6, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 5, col: 5, type: 'capacitor', solvedRotation: 0, initialRotation: 180, properties: { chargeThreshold: 3 } },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Final Convergence
      { row: 3, col: 5, type: 'and_gate', solvedRotation: 90, initialRotation: 270 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 3, type: 'obstacle' },
      { row: 1, col: 3, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 5, col: 3, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 2, col: 6, type: 'obstacle' },
      { row: 4, col: 6, type: 'obstacle' },
      { row: 0, col: 1, type: 'corner', rotation: 90 },
      { row: 0, col: 2, type: 'straight', rotation: 0 },
      { row: 6, col: 1, type: 'corner', rotation: 0 },
      { row: 6, col: 2, type: 'straight', rotation: 90 },
      { row: 1, col: 4, type: 'corner', rotation: 180 },
      { row: 2, col: 4, type: 'straight', rotation: 0 },
      { row: 4, col: 4, type: 'straight', rotation: 90 },
      { row: 5, col: 4, type: 'corner', rotation: 270 },
      { row: 1, col: 6, type: 'straight', rotation: 0 },
      { row: 5, col: 6, type: 'straight', rotation: 0 },
    ],
  },

  // =========================================================================
  // SECTOR 07 — CRITICAL (Levels 21–25)
  // =========================================================================

  // LEVEL 21: EXCLUSIVE PATH — XOR Gate introduction (HIGH + driven LOW -> HIGH; HIGH + HIGH -> LOW)
  {
    id: 21,
    name: 'EXCLUSIVE PATH',
    sectorId: 7,
    difficulty: 'HARD',
    subtitle: 'XOR Gates emit HIGH only when one input is HIGH and the other is driven LOW.',
    introducedMechanics: ['xor_gate'],
    parTime: 50,
    timeLimit: 135,
    extraMoveAllowance: 16,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 8,
    threeStarTimeBuffer: 22,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper branch -> HIGH into XOR N
      { row: 2, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 1, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 3, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 1, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Lower branch -> Switch OFF -> driven LOW into XOR S
      { row: 4, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 3, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: true, solvedOn: false },
      { row: 5, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // XOR convergence
      { row: 3, col: 5, type: 'xor_gate', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 3, col: 2, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 2, col: 6, type: 'obstacle' },
      { row: 4, col: 6, type: 'obstacle' },
      { row: 2, col: 2, type: 'corner', rotation: 180 },
      { row: 4, col: 2, type: 'corner', rotation: 90 },
      { row: 2, col: 4, type: 'corner', rotation: 270 },
      { row: 4, col: 4, type: 'corner', rotation: 0 },
    ],
  },

  // LEVEL 22: INTERFERENCE GRID — XOR + AND + Dual Splitters (3-channel logic cascade)
  {
    id: 22,
    name: 'INTERFERENCE GRID',
    sectorId: 7,
    difficulty: 'EXPERT',
    subtitle: 'Prevent HIGH+HIGH conflict on XOR while supplying HIGH into the final AND Gate.',
    introducedMechanics: ['xor_gate', 'and_gate', 'splitter'],
    parTime: 64,
    timeLimit: 155,
    extraMoveAllowance: 18,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 9,
    threeStarTimeBuffer: 24,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      { row: 2, col: 1, type: 'splitter', solvedRotation: 270, initialRotation: 0 },
      // Top channel (HIGH) -> XOR N
      { row: 1, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 1, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 4, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      // Middle channel (Switch OFF -> LOW) -> XOR S
      { row: 2, col: 2, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: true, solvedOn: false },
      { row: 2, col: 3, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 3, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 3, col: 4, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      // XOR -> AND N
      { row: 2, col: 4, type: 'xor_gate', solvedRotation: 90, initialRotation: 270 },
      { row: 2, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Bottom channel (HIGH) -> AND S
      { row: 4, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 5, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 3, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 5, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      // Final AND -> Destination
      { row: 4, col: 5, type: 'and_gate', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 3, col: 2, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 4, col: 4, type: 'obstacle' },
      { row: 3, col: 6, type: 'obstacle' },
      { row: 5, col: 6, type: 'obstacle' },
      { row: 0, col: 3, type: 'obstacle' },
      { row: 0, col: 1, type: 'corner', rotation: 90 },
      { row: 0, col: 2, type: 'straight', rotation: 0 },
      { row: 1, col: 5, type: 'corner', rotation: 180 },
      { row: 1, col: 6, type: 'straight', rotation: 90 },
      { row: 6, col: 3, type: 'straight', rotation: 90 },
    ],
  },

  // LEVEL 23: CASCADE DELAY — Synchronized multi-capacitor charging (2+2 ticks vs 4 ticks)
  {
    id: 23,
    name: 'CASCADE DELAY',
    sectorId: 7,
    difficulty: 'EXPERT',
    subtitle: 'Synchronize dual sequential Capacitors against a heavy 4-tick buffer into AND.',
    introducedMechanics: ['capacitor', 'and_gate'],
    parTime: 60,
    timeLimit: 145,
    extraMoveAllowance: 17,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 8,
    threeStarTimeBuffer: 24,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper Cascade: Cap(2) -> Cap(2) -> AND N (discharges Tick 4)
      { row: 2, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 1, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 270 },
      { row: 1, col: 2, type: 'capacitor', solvedRotation: 90, initialRotation: 270, properties: { chargeThreshold: 2 } },
      { row: 1, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 4, type: 'capacitor', solvedRotation: 90, initialRotation: 0, properties: { chargeThreshold: 2 } },
      { row: 1, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Lower Heavy Buffer: Cap(4) -> AND S (discharges Tick 4)
      { row: 4, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 5, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 3, type: 'capacitor', solvedRotation: 90, initialRotation: 270, properties: { chargeThreshold: 4 } },
      { row: 5, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      { row: 4, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Convergence
      { row: 3, col: 5, type: 'and_gate', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 2, type: 'obstacle' },
      { row: 2, col: 2, type: 'obstacle' },
      { row: 0, col: 4, type: 'obstacle' },
      { row: 2, col: 4, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 2, col: 6, type: 'obstacle' },
      { row: 4, col: 6, type: 'obstacle' },
      { row: 2, col: 3, type: 'straight', rotation: 90 },
      { row: 4, col: 2, type: 'corner', rotation: 90 },
      { row: 4, col: 4, type: 'corner', rotation: 0 },
    ],
  },

  // LEVEL 24: LOGIC LABYRINTH — Diode + Dual Inverters + AND + XOR
  {
    id: 24,
    name: 'LOGIC LABYRINTH',
    sectorId: 7,
    difficulty: 'EXPERT',
    subtitle: 'Cascade Diode and Inverted paths through AND, then balance XOR with driven LOW.',
    introducedMechanics: ['diode', 'inverter', 'and_gate', 'xor_gate'],
    parTime: 72,
    timeLimit: 165,
    extraMoveAllowance: 19,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 9,
    threeStarTimeBuffer: 25,
    path: [
      { row: 1, col: 0, type: 'source', solvedRotation: 90 },
      { row: 1, col: 1, type: 'splitter', solvedRotation: 0, initialRotation: 90 },
      // Rail 1: Diode -> AND N (HIGH)
      { row: 1, col: 2, type: 'diode', solvedRotation: 90, initialRotation: 270 },
      { row: 1, col: 3, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 4, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      // Vertical stem to Splitter #2
      { row: 2, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 270, initialRotation: 0 },
      // Rail 2: Switch OFF (LOW) -> Inverter #1 (HIGH) -> AND S
      { row: 3, col: 2, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: true, solvedOn: false },
      { row: 3, col: 3, type: 'inverter', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 4, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      // Stage 1: AND (HIGH) -> XOR N
      { row: 2, col: 4, type: 'and_gate', solvedRotation: 90, initialRotation: 270 },
      { row: 2, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 5, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      // Rail 3: HIGH -> Inverter #2 (LOW) -> XOR S
      { row: 4, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 2, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 3, type: 'inverter', solvedRotation: 90, initialRotation: 270 },
      { row: 5, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      // Stage 2: XOR (HIGH ^ LOW = HIGH) -> Destination
      { row: 4, col: 5, type: 'xor_gate', solvedRotation: 90, initialRotation: 0 },
      { row: 4, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 2, col: 2, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 4, col: 4, type: 'obstacle' },
      { row: 3, col: 6, type: 'obstacle' },
      { row: 5, col: 6, type: 'obstacle' },
      { row: 0, col: 2, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 0, col: 3, type: 'straight', rotation: 90 },
      { row: 0, col: 4, type: 'corner', rotation: 180 },
      { row: 2, col: 6, type: 'straight', rotation: 0 },
    ],
  },

  // LEVEL 25: CRITICAL MASS — Sector 07 Boss (Dual Capacitors + Diode + Dual Inverters + AND + XOR)
  {
    id: 25,
    name: 'CRITICAL MASS',
    sectorId: 7,
    difficulty: 'EXPERT',
    subtitle: 'Sector 07 finale: charge both Capacitors and invert Rail 3 to satisfy AND then XOR.',
    introducedMechanics: ['splitter', 'diode', 'inverter', 'capacitor', 'and_gate', 'xor_gate'],
    parTime: 78,
    timeLimit: 170,
    extraMoveAllowance: 20,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 10,
    threeStarTimeBuffer: 25,
    path: [
      { row: 1, col: 0, type: 'source', solvedRotation: 90 },
      { row: 1, col: 1, type: 'splitter', solvedRotation: 0, initialRotation: 90 },
      // Rail 1: Capacitor #1 (2) -> Diode -> AND N
      { row: 1, col: 2, type: 'capacitor', solvedRotation: 90, initialRotation: 270, properties: { chargeThreshold: 2 } },
      { row: 1, col: 3, type: 'diode', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 4, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      // Vertical stem to Splitter #2
      { row: 2, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 270, initialRotation: 90 },
      // Rail 2: Switch OFF (LOW) -> Inverter #1 (HIGH) -> AND S
      { row: 3, col: 2, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: true, solvedOn: false },
      { row: 3, col: 3, type: 'inverter', solvedRotation: 90, initialRotation: 270 },
      { row: 3, col: 4, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      // Stage 1: AND -> Capacitor #2 (2) -> XOR N (HIGH at Tick 4)
      { row: 2, col: 4, type: 'and_gate', solvedRotation: 90, initialRotation: 270 },
      { row: 2, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 0 },
      { row: 3, col: 5, type: 'capacitor', solvedRotation: 180, initialRotation: 0, properties: { chargeThreshold: 2 } },
      // Rail 3: Switch ON (HIGH) -> Inverter #2 (LOW) -> XOR S
      { row: 4, col: 1, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 180 },
      { row: 5, col: 2, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: false, solvedOn: true },
      { row: 5, col: 3, type: 'inverter', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 4, type: 'straight', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 90 },
      // Stage 2: XOR (HIGH ^ LOW = HIGH) -> Destination
      { row: 4, col: 5, type: 'xor_gate', solvedRotation: 90, initialRotation: 270 },
      { row: 4, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 2, col: 2, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 4, col: 4, type: 'obstacle' },
      { row: 3, col: 6, type: 'obstacle' },
      { row: 5, col: 6, type: 'obstacle' },
      { row: 0, col: 2, type: 'obstacle' },
      { row: 0, col: 4, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 0, col: 3, type: 'straight', rotation: 0 },
      { row: 1, col: 5, type: 'corner', rotation: 180 },
      { row: 2, col: 6, type: 'straight', rotation: 90 },
      { row: 6, col: 4, type: 'corner', rotation: 0 },
    ],
  },

  // =========================================================================
  // SECTOR 08 — SINGULARITY (Levels 26–30)
  // =========================================================================

  // LEVEL 26: EVENT HORIZON — Triple Teleporter Relay (A, B, C) + Four Mandatory Diodes
  {
    id: 26,
    name: 'EVENT HORIZON',
    sectorId: 8,
    difficulty: 'EXPERT',
    subtitle: 'Thread one-way Diode relays across four sealed vaults via Teleporters A, B, and C.',
    introducedMechanics: ['teleporter', 'diode'],
    parTime: 68,
    timeLimit: 155,
    extraMoveAllowance: 18,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 9,
    threeStarTimeBuffer: 24,
    path: [
      // Chamber 1 (West) -> Portal A
      { row: 0, col: 0, type: 'source', solvedRotation: 180 },
      { row: 1, col: 0, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 2, col: 0, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 3, col: 0, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 3, col: 1, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'A' } },
      // Chamber 2 (Center Upper) -> Portal B
      { row: 0, col: 3, type: 'teleporter', solvedRotation: 180, initialRotation: 0, properties: { pairId: 'A' } },
      { row: 1, col: 3, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 2, col: 3, type: 'teleporter', solvedRotation: 0, initialRotation: 180, properties: { pairId: 'B' } },
      // Chamber 3 (East Upper) -> Portal C
      { row: 0, col: 5, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'B' } },
      { row: 0, col: 6, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 1, col: 6, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 2, col: 6, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 2, col: 5, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'C' } },
      // Chamber 4 (East Lower) -> Destination
      { row: 4, col: 5, type: 'teleporter', solvedRotation: 180, initialRotation: 0, properties: { pairId: 'C' } },
      { row: 5, col: 5, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 6, col: 5, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 6, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      // Wall 1 (col 2)
      { row: 0, col: 2, type: 'obstacle' },
      { row: 1, col: 2, type: 'obstacle' },
      { row: 2, col: 2, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 5, col: 2, type: 'obstacle' },
      { row: 6, col: 2, type: 'obstacle' },
      // Wall 2 (col 4)
      { row: 0, col: 4, type: 'obstacle' },
      { row: 1, col: 4, type: 'obstacle' },
      { row: 2, col: 4, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 4, col: 4, type: 'obstacle' },
      { row: 5, col: 4, type: 'obstacle' },
      { row: 6, col: 4, type: 'obstacle' },
      // East horizontal divider (row 3) + Center divider
      { row: 3, col: 5, type: 'obstacle' },
      { row: 3, col: 6, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      // Light decoys
      { row: 0, col: 1, type: 'corner', rotation: 180 },
      { row: 1, col: 1, type: 'straight', rotation: 90 },
      { row: 5, col: 0, type: 'straight', rotation: 0 },
      { row: 5, col: 3, type: 'straight', rotation: 0 },
      { row: 4, col: 6, type: 'corner', rotation: 180 },
    ],
  },

  // LEVEL 27: PARADOX LOOP — Feedback Routing & Oscillation Suppression
  {
    id: 27,
    name: 'PARADOX LOOP',
    sectorId: 8,
    difficulty: 'EXPERT',
    subtitle: 'Reverse the upper Diode to block inverter feedback oscillation, then power AND.',
    introducedMechanics: ['inverter', 'diode', 'capacitor', 'and_gate'],
    parTime: 58,
    timeLimit: 140,
    extraMoveAllowance: 16,
    threeStarMoveBuffer: 3,
    twoStarMoveBuffer: 8,
    threeStarTimeBuffer: 22,
    path: [
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'switch', solvedRotation: 90, initialRotation: 90, initialOn: true, solvedOn: false },
      { row: 3, col: 2, type: 'splitter', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 3, type: 'inverter', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 4, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Locked feedback junction & corner; rotatable isolation Diode at (2,3) MUST point E (90) to block oscillation!
      { row: 2, col: 4, type: 'splitter', solvedRotation: 0, initialRotation: 0, properties: { locked: true } },
      { row: 2, col: 3, type: 'diode', solvedRotation: 90, initialRotation: 270 },
      { row: 2, col: 2, type: 'corner', solvedRotation: 90, initialRotation: 90, properties: { locked: true } },
      // Upper forward feed -> AND N
      { row: 2, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      // Lower delayed feed -> Capacitor -> AND S
      { row: 4, col: 4, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 4, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 5, type: 'capacitor', solvedRotation: 0, initialRotation: 180, properties: { chargeThreshold: 2 } },
      // Convergence
      { row: 3, col: 5, type: 'and_gate', solvedRotation: 90, initialRotation: 0 },
      { row: 3, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 3, type: 'obstacle' },
      { row: 1, col: 3, type: 'obstacle' },
      { row: 2, col: 1, type: 'obstacle' },
      { row: 4, col: 1, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 2, col: 6, type: 'obstacle' },
      { row: 4, col: 6, type: 'obstacle' },
      { row: 1, col: 1, type: 'corner', rotation: 90 },
      { row: 1, col: 2, type: 'straight', rotation: 90 },
      { row: 1, col: 4, type: 'straight', rotation: 0 },
      { row: 5, col: 2, type: 'corner', rotation: 0 },
      { row: 5, col: 3, type: 'straight', rotation: 90 },
    ],
  },

  // LEVEL 28: NEURAL CASCADE — Multi-stage Quantum Logic Cascade (Teleporters + Inverters + Cap + XOR -> AND)
  {
    id: 28,
    name: 'NEURAL CASCADE',
    sectorId: 8,
    difficulty: 'EXPERT',
    subtitle: 'Teleport inverted LOW and charged HIGH into a two-stage XOR-to-AND neural cascade.',
    introducedMechanics: ['teleporter', 'inverter', 'capacitor', 'xor_gate', 'and_gate'],
    parTime: 78,
    timeLimit: 170,
    extraMoveAllowance: 20,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 10,
    threeStarTimeBuffer: 25,
    path: [
      // West Stage 1
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper West: Inverter #1 (HIGH -> LOW) -> Portal A
      { row: 2, col: 1, type: 'inverter', solvedRotation: 0, initialRotation: 180 },
      { row: 1, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 2, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'A' } },
      // Lower West: Capacitor (2) -> Portal B (HIGH at Tick 2)
      { row: 4, col: 1, type: 'capacitor', solvedRotation: 180, initialRotation: 0, properties: { chargeThreshold: 2 } },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 2, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'B' } },
      // East Stage 2 & 3: Portal A (LOW) splits to XOR N and Inverter #2 -> Diode -> AND S
      { row: 0, col: 4, type: 'teleporter', solvedRotation: 180, initialRotation: 0, properties: { pairId: 'A' } },
      { row: 1, col: 4, type: 'splitter', solvedRotation: 270, initialRotation: 180 },
      { row: 1, col: 5, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 2, col: 4, type: 'inverter', solvedRotation: 180, initialRotation: 0 },
      { row: 3, col: 4, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 4, col: 4, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 4, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 6, col: 4, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 6, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      // Portal B (HIGH) -> XOR S
      { row: 3, col: 5, type: 'teleporter', solvedRotation: 0, initialRotation: 180, properties: { pairId: 'B' } },
      // XOR (LOW ^ HIGH = HIGH) -> AND N
      { row: 2, col: 5, type: 'xor_gate', solvedRotation: 90, initialRotation: 270 },
      { row: 2, col: 6, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 6, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 4, col: 6, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 5, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      // Final AND -> Destination
      { row: 5, col: 5, type: 'and_gate', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      { row: 0, col: 3, type: 'obstacle' },
      { row: 1, col: 3, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 5, col: 3, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 6, col: 6, type: 'obstacle' },
      { row: 0, col: 1, type: 'corner', rotation: 90 },
      { row: 2, col: 2, type: 'straight', rotation: 0 },
      { row: 4, col: 2, type: 'corner', rotation: 180 },
      { row: 0, col: 5, type: 'straight', rotation: 90 },
      { row: 1, col: 6, type: 'corner', rotation: 180 },
    ],
  },

  // LEVEL 29: OMEGA CONDUIT — All 7 Advanced Mechanics + Dual Gated Destinations (XOR + AND)
  {
    id: 29,
    name: 'OMEGA CONDUIT',
    sectorId: 8,
    difficulty: 'EXPERT',
    subtitle: 'Power both gated cores using every logic tile: Splitters, Diodes, Inverters, Caps, Portals, AND & XOR.',
    introducedMechanics: ['splitter', 'diode', 'inverter', 'and_gate', 'xor_gate', 'teleporter', 'capacitor'],
    parTime: 82,
    timeLimit: 180,
    extraMoveAllowance: 21,
    threeStarMoveBuffer: 4,
    twoStarMoveBuffer: 10,
    threeStarTimeBuffer: 25,
    path: [
      // West Chamber
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper West: Cap #1 (2) -> Portal A (HIGH at Tick 2)
      { row: 2, col: 1, type: 'capacitor', solvedRotation: 0, initialRotation: 180, properties: { chargeThreshold: 2 } },
      { row: 1, col: 1, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      { row: 1, col: 2, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'A' } },
      // Lower West: Switch OFF (LOW) -> Portal B (LOW)
      { row: 4, col: 1, type: 'switch', solvedRotation: 0, initialRotation: 0, initialOn: true, solvedOn: false },
      { row: 5, col: 1, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 5, col: 2, type: 'teleporter', solvedRotation: 270, initialRotation: 90, properties: { pairId: 'B' } },
      // East Chamber: Portal A (HIGH) -> Splitter #2 -> XOR W & Diode -> Cap #2 (2) -> AND W
      { row: 0, col: 4, type: 'teleporter', solvedRotation: 180, initialRotation: 0, properties: { pairId: 'A' } },
      { row: 1, col: 4, type: 'splitter', solvedRotation: 270, initialRotation: 180 },
      { row: 2, col: 4, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 3, col: 4, type: 'capacitor', solvedRotation: 180, initialRotation: 0, properties: { chargeThreshold: 2 } },
      { row: 4, col: 4, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 5, col: 4, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      // Portal B (LOW) -> Splitter #3 -> XOR E (LOW) & Inverter (HIGH) -> AND E
      { row: 3, col: 5, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'B' } },
      { row: 3, col: 6, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      { row: 2, col: 6, type: 'straight', solvedRotation: 0, initialRotation: 90 },
      { row: 1, col: 6, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 4, col: 6, type: 'inverter', solvedRotation: 180, initialRotation: 0 },
      { row: 5, col: 6, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      // Core 1: XOR -> Dest #1
      { row: 1, col: 5, type: 'xor_gate', solvedRotation: 0, initialRotation: 180 },
      { row: 0, col: 5, type: 'destination', solvedRotation: 180 },
      // Core 2: AND -> Dest #2
      { row: 5, col: 5, type: 'and_gate', solvedRotation: 180, initialRotation: 0 },
      { row: 6, col: 5, type: 'destination', solvedRotation: 0 },
    ],
    extras: [
      { row: 0, col: 3, type: 'obstacle' },
      { row: 1, col: 3, type: 'obstacle' },
      { row: 2, col: 3, type: 'obstacle' },
      { row: 3, col: 3, type: 'obstacle' },
      { row: 4, col: 3, type: 'obstacle' },
      { row: 5, col: 3, type: 'obstacle' },
      { row: 6, col: 3, type: 'obstacle' },
      { row: 0, col: 6, type: 'obstacle' },
      { row: 6, col: 6, type: 'obstacle' },
      { row: 0, col: 1, type: 'corner', rotation: 90 },
      { row: 2, col: 2, type: 'straight', rotation: 0 },
      { row: 4, col: 2, type: 'straight', rotation: 90 },
      { row: 6, col: 1, type: 'corner', rotation: 0 },
      { row: 2, col: 5, type: 'corner', rotation: 90 },
      { row: 4, col: 5, type: 'corner', rotation: 270 },
    ],
  },

  // LEVEL 30: SINGULARITY — Final Campaign Boss (4 Portal Pairs A/B/C/D + All 7 Advanced Mechanics)
  {
    id: 30,
    name: 'SINGULARITY',
    sectorId: 8,
    difficulty: 'EXPERT',
    subtitle: 'Campaign finale: orchestrate four quantum portal channels and all logic gates to breach the Singularity.',
    introducedMechanics: ['teleporter', 'splitter', 'diode', 'inverter', 'capacitor', 'xor_gate', 'and_gate'],
    parTime: 95,
    timeLimit: 200,
    extraMoveAllowance: 24,
    threeStarMoveBuffer: 5,
    twoStarMoveBuffer: 11,
    threeStarTimeBuffer: 28,
    path: [
      // Chamber 1 (West)
      { row: 3, col: 0, type: 'source', solvedRotation: 90 },
      { row: 3, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      // Upper West: Cap #1 (2) -> Portal A (HIGH at Tick 2)
      { row: 2, col: 1, type: 'capacitor', solvedRotation: 0, initialRotation: 180, properties: { chargeThreshold: 2 } },
      { row: 1, col: 1, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 1, col: 0, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'A' } },
      // Lower West: Switch OFF (LOW) -> Splitter #2 -> Portal B (LOW) & Portal D (LOW)
      { row: 4, col: 1, type: 'switch', solvedRotation: 0, initialRotation: 0, initialOn: true, solvedOn: false },
      { row: 5, col: 1, type: 'splitter', solvedRotation: 90, initialRotation: 0 },
      { row: 5, col: 0, type: 'teleporter', solvedRotation: 90, initialRotation: 270, properties: { pairId: 'B' } },
      { row: 6, col: 1, type: 'teleporter', solvedRotation: 0, initialRotation: 180, properties: { pairId: 'D' } },
      // Chamber 2 (Center Upper): Portal A -> Diode #1 -> Portal C (HIGH at Tick 2)
      { row: 0, col: 3, type: 'teleporter', solvedRotation: 180, initialRotation: 0, properties: { pairId: 'A' } },
      { row: 1, col: 3, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 2, col: 3, type: 'teleporter', solvedRotation: 0, initialRotation: 180, properties: { pairId: 'C' } },
      // Chamber 2 (Center Lower): Portal D (LOW) -> Inverter (HIGH) -> Breach Diode #3 -> AND S
      { row: 4, col: 3, type: 'teleporter', solvedRotation: 180, initialRotation: 0, properties: { pairId: 'D' } },
      { row: 5, col: 3, type: 'inverter', solvedRotation: 180, initialRotation: 0 },
      { row: 6, col: 3, type: 'corner', solvedRotation: 0, initialRotation: 270 },
      { row: 6, col: 4, type: 'diode', solvedRotation: 90, initialRotation: 270 },
      { row: 6, col: 5, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      // Chamber 3 (East): Portal C -> Diode #2 -> XOR N (HIGH); Portal B -> XOR S (LOW)
      { row: 0, col: 5, type: 'teleporter', solvedRotation: 180, initialRotation: 0, properties: { pairId: 'C' } },
      { row: 1, col: 5, type: 'diode', solvedRotation: 180, initialRotation: 0 },
      { row: 3, col: 5, type: 'teleporter', solvedRotation: 0, initialRotation: 180, properties: { pairId: 'B' } },
      // XOR (HIGH ^ LOW = HIGH) -> Cap #2 (3) -> AND N (HIGH at Tick 5)
      { row: 2, col: 5, type: 'xor_gate', solvedRotation: 90, initialRotation: 270 },
      { row: 2, col: 6, type: 'corner', solvedRotation: 180, initialRotation: 90 },
      { row: 3, col: 6, type: 'capacitor', solvedRotation: 180, initialRotation: 0, properties: { chargeThreshold: 3 } },
      { row: 4, col: 6, type: 'corner', solvedRotation: 270, initialRotation: 180 },
      { row: 4, col: 5, type: 'corner', solvedRotation: 90, initialRotation: 0 },
      // Singularity Final Lock: AND (HIGH & HIGH = HIGH) -> Destination
      { row: 5, col: 5, type: 'and_gate', solvedRotation: 90, initialRotation: 270 },
      { row: 5, col: 6, type: 'destination', solvedRotation: 270 },
    ],
    extras: [
      // Wall 1 (col 2 completely sealed)
      { row: 0, col: 2, type: 'obstacle' },
      { row: 1, col: 2, type: 'obstacle' },
      { row: 2, col: 2, type: 'obstacle' },
      { row: 3, col: 2, type: 'obstacle' },
      { row: 4, col: 2, type: 'obstacle' },
      { row: 5, col: 2, type: 'obstacle' },
      { row: 6, col: 2, type: 'obstacle' },
      // Wall 2 (col 4 rows 0..5 sealed; row 6 guarded by Diode #3)
      { row: 0, col: 4, type: 'obstacle' },
      { row: 1, col: 4, type: 'obstacle' },
      { row: 2, col: 4, type: 'obstacle' },
      { row: 3, col: 4, type: 'obstacle' },
      { row: 4, col: 4, type: 'obstacle' },
      { row: 5, col: 4, type: 'obstacle' },
      // Center divider & East corner seal
      { row: 3, col: 3, type: 'obstacle' },
      { row: 6, col: 6, type: 'obstacle' },
      // Clean decorative decoys
      { row: 0, col: 0, type: 'corner', rotation: 90 },
      { row: 0, col: 1, type: 'straight', rotation: 90 },
      { row: 2, col: 0, type: 'straight', rotation: 0 },
      { row: 4, col: 0, type: 'straight', rotation: 90 },
      { row: 0, col: 6, type: 'corner', rotation: 180 },
      { row: 1, col: 6, type: 'straight', rotation: 0 },
    ],
  },
];

export const LEVELS: LevelConfig[] = LEVEL_DRAFTS.map(buildLevel);

export function getLevelById(id: number): LevelConfig | undefined {
  return LEVELS.find((lvl) => lvl.id === id);
}

export function getLevelsBySector(sectorId: SectorId): LevelConfig[] {
  return LEVELS.filter((lvl) => lvl.sectorId === sectorId);
}
