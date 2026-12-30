import {
  evaluateCircuit,
  GRID_SIZE,
  isInteractiveTile,
  minClicksToMatch,
  normalizeRotation,
} from './circuit';
import type {
  CustomPuzzleRecord,
  LevelConfig,
  Rotation,
  SolutionStep,
  TeleporterChannel,
  TileBlueprint,
  TileProperties,
  TileState,
  TileType,
} from './types';

export const FORGE_STORAGE_KEY = 'gridbreak_forge_v1';
export const FORGE_CODE_PREFIX = 'GBF1:';
export const MAX_IMPORT_CODE_LENGTH = 8192;
export const MAX_HISTORY_STEPS = 50;
export const MAX_PUZZLE_NAME_LENGTH = 40;

export const ALL_FORGE_TILE_TYPES: TileType[] = [
  'empty',
  'straight',
  'corner',
  'source',
  'destination',
  'obstacle',
  'switch',
  'splitter',
  'diode',
  'inverter',
  'and_gate',
  'xor_gate',
  'teleporter',
  'capacitor',
];

const VALID_TILE_SET = new Set<TileType>(ALL_FORGE_TILE_TYPES);
const VALID_PORTAL_CHANNELS = new Set<TeleporterChannel>(['A', 'B', 'C', 'D']);

// Compact single-char codes for shareable GBF1 serialization
const TYPE_TO_CODE: Record<TileType, string> = {
  empty: '.',
  straight: 's',
  corner: 'c',
  source: 'S',
  destination: 'D',
  obstacle: 'O',
  switch: 'w',
  splitter: 'p',
  diode: 'd',
  inverter: 'i',
  and_gate: 'a',
  xor_gate: 'x',
  teleporter: 't',
  capacitor: 'k',
};

const CODE_TO_TYPE: Record<string, TileType> = Object.fromEntries(
  Object.entries(TYPE_TO_CODE).map(([k, v]) => [v, k as TileType])
) as Record<string, TileType>;

// ==================== GRID & EDITING HELPERS ====================

export function createEmptyGrid(): TileBlueprint[][] {
  return Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => ({
      type: 'empty' as TileType,
      rotation: 0 as Rotation,
    }))
  );
}

export function cloneGrid(grid: TileBlueprint[][]): TileBlueprint[][] {
  return grid.map((row) =>
    row.map((cell) => ({
      type: cell.type,
      rotation: normalizeRotation(cell.rotation),
      isOn: cell.type === 'switch' ? Boolean(cell.isOn) : undefined,
      properties: cell.properties ? { ...cell.properties } : undefined,
    }))
  );
}

function samePropertyBag(
  a: TileState['properties'] | undefined,
  b: TileBlueprint['properties'] | undefined
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a) as Array<keyof NonNullable<TileState['properties']>>;
  if (keys.length !== Object.keys(b).length) return false;
  for (const k of keys) if (a[k] !== b[k]) return false;
  return true;
}

/**
 * Converts a blueprint grid to tile states. With `previous`, a cell whose content is unchanged keeps the
 * previous state object, so an edit re-creates only the changed cells and the editor re-renders only those.
 * Reuse requires identical visualRotation too, because a previous state may carry a visual spin.
 */
export function gridToTileStates(grid: TileBlueprint[][], previous?: TileState[][]): TileState[][] {
  return grid.map((row, r) =>
    row.map((cell, c) => {
      const rotation = normalizeRotation(cell.rotation);
      const isOn = cell.type === 'switch' ? Boolean(cell.isOn) : undefined;
      const prev = previous?.[r]?.[c];
      if (
        prev &&
        prev.type === cell.type &&
        prev.rotation === rotation &&
        prev.visualRotation === rotation &&
        prev.isOn === isOn &&
        samePropertyBag(prev.properties, cell.properties)
      ) {
        return prev;
      }
      return {
        row: r,
        col: c,
        type: cell.type,
        rotation,
        visualRotation: rotation,
        isOn,
        properties: cell.properties ? { ...cell.properties } : undefined,
      };
    })
  );
}

