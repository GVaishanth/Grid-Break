import React from 'react';
import { ArrowLeft, Award, Clock, Play, Timer } from 'lucide-react';
import { TIME_ATTACK_SETS } from '../game/arcadeModes';
import type { TimeAttackMedal, TimeAttackRecord } from '../game/types';
import { formatTime } from './GameHUD';

interface TimeAttackHubProps {
  records: Record<string, TimeAttackRecord>;
  onStartSet: (setId: string) => void;
  onBack: () => void;
}

const MEDAL_COLORS: Record<TimeAttackMedal, string> = {
  NONE: '#587094',
  BRONZE: '#D98A4E',
  SILVER: '#CBD5E1',
  GOLD: '#FFD166',
  PLATINUM: '#00E5FF',
};

export const TimeAttackHub: React.FC<TimeAttackHubProps> = ({
  records,
  onStartSet,
  onBack,
}) => {
  return (
    <section
      className="subscreen-shell subscreen-shell--wide screen-transition"
      aria-label="Time Attack"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">FIXED GAUNTLETS // CONTINUOUS COUNTDOWN</span>
          <h2 className="subscreen-title">TIME ATTACK</h2>
        </div>

        <button type="button" className="util-btn" onClick={onBack}>
          <ArrowLeft size={14} />
          <span>HOME</span>
        </button>
      </header>

      <div className="ta-sets-grid">
        {TIME_ATTACK_SETS.map((setDef) => {
          const rec = records[setDef.id];
          const medal = rec?.bestMedal ?? 'NONE';
          return (
            <div key={setDef.id} className="ta-card">
              <div className="ta-card__head">
                <div>
                  <span className={`difficulty-label difficulty-label--${setDef.difficulty}`}>
                    {setDef.difficulty} · {setDef.puzzleCount} CIRCUITS
                  </span>
                  <h3 className="ta-card__title">{setDef.name}</h3>
                </div>

                <span
                  className="ta-medal-pill"
                  style={{
                    color: MEDAL_COLORS[medal],
                    borderColor: MEDAL_COLORS[medal],
                  }}
                >
                  <Award size={14} />
                  {medal === 'NONE' ? 'NO MEDAL' : medal}
                </span>
              </div>

              <p className="ta-card__desc">{setDef.subtitle}</p>

              <div className="ta-thresholds">
                <span>
                  <Timer size={12} color="var(--neon-cyan)" /> LIMIT{' '}
                  <strong>{formatTime(setDef.countdownSeconds)}</strong>
                </span>
                <span>PLAT ≤ {formatTime(setDef.medalThresholds.platinumTime)}</span>
                <span>GOLD ≤ {formatTime(setDef.medalThresholds.goldTime)}</span>
                <span>SILV ≤ {formatTime(setDef.medalThresholds.silverTime)}</span>
              </div>

              <div className="ta-best-strip">
                <div>
                  <span>BEST TIME</span>
                  <strong>
                    {rec?.bestTimeSeconds != null ? formatTime(rec.bestTimeSeconds) : '—'}
                  </strong>
                </div>
                <div>
                  <span>BEST SCORE</span>
                  <strong style={{ color: 'var(--neon-cyan)' }}>
                    {rec?.bestScore ? rec.bestScore.toLocaleString() : '—'}
                  </strong>
                </div>
                <div>
                  <span>BEST MOVES</span>
                  <strong>{rec?.bestMoves != null ? rec.bestMoves : '—'}</strong>
                </div>
              </div>

              <button
                type="button"
                className="cyber-btn cyber-btn--primary"
                onClick={() => onStartSet(setDef.id)}
              >
                <Play size={15} />
                {rec ? 'RETRY GAUNTLET' : 'START GAUNTLET'}
              </button>
            </div>
          );
        })}
      </div>

      <p className="rail-note" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Clock size={14} color="var(--neon-cyan)" />
        <span>
          Time Attack uses fixed deterministic puzzle sets and a single continuous countdown clock.
          Records are stored separately from Campaign progress.
        </span>
      </p>
    </section>
  );
};
