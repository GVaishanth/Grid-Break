import React from 'react';
import {
  ArrowRight,
  Film,
  Grid3X3,
  Home,
  Lock,
  RotateCcw,
  Star,
} from 'lucide-react';
import type {
  DailyAttemptMode,
  FailureReason,
  LevelConfig,
  ScoreBreakdown,
} from '../game/types';
import { formatTime } from './GameHUD';
import { createPortal } from 'react-dom';

interface WinScreenProps {
  mode: 'won' | 'failed';
  level: LevelConfig;
  hasNextLevel: boolean;
  nextLevelUnlocked?: boolean;
  nextLevelRequiredStars?: number;
  nextLevelStarsNeeded?: number;
  dailyMeta?: { challengeNumber: number; attemptMode: DailyAttemptMode } | null;
  moves: number;
  elapsedSeconds: number;
  scoreBreakdown: ScoreBreakdown | null;
  failureReason: FailureReason;
  onNextLevel: () => void;
  onRetry: () => void;
  onWatchReplay?: () => void;
  onLevelSelect: () => void;
  onMainMenu: () => void;
}

export const WinScreen: React.FC<WinScreenProps> = ({
  mode,
  level,
  hasNextLevel,
  nextLevelUnlocked = true,
  nextLevelRequiredStars = 0,
  nextLevelStarsNeeded = 0,
  dailyMeta = null,
  moves,
  elapsedSeconds,
  scoreBreakdown,
  failureReason,
  onNextLevel,
  onRetry,
  onWatchReplay,
  onLevelSelect,
  onMainMenu,
}) => {
  const isDaily = dailyMeta !== null;
  const isOfficialDaily = dailyMeta?.attemptMode === 'official';
  if (mode === 'failed') {
    const headline =
      failureReason === 'timeout'
        ? 'POWER GRID TIMEOUT'
        : 'MOVE LIMIT EXCEEDED';
    const description =
      failureReason === 'timeout'
        ? 'The circuit destabilized before electricity reached the destination core.'
        : `All ${level.maxMoves} allocated moves were used before completing the circuit.`;

    return (
      createPortal(
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Game Over">
          <div className="modal-card modal-card--fail">
            <div className="modal-header-block">
              <span className="modal-card__eyebrow">
                {isDaily
                  ? `DAILY #${dailyMeta.challengeNumber} // ${isOfficialDaily ? 'OFFICIAL ATTEMPT FAILED' : 'PRACTICE RUN FAILED'}`
                  : `LEVEL ${String(level.id).padStart(2, '0')} // GAME OVER`}
              </span>
              <h2 className="modal-card__title">{headline}</h2>
              <p className="modal-card__subtitle">
                {isDaily && isOfficialDaily
                  ? `${description} Practice Mode is now available.`
                  : description}
              </p>
            </div>
  
            <div className="modal-inline-stats modal-inline-stats--two">
              <div>
                <span>MOVES USED</span>
                <strong>
                  {moves}/{level.maxMoves}
                </strong>
              </div>
              <div>
                <span>TIME ELAPSED</span>
                <strong>{formatTime(elapsedSeconds)}</strong>
              </div>
            </div>
  
            <div className="modal-actions">
              <button
                type="button"
                className="cyber-btn cyber-btn--primary"
                onClick={onRetry}
              >
                <RotateCcw size={16} />
                {isDaily ? 'PLAY PRACTICE MODE' : 'RETRY LEVEL'}
              </button>
  
              <div className="modal-actions__row">
                <button
                  type="button"
                  className="cyber-btn"
                  onClick={onLevelSelect}
                >
                  <Grid3X3 size={15} />
                  {isDaily ? 'DAILY HUB' : 'LEVELS'}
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
  }

  const stars = scoreBreakdown?.stars ?? 1;
  const canAdvance = !isDaily && hasNextLevel && nextLevelUnlocked;

  return (
    createPortal(
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Level Complete">
        <div className="modal-card modal-card--win">
          <div className="modal-header-block">
            <span className="modal-card__eyebrow">
              {isDaily
                ? `DAILY #${dailyMeta.challengeNumber} // ${isOfficialDaily ? 'OFFICIAL RECORD SAVED' : 'PRACTICE COMPLETE'}`
                : `LEVEL ${String(level.id).padStart(2, '0')} // CIRCUIT ONLINE`}
            </span>
            <h2 className="modal-card__title">
              {isDaily
                ? isOfficialDaily
                  ? 'DAILY CLEARED'
                  : 'PRACTICE CLEARED'
                : hasNextLevel
                  ? 'GRID BREACHED'
                  : 'ALL SECTORS CLEARED'}
            </h2>
            <p className="modal-card__subtitle">
              {isDaily && !isOfficialDaily
                ? 'Practice run complete — your official daily record remains unchanged.'
                : `${level.name} — ${stars === 3 ? 'Optimal efficiency achieved.' : 'Power link stabilized.'}`}
            </p>
          </div>
  
          <div className="stars-showcase" aria-label={`Earned ${stars} out of 3 stars`}>
            {[1, 2, 3].map((idx) => {
              const earned = idx <= stars;
              return (
                <div
                  key={idx}
                  className={`star-item ${earned ? 'star-item--earned' : ''}`}
                  style={{ animationDelay: `${(idx - 1) * 0.12}s` }}
                >
                  <Star
                    size={idx === 2 ? 44 : 34}
                    fill={earned ? '#39FF88' : 'none'}
                    color={earned ? '#39FF88' : '#314569'}
                    strokeWidth={2}
                  />
                </div>
              );
            })}
          </div>
  
          {scoreBreakdown && (
            <div className="score-breakdown">
              <div className="score-row">
                <span>BASE CLEAR</span>
                <span className="score-row__val">
                  +{scoreBreakdown.baseScore.toLocaleString()}
                </span>
              </div>
              <div className="score-row">
                <span>
                  EFFICIENCY ({moves} / PAR {level.parMoves})
                </span>
                <span className="score-row__val">
                  +{scoreBreakdown.moveBonus.toLocaleString()}
                </span>
              </div>
              <div className="score-row">
                <span>SPEED ({formatTime(elapsedSeconds)})</span>
                <span className="score-row__val">
                  +{scoreBreakdown.timeBonus.toLocaleString()}
                </span>
              </div>
              {scoreBreakdown.hintPenalty > 0 && (
                <div className="score-row">
                  <span>HINT PENALTY</span>
                  <span className="score-row__val score-row__val--penalty">
                    -{scoreBreakdown.hintPenalty.toLocaleString()}
                  </span>
                </div>
              )}
              <div className="score-row score-row--total">
                <span>TOTAL SCORE</span>
                <span className="score-row__val">
                  {scoreBreakdown.totalScore.toLocaleString()}
                </span>
              </div>
            </div>
          )}
  
          {!isDaily && hasNextLevel && !nextLevelUnlocked && (
            <div className="star-gate-notice" role="status">
              <Lock size={14} color="#FFB020" />
              <span>
                Level {String(level.id + 1).padStart(2, '0')} requires {nextLevelRequiredStars} total
                stars — earn {nextLevelStarsNeeded} more star{nextLevelStarsNeeded === 1 ? '' : 's'}{' '}
                to unlock.
              </span>
            </div>
          )}
  
          <div className="modal-actions">
            {canAdvance && (
              <button
                type="button"
                className="cyber-btn cyber-btn--success"
                onClick={onNextLevel}
              >
                NEXT LEVEL
                <ArrowRight size={16} />
              </button>
            )}
  
            {onWatchReplay && (
              <button
                type="button"
                className="cyber-btn"
                onClick={onWatchReplay}
              >
                <Film size={15} />
                WATCH REPLAY
              </button>
            )}
  
            <button
              type="button"
              className={`cyber-btn ${!canAdvance ? 'cyber-btn--primary' : ''}`}
              onClick={onRetry}
            >
              <RotateCcw size={15} />
              {isDaily ? 'PLAY PRACTICE AGAIN' : 'REPLAY LEVEL'}
            </button>
  
            <div className="modal-actions__row">
              <button
                type="button"
                className="cyber-btn"
                onClick={onLevelSelect}
              >
                <Grid3X3 size={15} />
                {isDaily ? 'DAILY HUB' : 'LEVELS'}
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
