import React from 'react';
import {
  Activity,
  Clock,
  Footprints,
  Lightbulb,
  Pause,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import { LEVELS } from '../game/levels';
import type { DailyAttemptMode, GameStatus, LevelConfig } from '../game/types';

interface GameHUDProps {
  level: LevelConfig;
  remainingSeconds: number;
  moves: number;
  liveScore: number;
  remainingHints: number;
  status: GameStatus;
  signalTraceMode?: boolean;
  dailyMeta?: { challengeNumber: number; attemptMode: DailyAttemptMode } | null;
  arcadeMeta?: { pill: string; badge: string; badgeVariant: 'cyan' | 'green' | 'amber'; disableRestart?: boolean } | null;
  onToggleSignalTrace?: () => void;
  onHint: () => void;
  onPause: () => void;
  onRestart: () => void;
}

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  level,
  remainingSeconds,
  moves,
  liveScore,
  remainingHints,
  status,
  signalTraceMode = false,
  dailyMeta = null,
  arcadeMeta = null,
  onToggleSignalTrace,
  onHint,
  onPause,
  onRestart,
}) => {
  const isOfficialDaily = dailyMeta?.attemptMode === 'official';
  const disableRestart = isOfficialDaily || Boolean(arcadeMeta?.disableRestart);
  const timeState =
    remainingSeconds <= 10
      ? 'hud-metric--danger'
      : remainingSeconds <= 20
        ? 'hud-metric--warn'
        : '';

  const movesLeft = level.maxMoves - moves;
  const moveState =
    movesLeft <= 3
      ? 'hud-metric--danger'
      : movesLeft <= 6
        ? 'hud-metric--warn'
        : '';

  const isPlaying = status === 'playing';

  return (
    <header className="hud cyber-panel">
      <div className="hud__top-row">
        <div className="hud__level-info">
          <span className="hud__level-pill">
            {arcadeMeta
              ? arcadeMeta.pill
              : dailyMeta
                ? `DAILY #${dailyMeta.challengeNumber}`
                : `LVL ${String(level.id).padStart(2, '0')} / ${LEVELS.length}`}
          </span>
          {arcadeMeta && (
            <span
              className={`hud__mode-badge ${
                arcadeMeta.badgeVariant === 'green'
                  ? 'hud__mode-badge--official'
                  : arcadeMeta.badgeVariant === 'amber'
                    ? 'hud__mode-badge--practice'
                    : 'hud__mode-badge--cyan'
              }`}
            >
              {arcadeMeta.badge}
            </span>
          )}
          {!arcadeMeta && dailyMeta && (
            <span
              className={`hud__mode-badge ${
                isOfficialDaily ? 'hud__mode-badge--official' : 'hud__mode-badge--practice'
              }`}
            >
              {isOfficialDaily ? 'OFFICIAL' : 'PRACTICE'}
            </span>
          )}
          <span className="hud__level-name">{level.name}</span>
        </div>

        <div className="hud__controls">
          {onToggleSignalTrace && (
            <button
              type="button"
              className={`hud-icon-btn ${signalTraceMode ? 'hud-icon-btn--trace-on' : ''}`}
              onClick={onToggleSignalTrace}
              aria-pressed={signalTraceMode}
              title="Toggle Signal Trace overlay (T)"
            >
              <Activity size={15} />
              <span>TRACE</span>
            </button>
          )}

          <button
            type="button"
            className="hud-icon-btn hud-icon-btn--hint"
            onClick={onHint}
            disabled={!isPlaying || remainingHints <= 0}
            title="Auto-align the next circuit tile (H)"
          >
            <Lightbulb size={15} />
            <span>HINT</span>
            <strong>({remainingHints})</strong>
          </button>

          <button
            type="button"
            className="hud-icon-btn"
            onClick={onRestart}
            disabled={disableRestart && isPlaying}
            title={
              isOfficialDaily
                ? 'One official attempt per day — Practice unlocks afterwards'
                : arcadeMeta?.disableRestart
                  ? 'Pause to end your Endless run cleanly'
                  : 'Restart (R)'
            }
          >
            <RotateCcw size={15} />
            <span>RESTART</span>
          </button>

          <button
            type="button"
            className="hud-icon-btn"
            onClick={onPause}
            disabled={status === 'won' || status === 'failed'}
            title="Pause game (Esc)"
          >
            <Pause size={15} />
            <span>PAUSE</span>
          </button>
        </div>
      </div>

      <div className="hud__metrics">
        <div className={`hud-metric ${timeState}`}>
          <span className="hud-metric__label">
            <Clock size={12} /> TIMER
          </span>
          <div className="hud-metric__value">{formatTime(remainingSeconds)}</div>
        </div>

        <div className={`hud-metric ${moveState}`}>
          <span className="hud-metric__label">
            <Footprints size={12} /> MOVES
          </span>
          <div className="hud-metric__value">
            {moves}
            <span className="hud-metric__sub">
              / {level.maxMoves} (PAR {level.parMoves})
            </span>
          </div>
        </div>

        <div className="hud-metric">
          <span className="hud-metric__label">
            <Trophy size={12} /> SCORE
          </span>
          <div className="hud-metric__value" style={{ color: 'var(--neon-cyan)' }}>
            {liveScore.toLocaleString()}
          </div>
        </div>

        <div className="hud-metric">
          <span className="hud-metric__label">
            <Lightbulb size={12} /> HINTS LEFT
          </span>
          <div className="hud-metric__value" style={{ color: 'var(--neon-green)' }}>
            {remainingHints}
            <span className="hud-metric__sub">/ 3</span>
          </div>
        </div>
      </div>
    </header>
  );
};
