import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eraser,
  FolderOpen,
  Play,
  Redo2,
  RotateCcw,
  RotateCw,
  Save,
  Share2,
  Shuffle,
  Trash2,
  Undo2,
  Wrench,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import { evaluateCircuit, interactWithTile, normalizeRotation } from '../game/circuit';
import {
  cloneGrid,
  createEmptyGrid,
  createForgeHistory,
  deleteCustomPuzzle,
  duplicateCustomPuzzle,
  eraseCellInGrid,
  exportPuzzleCode,
  gridToTileStates,
  importPuzzleCode,
  pushForgeHistory,
  redoForgeHistory,
  renameCustomPuzzle,
  rotateCellInGrid,
  setCellInGrid,
  tileStatesToGrid,
  undoForgeHistory,
  upsertCustomPuzzle,
  validateCustomPuzzle,
  verifyAndScrambleSolvedBoard,
} from '../game/forge';
import type {
  CustomPuzzleRecord,
  Rotation,
  TeleporterChannel,
  TileBlueprint,
  TileState,
  TileType,
} from '../game/types';
import { GameBoard } from './GameBoard';
import { Tile } from './Tile';
import { createPortal } from 'react-dom';

interface CircuitForgeProps {
  puzzles: CustomPuzzleRecord[];
  onPuzzlesChange: (next: CustomPuzzleRecord[]) => void;
  onBack: () => void;
}

type ForgeTab = 'editor' | 'test' | 'library';

interface PaletteItem {
  type: TileType;
  label: string;
}

const PALETTE_ITEMS: PaletteItem[] = [
  { type: 'empty', label: 'Erase' },
  { type: 'source', label: 'Source' },
  { type: 'destination', label: 'Dest' },
  { type: 'straight', label: 'Straight' },
  { type: 'corner', label: 'Corner' },
  { type: 'obstacle', label: 'Obstacle' },
  { type: 'switch', label: 'Switch' },
  { type: 'splitter', label: 'Splitter' },
  { type: 'diode', label: 'Diode' },
  { type: 'inverter', label: 'Inverter' },
  { type: 'and_gate', label: 'AND Gate' },
  { type: 'xor_gate', label: 'XOR Gate' },
  { type: 'teleporter', label: 'Portal' },
  { type: 'capacitor', label: 'Capacitor' },
];

const PORTAL_CHANNELS: TeleporterChannel[] = ['A', 'B', 'C', 'D'];
const ROTATIONS: Rotation[] = [0, 90, 180, 270];

function buildDefaultBlueprint(
  type: TileType,
  rotation: Rotation,
  switchOn: boolean,
  splitterVariant: 't_junction' | 'cross',
  portalChannel: TeleporterChannel,
  capThreshold: number,
  locked: boolean
): TileBlueprint {
  const canLock =
    locked &&
    type !== 'empty' &&
    type !== 'obstacle' &&
    type !== 'source' &&
    type !== 'destination';

  if (type === 'empty' || type === 'obstacle') {
    return { type, rotation: 0 };
  }
  if (type === 'switch') {
    return {
      type,
      rotation,
      isOn: switchOn,
      properties: canLock ? { locked: true } : undefined,
    };
  }
  if (type === 'splitter') {
    return {
      type,
      rotation,
      properties: { splitterVariant, ...(canLock ? { locked: true } : {}) },
    };
  }
  if (type === 'teleporter') {
    return {
      type,
      rotation,
      properties: { pairId: portalChannel, ...(canLock ? { locked: true } : {}) },
    };
  }
  if (type === 'capacitor') {
    return {
      type,
      rotation,
      properties: { chargeThreshold: capThreshold, ...(canLock ? { locked: true } : {}) },
    };
  }
  return {
    type,
    rotation,
    properties: canLock ? { locked: true } : undefined,
  };
}