export function tileStatesToGrid(board: TileState[][]): TileBlueprint[][] {
  return board.map((row) =>
    row.map((cell) => ({
      type: cell.type,
      rotation: normalizeRotation(cell.rotation),
      isOn: cell.type === 'switch' ? Boolean(cell.isOn) : undefined,
      properties: cell.properties ? { ...cell.properties } : undefined,
    }))
  );
}

export function sanitizeTileBlueprint(raw: Partial<TileBlueprint> | null | undefined): TileBlueprint | null {
  if (!raw || typeof raw !== 'object' || typeof raw.type !== 'string') {
    return null;
  }
  if (!VALID_TILE_SET.has(raw.type as TileType)) {
    return null;
  }
  const type = raw.type as TileType;
  const rotation =
    raw.rotation === 0 || raw.rotation === 90 || raw.rotation === 180 || raw.rotation === 270
      ? raw.rotation
      : 0;

  let properties: TileProperties | undefined;
  if (raw.properties && typeof raw.properties === 'object') {
    const clean: TileProperties = {};
    if (type === 'teleporter') {
      const pair = typeof raw.properties.pairId === 'string' ? raw.properties.pairId.toUpperCase() : 'A';
      clean.pairId = VALID_PORTAL_CHANNELS.has(pair as TeleporterChannel)
        ? (pair as TeleporterChannel)
        : 'A';
    }
    if (type === 'capacitor') {
      const rawThresh = raw.properties.chargeThreshold;
      const thresh =
        typeof rawThresh === 'number' && Number.isInteger(rawThresh) && rawThresh >= 1 && rawThresh <= 4
          ? rawThresh
          : 2;
      clean.chargeThreshold = thresh;
    }
    if (type === 'splitter') {
      clean.splitterVariant = raw.properties.splitterVariant === 'cross' ? 'cross' : 't_junction';
    }
    if (raw.properties.locked === true && type !== 'empty' && type !== 'obstacle' && type !== 'source' && type !== 'destination') {
      clean.locked = true;
    }
    if (Object.keys(clean).length > 0) {
      properties = clean;
    }
  } else {
    if (type === 'teleporter') properties = { pairId: 'A' };
    if (type === 'capacitor') properties = { chargeThreshold: 2 };
    if (type === 'splitter') properties = { splitterVariant: 't_junction' };
  }

  return {
    type,
    rotation,
    isOn: type === 'switch' ? Boolean(raw.isOn) : undefined,
    properties,
  };
}

export function setCellInGrid(
  grid: TileBlueprint[][],
  row: number,
  col: number,
  blueprint: TileBlueprint
): TileBlueprint[][] {
  if (row < 0 || row >= GRID_SIZE || col < 0 || col >= GRID_SIZE) {
    return grid;
  }
  const clean = sanitizeTileBlueprint(blueprint) ?? { type: 'empty' as TileType, rotation: 0 as Rotation };
  const next = cloneGrid(grid);
  next[row][col] = clean;
  return next;
}

export function rotateCellInGrid(
  grid: TileBlueprint[][],
  row: number,
  col: number
): TileBlueprint[][] {
  const cell = grid[row]?.[col];
  if (!cell || cell.type === 'empty' || cell.type === 'obstacle') {
    return grid;
  }
  const next = cloneGrid(grid);
  next[row][col].rotation = normalizeRotation(next[row][col].rotation + 90);
  return next;
}

export function eraseCellInGrid(
  grid: TileBlueprint[][],
  row: number,
  col: number
): TileBlueprint[][] {
  return setCellInGrid(grid, row, col, { type: 'empty', rotation: 0 });
}

// ==================== UNDO / REDO HISTORY ====================

export interface ForgeHistory {
  past: TileBlueprint[][][];
  present: TileBlueprint[][];
  future: TileBlueprint[][][];
}

export function createForgeHistory(initialGrid: TileBlueprint[][] = createEmptyGrid()): ForgeHistory {
  return {
    past: [],
    present: cloneGrid(initialGrid),
    future: [],
  };
}

export function pushForgeHistory(history: ForgeHistory, nextGrid: TileBlueprint[][]): ForgeHistory {
  const serializedCurrent = JSON.stringify(history.present);
  const serializedNext = JSON.stringify(nextGrid);
  if (serializedCurrent === serializedNext) {
    return history;
  }
  const nextPast = [...history.past, cloneGrid(history.present)];
  if (nextPast.length > MAX_HISTORY_STEPS) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    present: cloneGrid(nextGrid),
    future: [],
  };
}

