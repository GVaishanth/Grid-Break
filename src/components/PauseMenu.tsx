import React from 'react';
import {
  Grid3X3,
  Home,
  Play,
  RotateCcw,
  Settings as SettingsIcon,
} from 'lucide-react';
import type { DailyAttemptMode, LevelConfig } from '../game/types';
import { formatTime } from './GameHUD';
import { createPortal } from 'react-dom';

interface PauseMenuProps {
  level: LevelConfig;
  remainingSeconds: number;
  moves: number;
  liveScore: number;
  dailyMeta?: { challengeNumber: number; attemptMode: DailyAttemptMode } | null;
  modeContext?: { eyebrow: string; hubLabel: string; restartLabel?: string; disableRestart?: boolean; onEndRun?: () => void } | null;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onLevelSelect: () => void;
  onMainMenu: () => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  level,
  remainingSeconds,
  moves,
  liveScore,
  dailyMeta = null,
  modeContext = null,
  onResume,
  onRestart,
  onOpenSettings,
  onLevelSelect,
  onMainMenu,
}) => {
  const isOfficialDaily = dailyMeta?.attemptMode === 'official';
  const disableRestart = isOfficialDaily || Boolean(modeContext?.disableRestart);

  return (
    createPortal(
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Game Paused">
        <div className="modal-card modal-card--pause">
          <div className="modal-header-block">
            <span className="modal-card__eyebrow">
              {modeContext
                ? modeContext.eyebrow
                : dailyMeta
                  ? `DAILY #${dailyMeta.challengeNumber} // ${isOfficialDaily ? 'OFFICIAL ATTEMPT' : 'PRACTICE MODE'}`
                  : `SECTOR ${String(level.id).padStart(2, '0')} // ${level.name}`}
            </span>
            <h2 className="modal-card__title">PAUSED</h2>
          </div>
  
          <div className="modal-inline-stats">
            <div>
              <span>TIME</span>
              <strong>{formatTime(remainingSeconds)}</strong>
            </div>
            <div>
              <span>MOVES</span>
              <strong>
                {moves}/{level.maxMoves}
              </strong>
            </div>
            <div>
              <span>SCORE</span>
              <strong style={{ color: 'var(--neon-cyan)' }}>{liveScore.toLocaleString()}</strong>
            </div>
          </div>
  
          <div className="modal-actions">
            <button
              type="button"
              className="cyber-btn cyber-btn--primary"
              onClick={onResume}
            >
              <Play size={16} />
              RESUME
            </button>
  
            {modeContext?.onEndRun ? (
              <button
                type="button"
                className="cyber-btn cyber-btn--danger"
                onClick={modeContext.onEndRun}
              >
                END RUN &amp; SAVE RECORD
              </button>
            ) : (
              <button
                type="button"
                className="cyber-btn"
                onClick={onRestart}
                disabled={disableRestart}
                title={isOfficialDaily ? 'Restart is available in Practice Mode' : undefined}
              >
                <RotateCcw size={15} />
                {modeContext?.restartLabel ?? (dailyMeta ? 'RESTART PRACTICE' : 'RESTART LEVEL')}
              </button>
            )}
  
            <button
              type="button"
              className="cyber-btn"
              onClick={onOpenSettings}
            >
              <SettingsIcon size={15} />
              SETTINGS
            </button>
  
            <div className="modal-actions__row">
              <button
                type="button"
                className="cyber-btn"
                onClick={onLevelSelect}
              >
                <Grid3X3 size={15} />
                {modeContext?.hubLabel ?? (dailyMeta ? 'DAILY HUB' : 'LEVELS')}
              </button>
  
              <button
                type="button"
                className="cyber-btn"
                onClick={onMainMenu}
              >
                <Home size={15} />
                HOME
              </button>
            </div>
          </div>
        </div>
      </div>
      ,
      document.body
    )
  );
};