export const CircuitForge: React.FC<CircuitForgeProps> = ({
  puzzles,
  onPuzzlesChange,
  onBack,
}) => {
  const [tab, setTab] = useState<ForgeTab>('editor');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [puzzleName, setPuzzleName] = useState('Custom Circuit');
  const [history, setHistory] = useState(() => createForgeHistory());
  const [solutionGrid, setSolutionGrid] = useState<TileBlueprint[][] | null>(null);

  // Active palette tool & defaults
  const [activeTool, setActiveTool] = useState<TileType>('straight');
  const [toolRotation, setToolRotation] = useState<Rotation>(90);
  const [toolSwitchOn, setToolSwitchOn] = useState(false);
  const [toolSplitterVariant, setToolSplitterVariant] = useState<'t_junction' | 'cross'>('t_junction');
  const [toolPortalChannel, setToolPortalChannel] = useState<TeleporterChannel>('A');
  const [toolCapThreshold, setToolCapThreshold] = useState(2);
  const [toolLocked, setToolLocked] = useState(false);
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number } | null>(null);

  // Feedback / Share modal state
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [exportedCode, setExportedCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [importInput, setImportInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);

  // Library inline rename / delete confirm state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Test-play runtime state (reuses real Phase 03B circuit engine)
  const [testBoard, setTestBoard] = useState<TileState[][]>(() =>
    gridToTileStates(createEmptyGrid())
  );
  const [testMoves, setTestMoves] = useState(0);
  const [testWon, setTestWon] = useState(false);
  const [testTraceMode, setTestTraceMode] = useState(false);

  const editGrid = history.present;
  // Unchanged cells keep their previous state object, so an edit re-renders only the cells it changed.
  const editTileStatesRef = useRef<TileState[][] | undefined>(undefined);
  const editTileStates = useMemo(() => {
    const next = gridToTileStates(editGrid, editTileStatesRef.current);
    editTileStatesRef.current = next;
    return next;
  }, [editGrid]);
  const editEval = useMemo(() => evaluateCircuit(editTileStates), [editTileStates]);
  const editWinningSet = useMemo(() => new Set(editEval.winningPath), [editEval.winningPath]);
  const validation = useMemo(
    () => validateCustomPuzzle(editGrid, solutionGrid),
    [editGrid, solutionGrid]
  );

  const testEval = useMemo(() => evaluateCircuit(testBoard), [testBoard]);

  const commitGrid = useCallback((nextGrid: TileBlueprint[][]) => {
    setHistory((prev) => pushForgeHistory(prev, nextGrid));
    setFeedback(null);
  }, []);

  const handleUndo = useCallback(() => {
    soundEngine.playClick();
    setHistory((prev) => undoForgeHistory(prev));
    setFeedback(null);
  }, []);

  const handleRedo = useCallback(() => {
    soundEngine.playClick();
    setHistory((prev) => redoForgeHistory(prev));
    setFeedback(null);
  }, []);

  // Keyboard shortcuts in Editor (Ctrl+Z / Ctrl+Y / R to rotate)
  useEffect(() => {
    if (tab !== 'editor') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'r') {
        if (selectedCell) {
          soundEngine.playRotate();
          commitGrid(rotateCellInGrid(editGrid, selectedCell.row, selectedCell.col));
        } else {
          soundEngine.playRotate();
          setToolRotation((prev) => normalizeRotation(prev + 90));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, handleUndo, handleRedo, selectedCell, editGrid, commitGrid]);

  const handleCellClick = (row: number, col: number) => {
    const existing = editGrid[row][col];
    setSelectedCell({ row, col });

    if (activeTool === 'empty') {
      soundEngine.playClick();
      commitGrid(eraseCellInGrid(editGrid, row, col));
      return;
    }

    // Clicking an already-placed tile of the same type rotates it 90° CW (or toggles Switch)
    if (existing.type === activeTool) {
      if (existing.type === 'switch') {
        const next = cloneGrid(editGrid);
        next[row][col].isOn = !next[row][col].isOn;
        soundEngine.playSwitch(Boolean(next[row][col].isOn));
        commitGrid(next);
        return;
      }
      if (existing.type !== 'obstacle') {
        soundEngine.playRotate();
        commitGrid(rotateCellInGrid(editGrid, row, col));
        return;
      }
    }

    soundEngine.playClick();
    const bp = buildDefaultBlueprint(
      activeTool,
      toolRotation,
      toolSwitchOn,
      toolSplitterVariant,
      toolPortalChannel,
      toolCapThreshold,
      toolLocked
    );
    commitGrid(setCellInGrid(editGrid, row, col, bp));
  };

  const handleCellContextMenu = (e: React.MouseEvent, row: number, col: number) => {
    e.preventDefault();
    const cell = editGrid[row][col];
    setSelectedCell({ row, col });
    if (cell.type !== 'empty') {
      setActiveTool(cell.type);
      setToolRotation(normalizeRotation(cell.rotation));
      if (cell.type === 'switch') setToolSwitchOn(Boolean(cell.isOn));
      if (cell.type === 'splitter') {
        setToolSplitterVariant(cell.properties?.splitterVariant === 'cross' ? 'cross' : 't_junction');
      }
      if (cell.type === 'teleporter') {
        setToolPortalChannel((cell.properties?.pairId as TeleporterChannel) ?? 'A');
      }
      if (cell.type === 'capacitor') {
        setToolCapThreshold(cell.properties?.chargeThreshold ?? 2);
      }
      setToolLocked(Boolean(cell.properties?.locked));
    }
  };

  const updateSelectedCell = (updater: (cell: TileBlueprint) => TileBlueprint) => {
    if (!selectedCell) return;
    const current = editGrid[selectedCell.row][selectedCell.col];
    if (current.type === 'empty') return;
    commitGrid(setCellInGrid(editGrid, selectedCell.row, selectedCell.col, updater({ ...current })));
  };

  const handleClearBoard = () => {
    soundEngine.playClick();
    commitGrid(createEmptyGrid());
    setSolutionGrid(null);
    setSelectedCell(null);
    setFeedback({ kind: 'ok', text: 'Board cleared (use Undo to restore).' });
  };

  const handleVerifyAndScramble = () => {
    const scrambled = verifyAndScrambleSolvedBoard(editGrid);
    if (!scrambled) {
      setFeedback({
        kind: 'err',
        text: 'Build a complete winning circuit first (with at least one rotatable/toggleable tile), then click Verify & Scramble.',
      });
      return;
    }
    soundEngine.playWin();
    setSolutionGrid(scrambled.solutionGrid);
    commitGrid(scrambled.initialGrid);
    setFeedback({
      kind: 'ok',
      text: `Solution locked & board scrambled! Verified solvable in ${scrambled.parMoves} par moves.`,
    });
  };

  const handleEnterTestPlay = (sourceGrid: TileBlueprint[][] = editGrid) => {
    soundEngine.playClick();
    setTestBoard(gridToTileStates(sourceGrid));
    setTestMoves(0);
    setTestWon(false);
    setTab('test');
  };

  const handleTestInteract = useCallback(
    (row: number, col: number) => {
      if (testWon) return;
      const result = interactWithTile(testBoard, row, col);
      if (!result.changed) return;

      if (result.action === 'toggle') {
        soundEngine.playSwitch(Boolean(result.board[row][col].isOn));
      } else {
        soundEngine.playRotate();
      }

      setTestBoard(result.board);
      setTestMoves((m) => m + 1);

      const ev = evaluateCircuit(result.board);
      if (ev.isWon && ev.circuitStatus === 'stable') {
        setTestWon(true);
        soundEngine.playWin();
        // Automatically lock verified solution for the current editor board!
        const captured = tileStatesToGrid(result.board);
        setSolutionGrid(captured);
        setFeedback({
          kind: 'ok',
          text: 'Solution verified in Test Play! Your puzzle is ready to Save or Share.',
        });
      }
    },
    [testBoard, testWon]
  );

  const handleSavePuzzle = () => {
    if (!solutionGrid) {
      setFeedback({
        kind: 'err',
        text: validation.errors[0] ?? 'Verify your puzzle in Test Play before saving.',
      });
      return;
    }
    const res = upsertCustomPuzzle(puzzles, {
      id: editingId,
      name: puzzleName,
      grid: editGrid,
      solutionGrid,
    });
    if (res.error) {
      setFeedback({ kind: 'err', text: res.error });
      return;
    }
    soundEngine.playWin();
    onPuzzlesChange(res.puzzles);
    setEditingId(res.saved.id);
    setPuzzleName(res.saved.name);
    setFeedback({ kind: 'ok', text: `Saved "${res.saved.name}" to your local Circuit Library.` });
  };

  const handleExportCurrent = () => {
    if (!validation.valid || !solutionGrid) {
      setFeedback({
        kind: 'err',
        text: validation.errors[0] ?? 'Verify a valid solution before exporting a share code.',
      });
      return;
    }
    soundEngine.playClick();
    const code = exportPuzzleCode({
      name: puzzleName,
      grid: editGrid,
      solutionGrid,
      maxMoves: validation.parMoves + 16,
      timeLimit: 150,
    });
    setExportedCode(code);
    setCopiedCode(false);
  };

  const handleCopyShareCode = async () => {
    if (!exportedCode) return;
    try {
      await navigator.clipboard.writeText(exportedCode);
      setCopiedCode(true);
      soundEngine.playClick();
    } catch {
      setCopiedCode(false);
    }
  };

  const handleImportCode = () => {
    const res = importPuzzleCode(importInput);
    if (res.error || !res.puzzle) {
      setImportError(res.error ?? 'Failed to import puzzle code.');
      return;
    }
    soundEngine.playWin();
    setImportError(null);
    setImportInput('');

    // Save imported puzzle directly into local library and open it in Editor
    const saved = upsertCustomPuzzle(puzzles, {
      name: res.puzzle.name,
      grid: res.puzzle.grid,
      solutionGrid: res.puzzle.solutionGrid,
      maxMoves: res.puzzle.maxMoves,
      timeLimit: res.puzzle.timeLimit,
    });
    if (!saved.error) {
      onPuzzlesChange(saved.puzzles);
      setEditingId(saved.saved.id);
      setPuzzleName(saved.saved.name);
    } else {
      setEditingId(null);
      setPuzzleName(res.puzzle.name);
    }
    setHistory(createForgeHistory(res.puzzle.grid));
    setSolutionGrid(res.puzzle.solutionGrid);
    setSelectedCell(null);
    setTab('editor');
    setFeedback({ kind: 'ok', text: `Imported & verified "${res.puzzle.name}"!` });
  };

  const handleLoadIntoEditor = (record: CustomPuzzleRecord) => {
    soundEngine.playClick();
    setEditingId(record.id);
    setPuzzleName(record.name);
    setHistory(createForgeHistory(record.grid));
    setSolutionGrid(cloneGrid(record.solutionGrid));
    setSelectedCell(null);
    setFeedback({ kind: 'ok', text: `Loaded "${record.name}" into Editor.` });
    setTab('editor');
  };

  const handlePlayFromLibrary = (record: CustomPuzzleRecord) => {
    soundEngine.playClick();
    setEditingId(record.id);
    setPuzzleName(record.name);
    setHistory(createForgeHistory(record.grid));
    setSolutionGrid(cloneGrid(record.solutionGrid));
    handleEnterTestPlay(record.grid);
  };

  const selectedTile = selectedCell ? editGrid[selectedCell.row][selectedCell.col] : null;
  const inspectorType: TileType =
    selectedTile && selectedTile.type !== 'empty' ? selectedTile.type : activeTool;

  return (
    <section
      className="subscreen-shell subscreen-shell--forge screen-transition"
      aria-label="Circuit Forge"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">CUSTOM PUZZLE STUDIO // 7×7 MATRIX</span>
          <h2 className="subscreen-title">CIRCUIT FORGE</h2>
        </div>

        <div className="subscreen-header__actions forge-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'editor'}
            className={`util-btn ${tab === 'editor' ? 'util-btn--cyan' : ''}`}
            onClick={() => {
              soundEngine.playClick();
              setTab('editor');
            }}
          >
            <Wrench size={14} />
            <span>EDITOR</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'test'}
            className={`util-btn ${tab === 'test' ? 'util-btn--green' : ''}`}
            onClick={() => handleEnterTestPlay(editGrid)}
          >
            <Play size={14} />
            <span>TEST PLAY</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'library'}
            className={`util-btn ${tab === 'library' ? 'util-btn--cyan' : ''}`}
            onClick={() => {
              soundEngine.playClick();
              setTab('library');
            }}
          >
            <FolderOpen size={14} />
            <span>LIBRARY ({puzzles.length})</span>
          </button>

          <button type="button" className="util-btn" onClick={onBack}>
            <ArrowLeft size={14} />
            <span>HOME</span>
          </button>
        </div>
      </header>

      {/* ==================== TAB 1: EDITOR ==================== */}
      {tab === 'editor' && (
        <div className="forge-editor-layout">
          {/* Left: Name, Toolbar, 7x7 Grid & Validation */}
          <div className="forge-workspace">
            <div className="forge-name-row">
              <label htmlFor="forge-puzzle-name" className="rail-label">
                PUZZLE NAME
              </label>
              <input
                id="forge-puzzle-name"
                type="text"
                maxLength={40}
                className="forge-text-input"
                value={puzzleName}
                onChange={(e) => setPuzzleName(e.target.value)}
                placeholder="Enter puzzle name..."
              />
            </div>

            <div className="forge-toolbar">
              <button
                type="button"
                className="util-btn"
                onClick={handleUndo}
                disabled={history.past.length === 0}
                title="Undo (Ctrl+Z)"
              >
                <Undo2 size={14} />
                <span>UNDO</span>
              </button>

              <button
                type="button"
                className="util-btn"
                onClick={handleRedo}
                disabled={history.future.length === 0}
                title="Redo (Ctrl+Y)"
              >
                <Redo2 size={14} />
                <span>REDO</span>
              </button>

              <button
                type="button"
                className="util-btn"
                onClick={() => {
                  soundEngine.playRotate();
                  if (selectedCell && editGrid[selectedCell.row][selectedCell.col].type !== 'empty') {
                    commitGrid(rotateCellInGrid(editGrid, selectedCell.row, selectedCell.col));
                  } else {
                    setToolRotation((prev) => normalizeRotation(prev + 90));
                  }
                }}
                title="Rotate selected tile or tool 90° CW (R)"
              >
                <RotateCw size={14} />
                <span>ROTATE</span>
              </button>

              <button
                type="button"
                className={`util-btn ${editEval.isWon ? 'util-btn--green' : ''}`}
                onClick={handleVerifyAndScramble}
                disabled={!editEval.isWon}
                title="When your board solves cleanly, lock solution & scramble tiles for play"
              >
                <Shuffle size={14} />
                <span>VERIFY &amp; SCRAMBLE</span>
              </button>

              <button
                type="button"
                className="util-btn"
                onClick={handleClearBoard}
                title="Clear all tiles on the 7×7 grid"
              >
                <Trash2 size={14} />
                <span>CLEAR</span>
              </button>
            </div>

            {/* Editable 7x7 Grid */}
            <div className="forge-board-frame">
              <div className="board-grid" role="grid" aria-label="Editable 7 by 7 Circuit Forge grid">
                {editTileStates.map((row) =>
                  row.map((tile) => {
                    const key = `${tile.row},${tile.col}`;
                    const isSelected =
                      selectedCell?.row === tile.row && selectedCell?.col === tile.col;
                    return (
                      <div
                        key={key}
                        className={`forge-cell-wrap ${isSelected ? 'forge-cell-wrap--selected' : ''}`}
                        onClick={() => handleCellClick(tile.row, tile.col)}
                        onContextMenu={(e) => handleCellContextMenu(e, tile.row, tile.col)}
                      >
                        <Tile
                          tile={tile}
                          energized={editEval.energized.has(key)}
                          energizedDepth={editEval.energizedDepth.get(key) ?? 0}
                          isWinningPath={editEval.isWon && editWinningSet.has(key)}
                          isHinted={false}
                          signalState={editEval.tileSignals.get(key) ?? 'off'}
                          portInputs={editEval.portInputs.get(key)}
                          portOutputs={editEval.portOutputs.get(key)}
                          blockedPorts={editEval.trace.blockedPorts.get(key)}
                          capacitorState={editEval.capacitorCharges.get(key)}
                          teleporterRole={editEval.trace.teleporterRoles.get(key)}
                          isFaulty={editEval.faultyTiles.has(key)}
                          disabled
                        />
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Live Validation & Save/Export Strip */}
            <div
              className={`forge-validation-box ${
                validation.valid ? 'forge-validation-box--ok' : 'forge-validation-box--warn'
              }`}
            >
              {validation.valid ? (
                <div className="forge-val-row">
                  <CheckCircle2 size={16} color="var(--neon-green)" />
                  <span>
                    <strong>Verified Solvable</strong> — Par {validation.parMoves} moves ·{' '}
                    {validation.sourceCount} Source · {validation.destCount} Dest
                  </span>
                </div>
              ) : (
                <ul className="forge-val-list">
                  {validation.errors.map((err) => (
                    <li key={err}>
                      <AlertTriangle size={13} color="var(--neon-amber)" />
                      <span>{err}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {feedback && (
              <div
                className={`forge-feedback ${
                  feedback.kind === 'ok' ? 'forge-feedback--ok' : 'forge-feedback--err'
                }`}
                role="status"
              >
                {feedback.text}
              </div>
            )}

            <div className="forge-primary-actions">
              <button
                type="button"
                className="cyber-btn cyber-btn--success"
                onClick={handleSavePuzzle}
                disabled={!validation.valid}
              >
                <Save size={15} />
                {editingId ? 'UPDATE PUZZLE' : 'SAVE TO LIBRARY'}
              </button>

              <button
                type="button"
                className="cyber-btn cyber-btn--primary"
                onClick={() => handleEnterTestPlay(editGrid)}
              >
                <Play size={15} />
                TEST PLAY
              </button>

              <button
                type="button"
                className="cyber-btn"
                onClick={handleExportCurrent}
                disabled={!validation.valid}
              >
                <Share2 size={15} />
                SHARE CODE
              </button>
            </div>
          </div>

          {/* Right: Tile Selection Palette & Property Inspector */}
          <aside className="forge-sidebar" aria-label="Tile Palette and Inspector">
            <div>
              <h3 className="manual-block__title">Tile Palette</h3>
              <div className="forge-palette-grid">
                {PALETTE_ITEMS.map((item) => {
                  const isActive = activeTool === item.type;
                  const previewTile: TileState = {
                    row: 0,
                    col: 0,
                    type: item.type,
                    rotation: item.type === 'empty' || item.type === 'obstacle' ? 0 : toolRotation,
                    visualRotation: item.type === 'empty' || item.type === 'obstacle' ? 0 : toolRotation,
                    isOn: item.type === 'switch' ? toolSwitchOn : undefined,
                    properties:
                      item.type === 'teleporter'
                        ? { pairId: toolPortalChannel }
                        : item.type === 'capacitor'
                          ? { chargeThreshold: toolCapThreshold }
                          : item.type === 'splitter'
                            ? { splitterVariant: toolSplitterVariant }
                            : undefined,
                  };
                  return (
                    <button
                      key={item.type}
                      type="button"
                      className={`palette-btn ${isActive ? 'palette-btn--active' : ''}`}
                      onClick={() => {
                        soundEngine.playClick();
                        setActiveTool(item.type);
                      }}
                    >
                      <div className="palette-btn__icon">
                        {item.type === 'empty' ? (
                          <Eraser size={18} color="var(--neon-red)" />
                        ) : (
                          <Tile
                            tile={previewTile}
                            energized={item.type === 'source' || item.type === 'teleporter'}
                            energizedDepth={0}
                            isWinningPath={false}
                            isHinted={false}
                            disabled
                          />
                        )}
                      </div>
                      <span className="palette-btn__label">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tile Configuration Panel */}
            <div className="forge-config-panel">
              <h3 className="manual-block__title">
                {selectedTile && selectedTile.type !== 'empty'
                  ? `Selected Cell (${selectedCell!.row + 1}, ${selectedCell!.col + 1}) — ${selectedTile.type.replace('_', ' ')}`
                  : `Tool Config — ${activeTool.replace('_', ' ')}`}
              </h3>

              {/* Orientation controls */}
              {inspectorType !== 'empty' && inspectorType !== 'obstacle' && (
                <div className="forge-config-row">
                  <span className="rail-label">ROTATION</span>
                  <div className="forge-chip-group">
                    {ROTATIONS.map((rot) => {
                      const activeRot =
                        selectedTile && selectedTile.type !== 'empty'
                          ? selectedTile.rotation
                          : toolRotation;
                      return (
                        <button
                          key={rot}
                          type="button"
                          className={`forge-mini-chip ${activeRot === rot ? 'forge-mini-chip--on' : ''}`}
                          onClick={() => {
                            soundEngine.playRotate();
                            setToolRotation(rot);
                            updateSelectedCell((c) => ({ ...c, rotation: rot }));
                          }}
                        >
                          {rot}°
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Switch ON/OFF */}
              {inspectorType === 'switch' && (
                <div className="forge-config-row">
                  <span className="rail-label">INITIAL STATE</span>
                  <div className="forge-chip-group">
                    {[false, true].map((state) => {
                      const curr =
                        selectedTile?.type === 'switch' ? Boolean(selectedTile.isOn) : toolSwitchOn;
                      return (
                        <button
                          key={String(state)}
                          type="button"
                          className={`forge-mini-chip ${curr === state ? 'forge-mini-chip--on' : ''}`}
                          onClick={() => {
                            soundEngine.playSwitch(state);
                            setToolSwitchOn(state);
                            updateSelectedCell((c) => ({ ...c, isOn: state }));
                          }}
                        >
                          {state ? 'ON' : 'OFF'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Splitter variant */}
              {inspectorType === 'splitter' && (
                <div className="forge-config-row">
                  <span className="rail-label">VARIANT</span>
                  <div className="forge-chip-group">
                    {(['t_junction', 'cross'] as const).map((variant) => {
                      const curr =
                        selectedTile?.type === 'splitter'
                          ? (selectedTile.properties?.splitterVariant ?? 't_junction')
                          : toolSplitterVariant;
                      return (
                        <button
                          key={variant}
                          type="button"
                          className={`forge-mini-chip ${curr === variant ? 'forge-mini-chip--on' : ''}`}
                          onClick={() => {
                            soundEngine.playClick();
                            setToolSplitterVariant(variant);
                            updateSelectedCell((c) => ({
                              ...c,
                              properties: { ...c.properties, splitterVariant: variant },
                            }));
                          }}
                        >
                          {variant === 'cross' ? 'CROSS (4)' : 'T-HUB (3)'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Teleporter channel */}
              {inspectorType === 'teleporter' && (
                <div className="forge-config-row">
                  <span className="rail-label">PORTAL PAIR</span>
                  <div className="forge-chip-group">
                    {PORTAL_CHANNELS.map((ch) => {
                      const curr =
                        selectedTile?.type === 'teleporter'
                          ? ((selectedTile.properties?.pairId ?? 'A').toUpperCase() as TeleporterChannel)
                          : toolPortalChannel;
                      return (
                        <button
                          key={ch}
                          type="button"
                          className={`forge-mini-chip ${curr === ch ? 'forge-mini-chip--on' : ''}`}
                          onClick={() => {
                            soundEngine.playClick();
                            setToolPortalChannel(ch);
                            updateSelectedCell((c) => ({
                              ...c,
                              properties: { ...c.properties, pairId: ch },
                            }));
                          }}
                        >
                          {ch}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Capacitor threshold */}
              {inspectorType === 'capacitor' && (
                <div className="forge-config-row">
                  <span className="rail-label">CHARGE TICKS</span>
                  <div className="forge-chip-group">
                    {[1, 2, 3, 4].map((ticks) => {
                      const curr =
                        selectedTile?.type === 'capacitor'
                          ? (selectedTile.properties?.chargeThreshold ?? 2)
                          : toolCapThreshold;
                      return (
                        <button
                          key={ticks}
                          type="button"
                          className={`forge-mini-chip ${curr === ticks ? 'forge-mini-chip--on' : ''}`}
                          onClick={() => {
                            soundEngine.playClick();
                            setToolCapThreshold(ticks);
                            updateSelectedCell((c) => ({
                              ...c,
                              properties: { ...c.properties, chargeThreshold: ticks },
                            }));
                          }}
                        >
                          {ticks}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Lock tile flag */}
              {inspectorType !== 'empty' &&
                inspectorType !== 'obstacle' &&
                inspectorType !== 'source' &&
                inspectorType !== 'destination' && (
                  <div className="forge-config-row">
                    <span className="rail-label">LOCK TILE</span>
                    <button
                      type="button"
                      className={`forge-mini-chip ${
                        (selectedTile && selectedTile.type !== 'empty'
                          ? Boolean(selectedTile.properties?.locked)
                          : toolLocked)
                          ? 'forge-mini-chip--on'
                          : ''
                      }`}
                      onClick={() => {
                        soundEngine.playClick();
                        const nextLocked = !(selectedTile && selectedTile.type !== 'empty'
                          ? Boolean(selectedTile.properties?.locked)
                          : toolLocked);
                        setToolLocked(nextLocked);
                        updateSelectedCell((c) => ({
                          ...c,
                          properties: nextLocked
                            ? { ...c.properties, locked: true }
                            : (() => {
                                const copy = { ...c.properties };
                                delete copy.locked;
                                return Object.keys(copy).length > 0 ? copy : undefined;
                              })(),
                        }));
                      }}
                    >
                      {(selectedTile && selectedTile.type !== 'empty'
                        ? Boolean(selectedTile.properties?.locked)
                        : toolLocked)
                        ? 'LOCKED'
                        : 'UNLOCKED'}
                    </button>
                  </div>
                )}

              <p className="forge-tip">
                Left-click to place or rotate matching tiles. Right-click any tile to inspect its
                properties without replacing it.
              </p>
            </div>
          </aside>
        </div>
      )}

      {/* ==================== TAB 2: TEST PLAY ==================== */}
      {tab === 'test' && (
        <div className="forge-test-layout">
          <div className="forge-test-bar">
            <div className="forge-test-bar__info">
              <span className="hud__level-pill">TEST PLAY</span>
              <strong>{puzzleName}</strong>
              <span className="rail-label">MOVES: {testMoves}</span>
            </div>

            <div className="forge-test-bar__actions">
              <button
                type="button"
                className={`util-btn ${testTraceMode ? 'util-btn--cyan' : ''}`}
                onClick={() => {
                  soundEngine.playClick();
                  setTestTraceMode((prev) => !prev);
                }}
              >
                <Activity size={14} />
                <span>TRACE</span>
              </button>

              <button
                type="button"
                className="util-btn"
                onClick={() => handleEnterTestPlay(editGrid)}
              >
                <RotateCcw size={14} />
                <span>RESET</span>
              </button>

              <button
                type="button"
                className="util-btn util-btn--cyan"
                onClick={() => {
                  soundEngine.playClick();
                  setTab('editor');
                }}
              >
                <Wrench size={14} />
                <span>EDITOR</span>
              </button>
            </div>
          </div>

          {testWon && (
            <div className="forge-feedback forge-feedback--ok" role="status">
              <CheckCircle2 size={16} /> Solution verified in {testMoves} moves! Return to the
              Editor to save or export your share code.
            </div>
          )}

          <GameBoard
            board={testBoard}
            evaluation={testEval}
            status={testWon ? 'won' : 'playing'}
            hintedTile={null}
            signalTraceMode={testTraceMode}
            onTileInteract={handleTestInteract}
          />
        </div>
      )}

      {/* ==================== TAB 3: LOCAL PUZZLE LIBRARY & IMPORT ==================== */}
      {tab === 'library' && (
        <div className="forge-library-layout">
          {/* Import Share Code Box */}
          <div className="forge-import-box">
            <h3 className="manual-block__title">Import Shared Puzzle Code</h3>
            <div className="forge-import-row">
              <input
                type="text"
                className="forge-text-input"
                value={importInput}
                onChange={(e) => {
                  setImportInput(e.target.value);
                  setImportError(null);
                }}
                placeholder="Paste GBF1:... share code here"
                aria-label="Puzzle Share Code"
              />
              <button
                type="button"
                className="cyber-btn cyber-btn--primary cyber-btn--compact"
                onClick={handleImportCode}
              >
                <Download size={14} />
                IMPORT
              </button>
            </div>
            {importError && (
              <div className="forge-feedback forge-feedback--err" role="alert">
                {importError}
              </div>
            )}
          </div>

          {/* Saved Puzzles Grid */}
          {puzzles.length === 0 ? (
            <div className="forge-empty-lib">
              <p>No custom puzzles saved yet. Build and verify a circuit in the Editor to save it here.</p>
              <button
                type="button"
                className="cyber-btn cyber-btn--primary"
                onClick={() => setTab('editor')}
              >
                <Wrench size={15} />
                OPEN EDITOR
              </button>
            </div>
          ) : (
            <div className="forge-library-grid">
              {puzzles.map((rec) => {
                const previewStates = gridToTileStates(rec.grid);
                return (
                  <div key={rec.id} className="forge-lib-card">
                    <div className="forge-lib-card__preview" aria-hidden="true">
                      <div className="forge-mini-grid">
                        {previewStates.map((row) =>
                          row.map((cell) => (
                            <div
                              key={`${cell.row},${cell.col}`}
                              className={`forge-mini-dot forge-mini-dot--${cell.type}`}
                            />
                          ))
                        )}
                      </div>
                    </div>

                    <div className="forge-lib-card__body">
                      {renamingId === rec.id ? (
                        <div className="forge-rename-row">
                          <input
                            type="text"
                            maxLength={40}
                            className="forge-text-input forge-text-input--sm"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            aria-label="Rename puzzle"
                          />
                          <button
                            type="button"
                            className="util-btn util-btn--green"
                            onClick={() => {
                              onPuzzlesChange(renameCustomPuzzle(puzzles, rec.id, renameDraft));
                              setRenamingId(null);
                              soundEngine.playClick();
                            }}
                          >
                            <Check size={13} />
                          </button>
                        </div>
                      ) : (
                        <div className="forge-lib-card__title">{rec.name}</div>
                      )}

                      <div className="forge-lib-card__meta">
                        PAR {rec.parMoves} · LIMIT {rec.maxMoves} MOVES
                      </div>

                      <div className="forge-lib-card__actions">
                        <button
                          type="button"
                          className="util-btn util-btn--green"
                          onClick={() => handlePlayFromLibrary(rec)}
                          title="Play puzzle"
                        >
                          <Play size={13} />
                          <span>PLAY</span>
                        </button>

                        <button
                          type="button"
                          className="util-btn util-btn--cyan"
                          onClick={() => handleLoadIntoEditor(rec)}
                          title="Edit in Forge"
                        >
                          <Wrench size={13} />
                          <span>EDIT</span>
                        </button>

                        <button
                          type="button"
                          className="util-btn"
                          onClick={() => {
                            setRenamingId(rec.id);
                            setRenameDraft(rec.name);
                          }}
                          title="Rename"
                          aria-label={`Rename ${rec.name}`}
                        >
                          <Edit3 size={13} />
                        </button>

                        <button
                          type="button"
                          className="util-btn"
                          onClick={() => {
                            soundEngine.playClick();
                            onPuzzlesChange(duplicateCustomPuzzle(puzzles, rec.id));
                          }}
                          title="Duplicate"
                          aria-label={`Duplicate ${rec.name}`}
                        >
                          <Copy size={13} />
                        </button>

                        <button
                          type="button"
                          className="util-btn"
                          onClick={() => {
                            soundEngine.playClick();
                            setExportedCode(exportPuzzleCode(rec));
                            setCopiedCode(false);
                          }}
                          title="Export share code"
                          aria-label={`Share ${rec.name}`}
                        >
                          <Share2 size={13} />
                        </button>

                        {deletingId === rec.id ? (
                          <button
                            type="button"
                            className="cyber-btn cyber-btn--danger cyber-btn--compact"
                            onClick={() => {
                              soundEngine.playClick();
                              onPuzzlesChange(deleteCustomPuzzle(puzzles, rec.id));
                              if (editingId === rec.id) setEditingId(null);
                              setDeletingId(null);
                            }}
                          >
                            CONFIRM
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="util-btn"
                            onClick={() => setDeletingId(rec.id)}
                            title="Delete"
                            aria-label={`Delete ${rec.name}`}
                          >
                            <Trash2 size={13} color="#FF3B6B" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Share Code Modal */}
      {exportedCode && (
        createPortal(
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Export Puzzle Share Code"
          >
            <div className="modal-card modal-card--pause">
              <div className="modal-header-block">
                <span className="modal-card__eyebrow">CIRCUIT FORGE // SHAREABLE CODE</span>
                <h3 className="modal-card__title">EXPORT PUZZLE</h3>
                <p className="modal-card__subtitle">
                  Share this compact code with other GRIDBREAK players to import your puzzle.
                </p>
              </div>
  
              <textarea
                readOnly
                rows={4}
                className="forge-code-box"
                value={exportedCode}
                aria-label="Exported GBF1 puzzle code"
              />
  
              <div className="modal-actions">
                <button
                  type="button"
                  className="cyber-btn cyber-btn--primary"
                  onClick={handleCopyShareCode}
                >
                  {copiedCode ? <Check size={15} /> : <Copy size={15} />}
                  {copiedCode ? 'COPIED TO CLIPBOARD' : 'COPY CODE'}
                </button>
  
                <button
                  type="button"
                  className="cyber-btn"
                  onClick={() => setExportedCode(null)}
                >
                  CLOSE
                </button>
              </div>
            </div>
          </div>
          ,
          document.body
        )
      )}
    </section>
  );
};