export function undoForgeHistory(history: ForgeHistory): ForgeHistory {
  if (history.past.length === 0) {
    return history;
  }
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: cloneGrid(previous),
    future: [cloneGrid(history.present), ...history.future].slice(0, MAX_HISTORY_STEPS),
  };
}

export function redoForgeHistory(history: ForgeHistory): ForgeHistory {
  if (history.future.length === 0) {
    return history;
  }
  const next = history.future[0];
  return {
    past: [...history.past, cloneGrid(history.present)].slice(-MAX_HISTORY_STEPS),
    present: cloneGrid(next),
    future: history.future.slice(1),
  };
}

// ==================== PUZZLE VALIDATION & AUTO-SCRAMBLE ====================

export interface ForgeValidationResult {
  valid: boolean;
  structuralValid: boolean;
  hasVerifiedSolution: boolean;
  errors: string[];
  warnings: string[];
  sourceCount: number;
  destCount: number;
  parMoves: number;
}

export function gridsShareStructure(a: TileBlueprint[][], b: TileBlueprint[][]): boolean {
  if (a.length !== GRID_SIZE || b.length !== GRID_SIZE) return false;
  for (let r = 0; r < GRID_SIZE; r++) {
    if (a[r].length !== GRID_SIZE || b[r].length !== GRID_SIZE) return false;
    for (let c = 0; c < GRID_SIZE; c++) {
      const ca = a[r][c];
      const cb = b[r][c];
      if (ca.type !== cb.type) return false;
      if (JSON.stringify(ca.properties ?? {}) !== JSON.stringify(cb.properties ?? {})) {
        return false;
      }
      // Locked or fixed tiles must have identical rotation
      if (!isInteractiveTile(ca) && normalizeRotation(ca.rotation) !== normalizeRotation(cb.rotation)) {
        return false;
      }
    }
  }
  return true;
}

export function computeParMovesBetween(
  initialGrid: TileBlueprint[][],
  solutionGrid: TileBlueprint[][]
): number {
  let total = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const initCell = initialGrid[r][c];
      const solCell = solutionGrid[r][c];
      if (!isInteractiveTile(initCell)) continue;
      total += minClicksToMatch(initCell, {
        row: r,
        col: c,
        rotation: normalizeRotation(solCell.rotation),
        isOn: solCell.isOn,
      });
    }
  }
  return total;
}

/**
 * Validates a custom puzzle strictly against the real Phase 03B engine.
 * Requires >=1 source, >=1 destination, valid teleporter pairs, valid capacitors,
 * stable non-oscillating topology, and a verified winning solution.
 */
