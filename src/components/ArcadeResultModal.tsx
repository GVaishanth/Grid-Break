import React from 'react';
import {
  ArrowRight,
  Award,
  Grid3X3,
  Home,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import type {
  EndlessStageScoreBreakdown,
  TimeAttackScoreBreakdown,
} from '../game/arcadeModes';
import type { TimeAttackMedal } from '../game/types';
import { formatTime } from './GameHUD';
import { createPortal } from 'react-dom';

const MEDAL_COLORS: Record<TimeAttackMedal, string> = {
  NONE: '#587094',
  BRONZE: '#D98A4E',
  SILVER: '#CBD5E1',
  GOLD: '#FFD166',
  PLATINUM: '#00E5FF',
};

export interface EndlessStageClearModalProps {
  kind: 'endless_stage_clear';
  stageNumber: number;
  tier: string;
  stageBreakdown: EndlessStageScoreBreakdown;
  cumulativeScore: number;
  totalMoves: number;
  totalTime: number;
  onContinueNext: () => void;
  onEndRun: () => void;
}

export interface EndlessRunOverModalProps {
  kind: 'endless_run_over';
  levelsCleared: number;
  runScore: number;
  totalMoves: number;
  totalTime: number;
  seed: string;
  isNewRecord: boolean;
  reason: string;
  onNewRun: () => void;
  onHub: () => void;
  onHome: () => void;
}

export interface TimeAttackResultModalProps {
  kind: 'time_attack_result';
  setName: string;
  won: boolean;
  puzzlesCleared: number;
  totalPuzzles: number;
  elapsedSeconds: number;
  totalMoves: number;
  breakdown: TimeAttackScoreBreakdown;
  isNewBest: boolean;
  failureLabel?: string;
  onRestart: () => void;
  onHub: () => void;
  onHome: () => void;
}

type ArcadeResultModalProps =
  | EndlessStageClearModalProps
  | EndlessRunOverModalProps
  | TimeAttackResultModalProps;

export const ArcadeResultModal: React.FC<ArcadeResultModalProps> = (props) => {
  if (props.kind === 'endless_stage_clear') {
    return (
      createPortal(
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Endless Stage Cleared">
          <div className="modal-card modal-card--win">
            <div className="modal-header-block">
              <span className="modal-card__eyebrow">
                ENDLESS STAGE {props.stageNumber} // {props.tier}
              </span>
              <h2 className="modal-card__title">STAGE CLEARED</h2>
              <p className="modal-card__subtitle">
                Streak Multiplier: {props.stageBreakdown.multiplier}×
              </p>
            </div>
  
            <div className="score-breakdown">
              <div className="score-row">
                <span>STAGE BASE</span>
                <span className="score-row__val">+{props.stageBreakdown.stageBase.toLocaleString()}</span>
              </div>
              <div className="score-row">
                <span>EFFICIENCY &amp; SPEED</span>
                <span className="score-row__val">
                  +{(props.stageBreakdown.efficiencyBonus + props.stageBreakdown.speedBonus).toLocaleString()}
                </span>
              </div>
              {props.stageBreakdown.hintPenalty > 0 && (
                <div className="score-row">
                  <span>HINT PENALTY</span>
                  <span className="score-row__val score-row__val--penalty">
                    -{props.stageBreakdown.hintPenalty.toLocaleString()}
                  </span>
                </div>
              )}
              <div className="score-row">
                <span>STAGE SCORE ({props.stageBreakdown.multiplier}×)</span>
                <span className="score-row__val" style={{ color: 'var(--neon-cyan)' }}>
                  +{props.stageBreakdown.stageScore.toLocaleString()}
                </span>
              </div>
              <div className="score-row score-row--total">
                <span>RUN TOTAL</span>
                <span className="score-row__val">{props.cumulativeScore.toLocaleString()}</span>
              </div>
            </div>
  
            <div className="modal-actions">
              <button
                type="button"
                className="cyber-btn cyber-btn--success"
                onClick={props.onContinueNext}
              >
                NEXT STAGE (LVL {props.stageNumber + 1})
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="cyber-btn"
                onClick={props.onEndRun}
              >
                BANK SCORE &amp; END RUN
              </button>
            </div>
          </div>
        </div>
        ,
        document.body
      )
    );
  }

  if (props.kind === 'endless_run_over') {
    return (
      createPortal(
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Endless Run Complete">
          <div className={`modal-card ${props.levelsCleared > 0 ? 'modal-card--pause' : 'modal-card--fail'}`}>
            <div className="modal-header-block">
              <span className="modal-card__eyebrow">
                ENDLESS RUN // SEED {props.seed}
              </span>
              <h2 className="modal-card__title">RUN COMPLETE</h2>
              <p className="modal-card__subtitle">{props.reason}</p>
            </div>
  
            {props.isNewRecord && (
              <div className="arcade-pb-badge">
                <Trophy size={15} color="#39FF88" />
                NEW PERSONAL RECORD!
              </div>
            )}
  
            <div className="modal-inline-stats">
              <div>
                <span>CLEARED</span>
                <strong style={{ color: 'var(--neon-green)' }}>LVL {props.levelsCleared}</strong>
              </div>
              <div>
                <span>MOVES</span>
                <strong>{props.totalMoves}</strong>
              </div>
              <div>
                <span>TIME</span>
                <strong>{formatTime(props.totalTime)}</strong>
              </div>
            </div>
  
            <div className="score-breakdown">
              <div className="score-row score-row--total" style={{ borderTop: 'none', marginTop: 0, paddingTop: 0 }}>
                <span>FINAL RUN SCORE</span>
                <span className="score-row__val">{props.runScore.toLocaleString()}</span>
              </div>
            </div>
  
            <div className="modal-actions">
              <button
                type="button"
                className="cyber-btn cyber-btn--primary"
                onClick={props.onNewRun}
              >
                <RotateCcw size={15} />
                NEW ENDLESS RUN
              </button>
  
              <div className="modal-actions__row">
                <button type="button" className="cyber-btn" onClick={props.onHub}>
                  <Grid3X3 size={15} />
                  ENDLESS
                </button>
                <button type="button" className="cyber-btn" onClick={props.onHome}>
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

  // Time Attack Result
  const medalColor = MEDAL_COLORS[props.breakdown.medal];
  return (
    createPortal(
      <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Time Attack Result">
        <div className={`modal-card ${props.won ? 'modal-card--win' : 'modal-card--fail'}`}>
          <div className="modal-header-block">
            <span className="modal-card__eyebrow">TIME ATTACK // {props.setName}</span>
            <h2 className="modal-card__title">
              {props.won ? 'GAUNTLET CLEARED' : 'GAUNTLET FAILED'}
            </h2>
            <p className="modal-card__subtitle">
              {props.won
                ? `Cleared all ${props.totalPuzzles} circuits in ${formatTime(props.elapsedSeconds)}.`
                : props.failureLabel ?? `Cleared ${props.puzzlesCleared}/${props.totalPuzzles} circuits before time expired.`}
            </p>
          </div>
  
          {props.won && (
            <div className="ta-medal-showcase" style={{ color: medalColor, borderColor: medalColor }}>
              <Award size={26} />
              <span>{props.breakdown.medal} MEDAL</span>
            </div>
          )}
  
          {props.won && props.isNewBest && (
            <div className="arcade-pb-badge">
              <Trophy size={15} color="#39FF88" />
              NEW PERSONAL BEST!
            </div>
          )}
  
          {props.won ? (
            <div className="score-breakdown">
              <div className="score-row">
                <span>GAUNTLET CLEAR</span>
                <span className="score-row__val">+{props.breakdown.clearBase.toLocaleString()}</span>
              </div>
              <div className="score-row">
                <span>CLOCK BONUS</span>
                <span className="score-row__val">+{props.breakdown.timeRemainingBonus.toLocaleString()}</span>
              </div>
              <div className="score-row">
                <span>EFFICIENCY ({props.totalMoves} MOVES)</span>
                <span className="score-row__val">+{props.breakdown.moveBonus.toLocaleString()}</span>
              </div>
              <div className="score-row">
                <span>MEDAL BONUS</span>
                <span className="score-row__val">+{props.breakdown.medalBonus.toLocaleString()}</span>
              </div>
              {props.breakdown.hintPenalty > 0 && (
                <div className="score-row">
                  <span>HINT PENALTY</span>
                  <span className="score-row__val score-row__val--penalty">
                    -{props.breakdown.hintPenalty.toLocaleString()}
                  </span>
                </div>
              )}
              <div className="score-row score-row--total">
                <span>FINAL SCORE</span>
                <span className="score-row__val">{props.breakdown.totalScore.toLocaleString()}</span>
              </div>
            </div>
          ) : (
            <div className="modal-inline-stats modal-inline-stats--two">
              <div>
                <span>CLEARED</span>
                <strong>
                  {props.puzzlesCleared}/{props.totalPuzzles}
                </strong>
              </div>
              <div>
                <span>TOTAL MOVES</span>
                <strong>{props.totalMoves}</strong>
              </div>
            </div>
          )}
  
          <div className="modal-actions">
            <button
              type="button"
              className="cyber-btn cyber-btn--primary"
              onClick={props.onRestart}
            >
              <RotateCcw size={15} />
              RESTART GAUNTLET
            </button>
  
            <div className="modal-actions__row">
              <button type="button" className="cyber-btn" onClick={props.onHub}>
                <Grid3X3 size={15} />
                GAUNTLETS
              </button>
              <button type="button" className="cyber-btn" onClick={props.onHome}>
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
