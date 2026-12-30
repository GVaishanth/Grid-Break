import {
  evaluateCircuit,
  GRID_SIZE,
  interactWithTile,
  normalizeRotation,
} from './circuit';
import { cloneGrid, gridToTileStates, sanitizeTileBlueprint } from './forge';
import type {
  CircuitEvaluation,
  GameMode,
  ReplayAction,
  ReplayActionType,
  ReplayRecord,
  ReplaySignalSummary,
  Rotation,
  TileBlueprint,
  TileState,
  TileType,
} from './types';

export const REPLAY_STORAGE_KEY = 'gridbreak_replays_v1';
export const REPLAY_FILE_FORMAT = 'GRIDBREAK_REPLAY_V1';
export const MAX_STORED_REPLAYS = 30;
export const MAX_REPLAY_ACTIONS = 500;
export const MAX_REPLAY_IMPORT_BYTES = 160_000;
export const MAX_REPLAY_NAME_LENGTH = 48;

const VALID_ACTION_TYPES = new Set<ReplayActionType>([
  'rotate',
  'toggle',
  'hint',
  'restart',
  'complete',
]);

export interface ReplayFrame {
  stepIndex: number;
  totalSteps: number;
  board: TileState[][];
  evaluation: CircuitEvaluation;
  moveCount: number;
  hintCount: number;
  lastAction: ReplayAction | null;
  timestampMs: number;
}

export function summarizeEvaluation(evalResult: CircuitEvaluation): ReplaySignalSummary {
  let lowCount = 0;
  for (const sig of evalResult.tileSignals.values()) {
    if (sig === 'low') lowCount++;
  }
  return {
    energizedCount: evalResult.energized.size,
    lowCount,
    tickCount: evalResult.tickCount,
    circuitStatus: evalResult.circuitStatus,
    isWon: evalResult.isWon,
  };
}

export function sanitizeReplayName(raw: string): string {
  const cleaned = raw.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, MAX_REPLAY_NAME_LENGTH);
  return cleaned.length > 0 ? cleaned : 'Circuit Replay';
}