export function validateCustomPuzzle(
  initialGrid: TileBlueprint[][],
  solutionGrid: TileBlueprint[][] | null
): ForgeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Array.isArray(initialGrid) || initialGrid.length !== GRID_SIZE) {
    return {
      valid: false,
      structuralValid: false,
      hasVerifiedSolution: false,
      errors: ['Board must be 7×7.'],
      warnings,
      sourceCount: 0,
      destCount: 0,
      parMoves: 0,
    };
  }

  let sourceCount = 0;
  let destCount = 0;
  const portalCounts = new Map<string, number>();

  for (let r = 0; r < GRID_SIZE; r++) {
    if (!Array.isArray(initialGrid[r]) || initialGrid[r].length !== GRID_SIZE) {
      errors.push(`Row ${r + 1} must contain 7 tiles.`);
      continue;
    }
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = initialGrid[r][c];
      if (!cell || !VALID_TILE_SET.has(cell.type)) {
        errors.push(`Invalid tile at (${r + 1}, ${c + 1}).`);
        continue;
      }
      if (cell.type === 'source') sourceCount++;
      if (cell.type === 'destination') destCount++;
      if (cell.type === 'teleporter') {
        const pairId = (cell.properties?.pairId ?? 'A').toUpperCase();
        if (!VALID_PORTAL_CHANNELS.has(pairId as TeleporterChannel)) {
          errors.push(`Invalid teleporter channel "${pairId}" at (${r + 1}, ${c + 1}).`);
        } else {
          portalCounts.set(pairId, (portalCounts.get(pairId) ?? 0) + 1);
        }
      }
      if (cell.type === 'capacitor') {
        const thresh = cell.properties?.chargeThreshold ?? 2;
        if (!Number.isInteger(thresh) || thresh < 1 || thresh > 4) {
          errors.push(`Capacitor at (${r + 1}, ${c + 1}) must have charge threshold between 1 and 4.`);
        }
      }
    }
  }

  if (sourceCount < 1) {
    errors.push('Place at least one Power Source.');
  }
  if (destCount < 1) {
    errors.push('Place at least one Destination Core.');
  }
  for (const [pairId, count] of portalCounts.entries()) {
    if (count !== 2) {
      errors.push(`Teleporter channel ${pairId} must have exactly 2 paired portals (found ${count}).`);
    }
  }

  const initEval = evaluateCircuit(gridToTileStates(initialGrid));
  if (initEval.circuitStatus === 'invalid_topology') {
    errors.push(initEval.invalidReason ?? 'Invalid circuit topology detected.');
  } else if (initEval.circuitStatus === 'oscillation_fault') {
    errors.push(initEval.invalidReason ?? 'Unintended feedback oscillation detected on initial board.');
  }

  const structuralValid = errors.length === 0;
  let hasVerifiedSolution = false;
  let parMoves = 0;

  if (structuralValid) {
    if (solutionGrid && gridsShareStructure(initialGrid, solutionGrid)) {
      const solEval = evaluateCircuit(gridToTileStates(solutionGrid));
      if (solEval.circuitStatus === 'stable' && solEval.faultyTiles.size === 0 && solEval.isWon) {
        hasVerifiedSolution = true;
        parMoves = computeParMovesBetween(initialGrid, solutionGrid);
        if (initEval.isWon) {
          warnings.push('Initial board is already solved — click Scramble to challenge players.');
        }
      } else {
        errors.push('Saved solution no longer solves the circuit cleanly — re-verify in Test Play.');
      }
    } else if (initEval.isWon) {
      // Creator built a solved circuit in Edit mode — notify them to Scramble or verify
      errors.push('Board is currently solved. Click "Verify & Scramble" to lock the solution and scramble playable tiles.');
    } else {
      errors.push('No verified solution yet. Solve your puzzle in Test Play (or build it solved and click Verify & Scramble).');
    }
  }

  return {
    valid: structuralValid && hasVerifiedSolution && !initEval.isWon,
    structuralValid,
    hasVerifiedSolution,
    errors,
    warnings,
    sourceCount,
    destCount,
    parMoves,
  };
}

/**
 * Given a solved board in Edit mode, locks it as `solutionGrid` and deterministically
 * scrambles interactive tiles into an unsolved playable `initialGrid`.
 */
export function verifyAndScrambleSolvedBoard(
  solvedGrid: TileBlueprint[][]
): { initialGrid: TileBlueprint[][]; solutionGrid: TileBlueprint[][]; parMoves: number } | null {
  const solEval = evaluateCircuit(gridToTileStates(solvedGrid));
  if (solEval.circuitStatus !== 'stable' || solEval.faultyTiles.size > 0 || !solEval.isWon) {
    return null;
  }

  const solutionGrid = cloneGrid(solvedGrid);
  const scrambled = cloneGrid(solvedGrid);
  let changedAny = false;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = scrambled[r][c];
      if (!isInteractiveTile(cell)) continue;
      if (cell.type === 'switch') {
        cell.isOn = !cell.isOn;
        changedAny = true;
      } else if (cell.type === 'straight') {
        cell.rotation = normalizeRotation(cell.rotation + 90);
        changedAny = true;
      } else if (cell.type === 'splitter' && cell.properties?.splitterVariant === 'cross') {
        // Cross splitter is rotation-invariant
        continue;
      } else {
        const offset = ((r + c) % 2 === 0 ? 90 : 180);
        cell.rotation = normalizeRotation(cell.rotation + offset);
        changedAny = true;
      }
    }
  }

  if (!changedAny) {
    return null;
  }

  const initEval = evaluateCircuit(gridToTileStates(scrambled));
  if (initEval.circuitStatus !== 'stable' || initEval.isWon) {
    return null;
  }

  const parMoves = computeParMovesBetween(scrambled, solutionGrid);
  if (parMoves <= 0) {
    return null;
  }

  return { initialGrid: scrambled, solutionGrid, parMoves };
}

