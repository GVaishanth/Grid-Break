import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Film,
  Pause,
  Play,
  SkipBack,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  countSignalTypes,
  deleteReplayRecord,
  describeReplayAction,
  exportReplayJson,
  importReplayJson,
  reconstructReplayFrame,
  renameReplayRecord,
  saveReplayRecord,
} from '../game/replay';
import type { ReplayRecord } from '../game/types';
import { GameBoard } from './GameBoard';
import { formatTime } from './GameHUD';

interface ReplayViewerProps {
  replays: ReplayRecord[];
  initialReplayId?: string | null;
  onReplaysChange: (next: ReplayRecord[]) => void;
  onBack: () => void;
}

const SPEEDS = [0.5, 1, 2, 4] as const;

export const ReplayViewer: React.FC<ReplayViewerProps> = ({
  replays,
  initialReplayId = null,
  onReplaysChange,
  onBack,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => initialReplayId ?? replays[0]?.id ?? null
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [traceMode, setTraceMode] = useState(true);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeReplay = useMemo(
    () => replays.find((r) => r.id === selectedId) ?? replays[0] ?? null,
    [replays, selectedId]
  );

  // Sync selectedId if list changes
  useEffect(() => {
    if (activeReplay && activeReplay.id !== selectedId) {
      setSelectedId(activeReplay.id);
      setStepIndex(0);
      setIsPlaying(false);
    }
  }, [activeReplay, selectedId]);

  const frame = useMemo(() => {
    if (!activeReplay) return null;
    return reconstructReplayFrame(activeReplay, stepIndex);
  }, [activeReplay, stepIndex]);

  const signalCounts = useMemo(() => {
    if (!frame) return null;
    return countSignalTypes(frame.evaluation, frame.board);
  }, [frame]);

  // Playback timer
  useEffect(() => {
    if (!isPlaying || !activeReplay) return;
    const total = activeReplay.actions.length;
    if (stepIndex >= total) {
      setIsPlaying(false);
      return;
    }

    const intervalMs = Math.max(120, Math.round(640 / speed));
    const timer = window.setTimeout(() => {
      setStepIndex((prev) => {
        const next = Math.min(total, prev + 1);
        if (next >= total) {
          setIsPlaying(false);
        }
        return next;
      });
    }, intervalMs);

    return () => window.clearTimeout(timer);
  }, [isPlaying, activeReplay, stepIndex, speed]);

  const handleSelectReplay = (id: string) => {
    soundEngine.playClick();
    setSelectedId(id);
    setStepIndex(0);
    setIsPlaying(false);
    setImportFeedback(null);
  };

  const handleTogglePlay = () => {
    if (!activeReplay) return;
    soundEngine.playClick();
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      if (stepIndex >= activeReplay.actions.length) {
        setStepIndex(0);
      }
      setIsPlaying(true);
    }
  };

  const handleStepForward = () => {
    if (!activeReplay) return;
    soundEngine.playClick();
    setIsPlaying(false);
    setStepIndex((prev) => Math.min(activeReplay.actions.length, prev + 1));
  };

  const handleStepBackward = () => {
    if (!activeReplay) return;
    soundEngine.playClick();
    setIsPlaying(false);
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  const handleRestartReplay = () => {
    soundEngine.playClick();
    setIsPlaying(false);
    setStepIndex(0);
  };

  const handleExportReplay = (replay: ReplayRecord) => {
    soundEngine.playClick();
    const json = exportReplayJson(replay);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const slug = replay.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gridbreak-replay';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.gridbreak-replay.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = importReplayJson(text);
      if (res.error || !res.replay) {
        setImportFeedback({ kind: 'err', text: res.error ?? 'Failed to import replay.' });
        return;
      }
      soundEngine.playWin();
      const next = saveReplayRecord(replays, res.replay);
      onReplaysChange(next);
      setSelectedId(res.replay.id);
      setStepIndex(0);
      setIsPlaying(false);
      setImportFeedback({ kind: 'ok', text: `Imported replay "${res.replay.name}".` });
    };
    reader.onerror = () => {
      setImportFeedback({ kind: 'err', text: 'Unable to read replay file.' });
    };
    reader.readAsText(file);
  };

  const highlightedTile =
    frame?.lastAction &&
    typeof frame.lastAction.row === 'number' &&
    typeof frame.lastAction.col === 'number'
      ? { row: frame.lastAction.row, col: frame.lastAction.col }
      : null;

  return (
    <section
      className="subscreen-shell subscreen-shell--forge screen-transition"
      aria-label="Circuit Replay Viewer"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">DETERMINISTIC ACTION LOG // REPLAY STUDIO</span>
          <h2 className="subscreen-title">CIRCUIT REPLAYS</h2>
        </div>

        <div className="subscreen-header__actions">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          <button
            type="button"
            className="util-btn util-btn--cyan"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} />
            <span>IMPORT JSON</span>
          </button>

          <button type="button" className="util-btn" onClick={onBack}>
            <ArrowLeft size={14} />
            <span>HOME</span>
          </button>
        </div>
      </header>

      {importFeedback && (
        <div
          className={`forge-feedback ${
            importFeedback.kind === 'ok' ? 'forge-feedback--ok' : 'forge-feedback--err'
          }`}
          role="status"
        >
          {importFeedback.text}
        </div>
      )}

      {!activeReplay || !frame || !signalCounts ? (
        <div className="forge-empty-lib">
          <Film size={34} color="var(--text-muted)" />
          <p>
            No completed circuit replays recorded yet. Complete any Campaign or Daily Challenge
            level to record a replay automatically, or import a `.json` replay file.
          </p>
        </div>
      ) : (
        <div className="replay-layout">
          {/* Left: Synchronized Board & Playback Deck */}
          <div className="replay-stage">
            <div className="replay-stage-header">
              <div>
                <span className="hud__level-pill">
                  {activeReplay.mode === 'daily'
                    ? `DAILY ${activeReplay.dateKey ?? ''}`
                    : `LVL ${String(activeReplay.levelId).padStart(2, '0')}`}
                </span>
                <strong className="replay-active-title">{activeReplay.name}</strong>
              </div>

              <button
                type="button"
                className={`util-btn ${traceMode ? 'util-btn--cyan' : ''}`}
                onClick={() => {
                  soundEngine.playClick();
                  setTraceMode((prev) => !prev);
                }}
              >
                <Activity size={14} />
                <span>TRACE {traceMode ? 'ON' : 'OFF'}</span>
              </button>
            </div>

            <GameBoard
              board={frame.board}
              evaluation={frame.evaluation}
              status={frame.evaluation.isWon ? 'won' : 'paused'}
              hintedTile={highlightedTile}
              signalTraceMode={traceMode}
              onTileInteract={() => {}}
            />

            {/* Synchronized Action & Timeline Deck */}
            <div className="replay-deck">
              <div className="replay-deck__action-row">
                <span className="replay-action-label">
                  STEP {frame.stepIndex} / {frame.totalSteps} —{' '}
                  <strong>{describeReplayAction(frame.lastAction)}</strong>
                </span>
                <span className="rail-label">
                  MOVES: {frame.moveCount} · HINTS: {frame.hintCount}
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={frame.totalSteps}
                value={frame.stepIndex}
                onChange={(e) => {
                  setIsPlaying(false);
                  setStepIndex(Number(e.target.value));
                }}
                className="replay-slider"
                aria-label="Replay Timeline"
              />

              <div className="replay-controls-row">
                <div className="replay-transport">
                  <button
                    type="button"
                    className="util-btn"
                    onClick={handleRestartReplay}
                    title="Restart replay"
                    aria-label="Restart replay"
                  >
                    <SkipBack size={15} />
                  </button>

                  <button
                    type="button"
                    className="util-btn"
                    onClick={handleStepBackward}
                    disabled={frame.stepIndex <= 0}
                    title="Step backward"
                    aria-label="Step backward"
                  >
                    <ChevronLeft size={16} />
                  </button>

                  <button
                    type="button"
                    className="cyber-btn cyber-btn--primary cyber-btn--compact"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pause replay' : 'Play replay'}
                  >
                    {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                    <span>{isPlaying ? 'PAUSE' : 'PLAY'}</span>
                  </button>

                  <button
                    type="button"
                    className="util-btn"
                    onClick={handleStepForward}
                    disabled={frame.stepIndex >= frame.totalSteps}
                    title="Step forward"
                    aria-label="Step forward"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>

                <div className="replay-speeds" role="group" aria-label="Playback speed">
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`forge-mini-chip ${speed === s ? 'forge-mini-chip--on' : ''}`}
                      onClick={() => {
                        soundEngine.playClick();
                        setSpeed(s);
                      }}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Signal State Telemetry */}
              <div className="replay-signal-strip">
                <div>
                  <span>HIGH</span>
                  <strong style={{ color: 'var(--neon-cyan)' }}>{signalCounts.high}</strong>
                </div>
                <div>
                  <span>LOW</span>
                  <strong style={{ color: 'var(--neon-amber)' }}>{signalCounts.low}</strong>
                </div>
                <div>
                  <span>OFF</span>
                  <strong>{signalCounts.off}</strong>
                </div>
                <div>
                  <span>CAPS</span>
                  <strong>
                    {signalCounts.capacitorsCharged}/{signalCounts.capacitorsTotal}
                  </strong>
                </div>
                <div>
                  <span>PORTALS</span>
                  <strong>{signalCounts.activePortals}</strong>
                </div>
                <div>
                  <span>GATES</span>
                  <strong>
                    {signalCounts.logicGatesHigh}/{signalCounts.logicGatesTotal}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Saved Replays List */}
          <aside className="replay-sidebar" aria-label="Saved Replays">
            <h3 className="manual-block__title">Saved Replays ({replays.length})</h3>
            <div className="replay-list">
              {replays.map((rep) => {
                const isSelected = rep.id === activeReplay.id;
                return (
                  <div
                    key={rep.id}
                    className={`replay-item ${isSelected ? 'replay-item--active' : ''}`}
                  >
                    {renamingId === rep.id ? (
                      <div className="forge-rename-row">
                        <input
                          type="text"
                          maxLength={48}
                          className="forge-text-input forge-text-input--sm"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          aria-label="Rename replay"
                        />
                        <button
                          type="button"
                          className="util-btn util-btn--green"
                          onClick={() => {
                            onReplaysChange(renameReplayRecord(replays, rep.id, renameDraft));
                            setRenamingId(null);
                            soundEngine.playClick();
                          }}
                        >
                          <Check size={13} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="replay-item__select"
                        onClick={() => handleSelectReplay(rep.id)}
                      >
                        <div className="replay-item__top">
                          <span className="replay-item__name">{rep.name}</span>
                          <span className="daily-record-stars">
                            {[1, 2, 3].map((i) => (
                              <Star
                                key={i}
                                size={11}
                                fill={i <= rep.stars ? '#39FF88' : 'none'}
                                color={i <= rep.stars ? '#39FF88' : '#314463'}
                              />
                            ))}
                          </span>
                        </div>
                        <div className="replay-item__meta">
                          {rep.totalMoves} moves · {formatTime(rep.elapsedSeconds)} ·{' '}
                          {rep.actions.length} steps
                        </div>
                      </button>
                    )}

                    <div className="replay-item__tools">
                      <button
                        type="button"
                        className="util-btn"
                        onClick={() => {
                          setRenamingId(rep.id);
                          setRenameDraft(rep.name);
                        }}
                        title="Rename replay"
                        aria-label={`Rename ${rep.name}`}
                      >
                        <Edit3 size={12} />
                      </button>

                      <button
                        type="button"
                        className="util-btn"
                        onClick={() => handleExportReplay(rep)}
                        title="Export replay JSON"
                        aria-label={`Export ${rep.name}`}
                      >
                        <Download size={12} />
                      </button>

                      {deletingId === rep.id ? (
                        <button
                          type="button"
                          className="cyber-btn cyber-btn--danger cyber-btn--compact"
                          onClick={() => {
                            soundEngine.playClick();
                            onReplaysChange(deleteReplayRecord(replays, rep.id));
                            setDeletingId(null);
                          }}
                        >
                          DEL
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="util-btn"
                          onClick={() => setDeletingId(rep.id)}
                          title="Delete replay"
                          aria-label={`Delete ${rep.name}`}
                        >
                          <Trash2 size={12} color="#FF3B6B" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      )}
    </section>
  );
};