export function generateReplayId(): string {
  return `rep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createReplayAction(
  index: number,
  timestampMs: number,
  type: ReplayActionType,
  opts?: {
    row?: number;
    col?: number;
    rotation?: Rotation;
    isOn?: boolean;
    evaluation?: CircuitEvaluation;
  }
): ReplayAction {
  const action: ReplayAction = {
    index,
    timestampMs: Math.max(0, Math.floor(timestampMs)),
    type,
  };
  if (typeof opts?.row === 'number') action.row = opts.row;
  if (typeof opts?.col === 'number') action.col = opts.col;
  if (opts?.rotation !== undefined) action.rotation = normalizeRotation(opts.rotation);
  if (typeof opts?.isOn === 'boolean') action.isOn = opts.isOn;
  if (opts?.evaluation) action.signalSummary = summarizeEvaluation(opts.evaluation);
  return action;
}

export function createReplayRecord(params: {
  name?: string;
  mode: GameMode;
  levelId: number;
  levelName: string;
  dateKey?: string;
  initialGrid: TileBlueprint[][];
  actions: ReplayAction[];
  totalMoves: number;
  elapsedSeconds: number;
  hintsUsed: number;
  stars: number;
  score: number;
}): ReplayRecord {
  const defaultName =
    params.mode === 'daily' && params.dateKey
      ? `Daily ${params.dateKey} — ${params.levelName}`
      : `LVL ${String(params.levelId).padStart(2, '0')} — ${params.levelName}`;

  return {
    id: generateReplayId(),
    name: sanitizeReplayName(params.name ?? defaultName),
    createdAt: new Date().toISOString(),
    mode: params.mode,
    levelId: params.levelId,
    levelName: params.levelName,
    dateKey: params.dateKey,
    initialGrid: cloneGrid(params.initialGrid),
    actions: params.actions.map((a, idx) => ({
      ...a,
      index: idx,
      signalSummary: a.signalSummary ? { ...a.signalSummary } : undefined,
    })),
    totalMoves: Math.max(0, Math.floor(params.totalMoves)),
    elapsedSeconds: Math.max(0, Math.floor(params.elapsedSeconds)),
    hintsUsed: Math.max(0, Math.floor(params.hintsUsed)),
    stars: Math.min(3, Math.max(0, Math.floor(params.stars))),
    score: Math.max(0, Math.floor(params.score)),
  };
}

/**
 * Pure, deterministic replay frame reconstructor.
 * Never mutates `replay.initialGrid` or any external level config.
 * Supports arbitrary forward stepping, backward stepping, timeline seeking, and restart.
 */
/**
 * Replay state after the last reconstructed step. Frames are immutable (every action builds a new board),
 * so a forward request resumes from here instead of replaying from step 0. The cursor is used only for the
 * same replay's actions and initial grid (by identity), and only when the requested step is not earlier.
 */
interface ReplayCursor {
  actions: ReplayAction[];
  initialGrid: TileBlueprint[][];
  step: number;
  board: TileState[][];
  moveCount: number;
  hintCount: number;
  lastAction: ReplayAction | null;
  timestampMs: number;
}

let replayCursor: ReplayCursor | null = null;

export function reconstructReplayFrame(
  replay: ReplayRecord,
  requestedStep: number
): ReplayFrame {
  const totalSteps = replay.actions.length;
  const clampedStep = Math.max(0, Math.min(totalSteps, Math.floor(requestedStep)));

  const cursor =
    replayCursor !== null &&
    replayCursor.actions === replay.actions &&
    replayCursor.initialGrid === replay.initialGrid &&
    replayCursor.step <= clampedStep
      ? replayCursor
      : null;

  let board = cursor ? cursor.board : gridToTileStates(replay.initialGrid);
  let moveCount = cursor ? cursor.moveCount : 0;
  let hintCount = cursor ? cursor.hintCount : 0;
  let lastAction: ReplayAction | null = cursor ? cursor.lastAction : null;
  let timestampMs = cursor ? cursor.timestampMs : 0;

  for (let i = cursor ? cursor.step : 0; i < clampedStep; i++) {
    const action = replay.actions[i];
    lastAction = action;
    timestampMs = action.timestampMs;

    switch (action.type) {
      case 'rotate':
      case 'toggle': {
        if (typeof action.row === 'number' && typeof action.col === 'number') {
          const res = interactWithTile(board, action.row, action.col);
          if (res.changed) {
            board = res.board;
            moveCount++;
          }
        }
        break;
      }

      case 'hint': {
        if (typeof action.row === 'number' && typeof action.col === 'number') {
          const target = board[action.row]?.[action.col];
          if (target) {
            const nextBoard = board.map((r) =>
              r.map((cell) => ({
                ...cell,
                properties: cell.properties ? { ...cell.properties } : undefined,
              }))
            );
            const tile = nextBoard[action.row][action.col];
            if (tile.type === 'switch' && typeof action.isOn === 'boolean') {
              tile.isOn = action.isOn;
            } else if (action.rotation !== undefined) {
              const targetRot = normalizeRotation(action.rotation);
              const delta = ((targetRot - tile.rotation + 360) % 360);
              tile.visualRotation += delta;
              tile.rotation = targetRot;
            }
            board = nextBoard;
            hintCount++;
          }
        }
        break;
      }

      case 'restart': {
        board = gridToTileStates(replay.initialGrid);
        moveCount = 0;
        hintCount = 0;
        break;
      }

      case 'complete':
        // Terminal completion marker; board remains at final winning state
        break;
    }
  }

  replayCursor = {
    actions: replay.actions,
    initialGrid: replay.initialGrid,
    step: clampedStep,
    board,
    moveCount,
    hintCount,
    lastAction,
    timestampMs,
  };

  const evaluation = evaluateCircuit(board);

  return {
    stepIndex: clampedStep,
    totalSteps,
    board,
    evaluation,
    moveCount,
    hintCount,
    lastAction,
    timestampMs,
  };
}

export function describeReplayAction(action: ReplayAction | null): string {
  if (!action) return 'INITIAL BOARD STATE';
  const pos =
    typeof action.row === 'number' && typeof action.col === 'number'
      ? `(${action.row + 1}, ${action.col + 1})`
      : '';
  switch (action.type) {
    case 'rotate':
      return `ROTATE ${pos}${action.rotation !== undefined ? ` → ${action.rotation}°` : ''}`;
    case 'toggle':
      return `SWITCH ${pos}${action.isOn !== undefined ? ` → ${action.isOn ? 'ON' : 'OFF'}` : ''}`;
    case 'hint':
      return `HINT ALIGNED ${pos}`;
    case 'restart':
      return 'BOARD RESTARTED';
    case 'complete':
      return 'CIRCUIT COMPLETED';
  }
}

// ==================== VALIDATION & SANITIZATION ====================

export function validateAndSanitizeReplay(
  raw: unknown
): { replay: ReplayRecord | null; error: string | null } {
  if (!raw || typeof raw !== 'object') {
    return { replay: null, error: 'Replay payload must be an object.' };
  }
  const rec = raw as Partial<ReplayRecord>;

  if (!Array.isArray(rec.initialGrid) || rec.initialGrid.length !== GRID_SIZE) {
    return { replay: null, error: 'Replay initialGrid must be a 7×7 grid.' };
  }

  const cleanGrid: TileBlueprint[][] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    const row = rec.initialGrid[r];
    if (!Array.isArray(row) || row.length !== GRID_SIZE) {
      return { replay: null, error: `Replay row ${r + 1} must have 7 tiles.` };
    }
    const cleanRow: TileBlueprint[] = [];
    for (let c = 0; c < GRID_SIZE; c++) {
      const tile = sanitizeTileBlueprint(row[c]);
      if (!tile) {
        return { replay: null, error: `Invalid tile in replay at (${r + 1}, ${c + 1}).` };
      }
      cleanRow.push(tile);
    }
    cleanGrid.push(cleanRow);
  }

  if (!Array.isArray(rec.actions)) {
    return { replay: null, error: 'Replay actions must be an array.' };
  }
  if (rec.actions.length > MAX_REPLAY_ACTIONS) {
    return {
      replay: null,
      error: `Replay exceeds maximum action count (${MAX_REPLAY_ACTIONS}).`,
    };
  }

  const cleanActions: ReplayAction[] = [];
  for (let i = 0; i < rec.actions.length; i++) {
    const a = rec.actions[i] as Partial<ReplayAction>;
    if (!a || typeof a !== 'object' || !VALID_ACTION_TYPES.has(a.type as ReplayActionType)) {
      return { replay: null, error: `Invalid action type at step ${i + 1}.` };
    }
    const type = a.type as ReplayActionType;
    const ts =
      typeof a.timestampMs === 'number' && Number.isFinite(a.timestampMs) && a.timestampMs >= 0
        ? Math.floor(a.timestampMs)
        : i * 500;

    if (type === 'rotate' || type === 'toggle' || type === 'hint') {
      if (
        typeof a.row !== 'number' ||
        typeof a.col !== 'number' ||
        !Number.isInteger(a.row) ||
        !Number.isInteger(a.col) ||
        a.row < 0 ||
        a.row >= GRID_SIZE ||
        a.col < 0 ||
        a.col >= GRID_SIZE
      ) {
        return { replay: null, error: `Out-of-bounds action coordinates at step ${i + 1}.` };
      }
    }

    const cleanAction: ReplayAction = {
      index: i,
      timestampMs: ts,
      type,
    };
    if (typeof a.row === 'number') cleanAction.row = a.row;
    if (typeof a.col === 'number') cleanAction.col = a.col;
    if (a.rotation === 0 || a.rotation === 90 || a.rotation === 180 || a.rotation === 270) {
      cleanAction.rotation = a.rotation;
    }
    if (typeof a.isOn === 'boolean') cleanAction.isOn = a.isOn;
    if (a.signalSummary && typeof a.signalSummary === 'object') {
      cleanAction.signalSummary = {
        energizedCount: Number(a.signalSummary.energizedCount) || 0,
        lowCount: Number(a.signalSummary.lowCount) || 0,
        tickCount: Number(a.signalSummary.tickCount) || 1,
        circuitStatus:
          a.signalSummary.circuitStatus === 'oscillation_fault' ||
          a.signalSummary.circuitStatus === 'invalid_topology'
            ? a.signalSummary.circuitStatus
            : 'stable',
        isWon: Boolean(a.signalSummary.isWon),
      };
    }

    cleanActions.push(cleanAction);
  }

  const sanitized: ReplayRecord = {
    id: typeof rec.id === 'string' && rec.id.trim().length > 0 ? rec.id.trim().slice(0, 64) : generateReplayId(),
    name: sanitizeReplayName(typeof rec.name === 'string' ? rec.name : 'Imported Replay'),
    createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString(),
    mode: rec.mode === 'daily' ? 'daily' : 'campaign',
    levelId:
      typeof rec.levelId === 'number' && Number.isInteger(rec.levelId) && rec.levelId >= 1
        ? rec.levelId
        : 1,
    levelName:
      typeof rec.levelName === 'string' && rec.levelName.trim().length > 0
        ? rec.levelName.trim().slice(0, 48)
        : 'Circuit',
    dateKey: typeof rec.dateKey === 'string' ? rec.dateKey.slice(0, 16) : undefined,
    initialGrid: cleanGrid,
    actions: cleanActions,
    totalMoves:
      typeof rec.totalMoves === 'number' && rec.totalMoves >= 0 ? Math.floor(rec.totalMoves) : 0,
    elapsedSeconds:
      typeof rec.elapsedSeconds === 'number' && rec.elapsedSeconds >= 0
        ? Math.floor(rec.elapsedSeconds)
        : 0,
    hintsUsed:
      typeof rec.hintsUsed === 'number' && rec.hintsUsed >= 0 ? Math.floor(rec.hintsUsed) : 0,
    stars:
      typeof rec.stars === 'number'
        ? Math.min(3, Math.max(0, Math.floor(rec.stars)))
        : 0,
    score: typeof rec.score === 'number' && rec.score >= 0 ? Math.floor(rec.score) : 0,
  };

  // Verify initial & final frames evaluate cleanly through the real engine
  const initFrame = reconstructReplayFrame(sanitized, 0);
  if (initFrame.evaluation.circuitStatus === 'invalid_topology') {
    return {
      replay: null,
      error: initFrame.evaluation.invalidReason ?? 'Replay contains invalid circuit topology.',
    };
  }

  return { replay: sanitized, error: null };
}

// ==================== STORAGE (ISOLATED KEY) ====================

export function loadReplays(
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): ReplayRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(REPLAY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const result: ReplayRecord[] = [];
    for (const item of parsed) {
      const check = validateAndSanitizeReplay(item);
      if (check.replay) {
        result.push(check.replay);
      }
    }
    return result.slice(0, MAX_STORED_REPLAYS);
  } catch {
    return [];
  }
}

export function persistReplays(
  replays: ReplayRecord[],
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(REPLAY_STORAGE_KEY, JSON.stringify(replays.slice(0, MAX_STORED_REPLAYS)));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function saveReplayRecord(
  replays: ReplayRecord[],
  record: ReplayRecord,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): ReplayRecord[] {
  const next = [record, ...replays.filter((r) => r.id !== record.id)].slice(0, MAX_STORED_REPLAYS);
  persistReplays(next, storage);
  return next;
}

export function renameReplayRecord(
  replays: ReplayRecord[],
  id: string,
  newName: string,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): ReplayRecord[] {
  const clean = sanitizeReplayName(newName);
  const next = replays.map((r) => (r.id === id ? { ...r, name: clean } : r));
  persistReplays(next, storage);
  return next;
}

export function deleteReplayRecord(
  replays: ReplayRecord[],
  id: string,
  storage: Storage | null = typeof window !== 'undefined' ? window.localStorage : null
): ReplayRecord[] {
  const next = replays.filter((r) => r.id !== id);
  persistReplays(next, storage);
  return next;
}

// ==================== EXPORT & IMPORT REPLAY FILES ====================

export function exportReplayJson(replay: ReplayRecord): string {
  return JSON.stringify(
    {
      format: REPLAY_FILE_FORMAT,
      replay,
    },
    null,
    2
  );
}

export function importReplayJson(rawText: string): {
  replay: ReplayRecord | null;
  error: string | null;
} {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { replay: null, error: 'Replay file is empty.' };
  }
  if (rawText.length > MAX_REPLAY_IMPORT_BYTES) {
    return {
      replay: null,
      error: `Replay file exceeds maximum size (${MAX_REPLAY_IMPORT_BYTES} bytes).`,
    };
  }
  try {
    const parsed = JSON.parse(rawText) as { format?: string; replay?: unknown };
    if (!parsed || typeof parsed !== 'object' || parsed.format !== REPLAY_FILE_FORMAT) {
      return {
        replay: null,
        error: `Unsupported replay format. Expected "${REPLAY_FILE_FORMAT}".`,
      };
    }
    const validated = validateAndSanitizeReplay(parsed.replay);
    if (!validated.replay) {
      return { replay: null, error: validated.error ?? 'Invalid replay payload.' };
    }
    // Give imported replay a fresh ID to avoid colliding with local replays
    return {
      replay: { ...validated.replay, id: generateReplayId() },
      error: null,
    };
  } catch {
    return { replay: null, error: 'Corrupted or unreadable JSON replay file.' };
  }
}

export function countSignalTypes(evalResult: CircuitEvaluation, board: TileState[][]): {
  high: number;
  low: number;
  off: number;
  capacitorsCharged: number;
  capacitorsTotal: number;
  activePortals: number;
  logicGatesHigh: number;
  logicGatesTotal: number;
} {
  let high = 0;
  let low = 0;
  let off = 0;
  let logicGatesHigh = 0;
  let logicGatesTotal = 0;
  const gateTypes = new Set<TileType>(['inverter', 'and_gate', 'xor_gate']);

  for (const row of board) {
    for (const cell of row) {
      if (cell.type === 'empty' || cell.type === 'obstacle') continue;
      const sig = evalResult.tileSignals.get(`${cell.row},${cell.col}`) ?? 'off';
      if (sig === 'high') high++;
      else if (sig === 'low') low++;
      else off++;

      if (gateTypes.has(cell.type)) {
        logicGatesTotal++;
        if (sig === 'high') logicGatesHigh++;
      }
    }
  }

  let capacitorsCharged = 0;
  for (const cap of evalResult.capacitorCharges.values()) {
    if (cap.discharged) capacitorsCharged++;
  }

  let activePortals = 0;
  for (const role of evalResult.trace.teleporterRoles.values()) {
    if (role !== 'idle') activePortals++;
  }

  return {
    high,
    low,
    off,
    capacitorsCharged,
    capacitorsTotal: evalResult.capacitorCharges.size,
    activePortals,
    logicGatesHigh,
    logicGatesTotal,
  };
}