// ==================== LEVEL CONFIG ADAPTER ====================

export function customPuzzleToLevelConfig(puzzle: CustomPuzzleRecord): LevelConfig {
  const solutionPath: SolutionStep[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const solCell = puzzle.solutionGrid[r][c];
      if (isInteractiveTile(solCell)) {
        solutionPath.push({
          row: r,
          col: c,
          rotation: normalizeRotation(solCell.rotation),
          isOn: solCell.type === 'switch' ? Boolean(solCell.isOn) : undefined,
        });
      }
    }
  }

  const parMoves = Math.max(1, puzzle.parMoves || computeParMovesBetween(puzzle.grid, puzzle.solutionGrid));
  const maxMoves = Math.max(parMoves + 8, puzzle.maxMoves || parMoves + 16);
  const timeLimit = Math.max(60, puzzle.timeLimit || 150);
  const parTime = Math.round(timeLimit * 0.42);

  return {
    id: 2000,
    name: puzzle.name.toUpperCase(),
    sectorId: 8,
    difficulty: 'HARD',
    subtitle: 'Custom Circuit Forge puzzle — route current to energize every Destination.',
    requiredStars: 0,
    parMoves,
    maxMoves,
    parTime,
    timeLimit,
    starTargets: {
      threeStarMoves: Math.min(maxMoves, parMoves + 3),
      threeStarTime: Math.min(timeLimit, parTime + 22),
      twoStarMoves: Math.min(maxMoves, parMoves + 8),
      twoStarTime: Math.round(timeLimit * 0.8),
    },
    initialGrid: cloneGrid(puzzle.grid),
    solutionPath,
  };
}

// ==================== LOCAL PUZZLE LIBRARY (SEPARATE STORAGE KEY) ====================

export function sanitizePuzzleName(raw: string): string {
  const cleaned = raw.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, MAX_PUZZLE_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : 'Untitled Circuit';
}

export function generateCustomPuzzleId(): string {
  return `cf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function loadCustomPuzzles(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): CustomPuzzleRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(FORGE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const valid: CustomPuzzleRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<CustomPuzzleRecord>;
      if (
        typeof rec.id !== 'string' ||
        !Array.isArray(rec.grid) ||
        rec.grid.length !== GRID_SIZE ||
        !Array.isArray(rec.solutionGrid) ||
        rec.solutionGrid.length !== GRID_SIZE
      ) {
        continue;
      }
      const cleanGrid = rec.grid.map((row) =>
        Array.isArray(row) && row.length === GRID_SIZE
          ? row.map((c) => sanitizeTileBlueprint(c) ?? { type: 'empty' as TileType, rotation: 0 as Rotation })
          : Array.from({ length: GRID_SIZE }, () => ({ type: 'empty' as TileType, rotation: 0 as Rotation }))
      );
      const cleanSol = rec.solutionGrid.map((row) =>
        Array.isArray(row) && row.length === GRID_SIZE
          ? row.map((c) => sanitizeTileBlueprint(c) ?? { type: 'empty' as TileType, rotation: 0 as Rotation })
          : Array.from({ length: GRID_SIZE }, () => ({ type: 'empty' as TileType, rotation: 0 as Rotation }))
      );
      const par = computeParMovesBetween(cleanGrid, cleanSol);
      valid.push({
        id: rec.id,
        name: sanitizePuzzleName(typeof rec.name === 'string' ? rec.name : 'Custom Circuit'),
        createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
        updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date().toISOString(),
        grid: cleanGrid,
        solutionGrid: cleanSol,
        parMoves: typeof rec.parMoves === 'number' && rec.parMoves > 0 ? rec.parMoves : Math.max(1, par),
        maxMoves:
          typeof rec.maxMoves === 'number' && rec.maxMoves >= par + 4
            ? rec.maxMoves
            : Math.max(12, par + 16),
        timeLimit:
          typeof rec.timeLimit === 'number' && rec.timeLimit >= 30 && rec.timeLimit <= 600
            ? rec.timeLimit
            : 150,
      });
    }
    return valid;
  } catch {
    return [];
  }
}

export function persistCustomPuzzles(
  puzzles: CustomPuzzleRecord[],
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(FORGE_STORAGE_KEY, JSON.stringify(puzzles));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function upsertCustomPuzzle(
  puzzles: CustomPuzzleRecord[],
  draft: {
    id?: string | null;
    name: string;
    grid: TileBlueprint[][];
    solutionGrid: TileBlueprint[][];
    maxMoves?: number;
    timeLimit?: number;
  },
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): { puzzles: CustomPuzzleRecord[]; saved: CustomPuzzleRecord; error: string | null } {
  const validation = validateCustomPuzzle(draft.grid, draft.solutionGrid);
  if (!validation.valid) {
    return {
      puzzles,
      saved: null as unknown as CustomPuzzleRecord,
      error: validation.errors[0] ?? 'Puzzle validation failed.',
    };
  }

  const now = new Date().toISOString();
  const existing = draft.id ? puzzles.find((p) => p.id === draft.id) : undefined;
  const parMoves = Math.max(1, validation.parMoves);

  const record: CustomPuzzleRecord = {
    id: existing?.id ?? generateCustomPuzzleId(),
    name: sanitizePuzzleName(draft.name),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    grid: cloneGrid(draft.grid),
    solutionGrid: cloneGrid(draft.solutionGrid),
    parMoves,
    maxMoves: Math.max(parMoves + 6, draft.maxMoves ?? parMoves + 16),
    timeLimit: Math.min(600, Math.max(45, draft.timeLimit ?? 150)),
  };

  const nextPuzzles = existing
    ? puzzles.map((p) => (p.id === existing.id ? record : p))
    : [record, ...puzzles];

  persistCustomPuzzles(nextPuzzles, storage);
  return { puzzles: nextPuzzles, saved: record, error: null };
}

export function renameCustomPuzzle(
  puzzles: CustomPuzzleRecord[],
  id: string,
  newName: string,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): CustomPuzzleRecord[] {
  const cleanName = sanitizePuzzleName(newName);
  const now = new Date().toISOString();
  const next = puzzles.map((p) =>
    p.id === id ? { ...p, name: cleanName, updatedAt: now } : p
  );
  persistCustomPuzzles(next, storage);
  return next;
}

export function duplicateCustomPuzzle(
  puzzles: CustomPuzzleRecord[],
  id: string,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): CustomPuzzleRecord[] {
  const source = puzzles.find((p) => p.id === id);
  if (!source) return puzzles;
  const now = new Date().toISOString();
  const copy: CustomPuzzleRecord = {
    ...source,
    id: generateCustomPuzzleId(),
    name: sanitizePuzzleName(`${source.name} (Copy)`),
    createdAt: now,
    updatedAt: now,
    grid: cloneGrid(source.grid),
    solutionGrid: cloneGrid(source.solutionGrid),
  };
  const next = [copy, ...puzzles];
  persistCustomPuzzles(next, storage);
  return next;
}

export function deleteCustomPuzzle(
  puzzles: CustomPuzzleRecord[],
  id: string,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): CustomPuzzleRecord[] {
  const next = puzzles.filter((p) => p.id !== id);
  persistCustomPuzzles(next, storage);
  return next;
}

// ==================== COMPACT EXPORT / IMPORT SHARE FORMAT ====================

interface CompactPayloadV1 {
  v: 1;
  n: string;
  m: number; // maxMoves
  t: number; // timeLimit
  // Sparse non-empty initial tiles: [row, col, typeCode, rotStep(0..3), switchOn(0|1), propToken?]
  g: Array<[number, number, string, number, number, string?]>;
  // Sparse solution states for interactive tiles: [row, col, rotStep(0..3), switchOn(0|1)]
  s: Array<[number, number, number, number]>;
}

function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(encoded: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) {
    throw new Error('Invalid characters in puzzle code.');
  }
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function encodePropToken(cell: TileBlueprint): string | undefined {
  const parts: string[] = [];
  if (cell.type === 'teleporter') {
    parts.push(`p=${(cell.properties?.pairId ?? 'A').toUpperCase()}`);
  }
  if (cell.type === 'capacitor') {
    parts.push(`c=${cell.properties?.chargeThreshold ?? 2}`);
  }
  if (cell.type === 'splitter' && cell.properties?.splitterVariant === 'cross') {
    parts.push('x=1');
  }
  if (cell.properties?.locked) {
    parts.push('l=1');
  }
  return parts.length > 0 ? parts.join(',') : undefined;
}

function decodePropToken(type: TileType, token: string | undefined): TileProperties | undefined {
  const props: TileProperties = {};
  if (typeof token === 'string' && token.length > 0 && token.length <= 32) {
    for (const part of token.split(',')) {
      const [k, v] = part.split('=');
      if (k === 'p' && type === 'teleporter' && VALID_PORTAL_CHANNELS.has(v as TeleporterChannel)) {
        props.pairId = v as TeleporterChannel;
      } else if (k === 'c' && type === 'capacitor') {
        const n = Number(v);
        if (Number.isInteger(n) && n >= 1 && n <= 4) props.chargeThreshold = n;
      } else if (k === 'x' && type === 'splitter' && v === '1') {
        props.splitterVariant = 'cross';
      } else if (k === 'l' && v === '1') {
        props.locked = true;
      }
    }
  }
  if (type === 'teleporter' && !props.pairId) props.pairId = 'A';
  if (type === 'capacitor' && !props.chargeThreshold) props.chargeThreshold = 2;
  if (type === 'splitter' && !props.splitterVariant) props.splitterVariant = 't_junction';
  return Object.keys(props).length > 0 ? props : undefined;
}

export function exportPuzzleCode(puzzle: {
  name: string;
  grid: TileBlueprint[][];
  solutionGrid: TileBlueprint[][];
  maxMoves: number;
  timeLimit: number;
}): string {
  const g: CompactPayloadV1['g'] = [];
  const s: CompactPayloadV1['s'] = [];

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = puzzle.grid[r][c];
      if (cell.type !== 'empty') {
        const propToken = encodePropToken(cell);
        const entry: [number, number, string, number, number, string?] = [
          r,
          c,
          TYPE_TO_CODE[cell.type],
          normalizeRotation(cell.rotation) / 90,
          cell.isOn ? 1 : 0,
        ];
        if (propToken) entry.push(propToken);
        g.push(entry);
      }

      const solCell = puzzle.solutionGrid[r][c];
      if (isInteractiveTile(solCell)) {
        s.push([r, c, normalizeRotation(solCell.rotation) / 90, solCell.isOn ? 1 : 0]);
      }
    }
  }

  const payload: CompactPayloadV1 = {
    v: 1,
    n: sanitizePuzzleName(puzzle.name),
    m: Math.floor(puzzle.maxMoves),
    t: Math.floor(puzzle.timeLimit),
    g,
    s,
  };

  return `${FORGE_CODE_PREFIX}${encodeBase64Url(JSON.stringify(payload))}`;
}

export function importPuzzleCode(rawInput: string): {
  puzzle: Omit<CustomPuzzleRecord, 'id' | 'createdAt' | 'updatedAt'> | null;
  error: string | null;
} {
  if (typeof rawInput !== 'string') {
    return { puzzle: null, error: 'Puzzle code must be a string.' };
  }
  const trimmed = rawInput.trim();
  if (trimmed.length === 0) {
    return { puzzle: null, error: 'Paste a GBF1 puzzle code to import.' };
  }
  if (trimmed.length > MAX_IMPORT_CODE_LENGTH) {
    return { puzzle: null, error: `Puzzle code exceeds maximum allowed length (${MAX_IMPORT_CODE_LENGTH} chars).` };
  }
  if (!trimmed.startsWith(FORGE_CODE_PREFIX)) {
    return { puzzle: null, error: 'Invalid puzzle code prefix. Expected a GBF1: share code.' };
  }

  try {
    const jsonStr = decodeBase64Url(trimmed.slice(FORGE_CODE_PREFIX.length));
    if (jsonStr.length > MAX_IMPORT_CODE_LENGTH) {
      return { puzzle: null, error: 'Decoded puzzle payload is too large.' };
    }

    const parsed = JSON.parse(jsonStr) as Partial<CompactPayloadV1>;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) {
      return { puzzle: null, error: 'Unsupported or malformed puzzle code version.' };
    }
    if (!Array.isArray(parsed.g) || !Array.isArray(parsed.s)) {
      return { puzzle: null, error: 'Puzzle code is missing grid or solution data.' };
    }
    if (parsed.g.length > GRID_SIZE * GRID_SIZE || parsed.s.length > GRID_SIZE * GRID_SIZE) {
      return { puzzle: null, error: 'Puzzle code contains too many tile entries.' };
    }

    const grid = createEmptyGrid();
    const seen = new Set<string>();

    for (const entry of parsed.g) {
      if (!Array.isArray(entry) || entry.length < 5 || entry.length > 6) {
        return { puzzle: null, error: 'Malformed tile entry in puzzle code.' };
      }
      const [r, c, code, rotStep, onFlag, propToken] = entry;
      if (
        !Number.isInteger(r) ||
        !Number.isInteger(c) ||
        r < 0 ||
        r >= GRID_SIZE ||
        c < 0 ||
        c >= GRID_SIZE
      ) {
        return { puzzle: null, error: 'Tile coordinates out of 7×7 bounds.' };
      }
      const posKey = `${r},${c}`;
      if (seen.has(posKey)) {
        return { puzzle: null, error: 'Duplicate tile coordinates in puzzle code.' };
      }
      seen.add(posKey);

      const type = typeof code === 'string' ? CODE_TO_TYPE[code] : undefined;
      if (!type) {
        return { puzzle: null, error: 'Unknown tile type in puzzle code.' };
      }
      if (!Number.isInteger(rotStep) || rotStep < 0 || rotStep > 3) {
        return { puzzle: null, error: 'Invalid tile rotation in puzzle code.' };
      }

      grid[r][c] = {
        type,
        rotation: normalizeRotation(rotStep * 90),
        isOn: type === 'switch' ? onFlag === 1 : undefined,
        properties: decodePropToken(type, typeof propToken === 'string' ? propToken : undefined),
      };
    }

    const solutionGrid = cloneGrid(grid);
    for (const solEntry of parsed.s) {
      if (!Array.isArray(solEntry) || solEntry.length !== 4) {
        return { puzzle: null, error: 'Malformed solution entry in puzzle code.' };
      }
      const [r, c, rotStep, onFlag] = solEntry;
      if (
        !Number.isInteger(r) ||
        !Number.isInteger(c) ||
        r < 0 ||
        r >= GRID_SIZE ||
        c < 0 ||
        c >= GRID_SIZE ||
        !Number.isInteger(rotStep) ||
        rotStep < 0 ||
        rotStep > 3
      ) {
        return { puzzle: null, error: 'Invalid solution data in puzzle code.' };
      }
      const target = solutionGrid[r][c];
      if (isInteractiveTile(target)) {
        target.rotation = normalizeRotation(rotStep * 90);
        if (target.type === 'switch') {
          target.isOn = onFlag === 1;
        }
      }
    }

    const validation = validateCustomPuzzle(grid, solutionGrid);
    if (!validation.valid) {
      return {
        puzzle: null,
        error: `Imported puzzle failed validation: ${validation.errors[0] ?? 'invalid circuit'}`,
      };
    }

    const parMoves = Math.max(1, validation.parMoves);
    const maxMoves =
      typeof parsed.m === 'number' && Number.isFinite(parsed.m) && parsed.m >= parMoves + 4
        ? Math.min(200, Math.floor(parsed.m))
        : parMoves + 16;
    const timeLimit =
      typeof parsed.t === 'number' && Number.isFinite(parsed.t) && parsed.t >= 45 && parsed.t <= 600
        ? Math.floor(parsed.t)
        : 150;

    return {
      puzzle: {
        name: sanitizePuzzleName(typeof parsed.n === 'string' ? parsed.n : 'Imported Circuit'),
        grid,
        solutionGrid,
        parMoves,
        maxMoves,
        timeLimit,
      },
      error: null,
    };
  } catch {
    return { puzzle: null, error: 'Corrupted or unreadable GBF1 puzzle code.' };
  }
}
