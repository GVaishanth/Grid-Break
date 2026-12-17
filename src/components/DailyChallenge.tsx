import React from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Flame,
  Play,
  RotateCcw,
  Star,
  Trophy,
} from 'lucide-react';
import { formatCountdown } from '../game/daily';
import type {
  DailyPuzzleConfig,
  DailyRecord,
  DailyStats,
  TileType,
} from '../game/types';
import { formatTime } from './GameHUD';

interface DailyChallengeProps {
  puzzle: DailyPuzzleConfig;
  todayRecord: DailyRecord | null;
  stats: DailyStats;
  msUntilNext: number;
  onStartOfficial: () => void;
  onStartPractice: () => void;
  onBack: () => void;
}

const MECHANIC_LABELS: Partial<Record<TileType, string>> = {
  switch: 'SWITCH',
  splitter: 'SPLITTER',
  diode: 'DIODE',
  inverter: 'INVERTER',
  and_gate: 'AND GATE',
  xor_gate: 'XOR GATE',
  teleporter: 'TELEPORTER',
  capacitor: 'CAPACITOR',
};

export const DailyChallenge: React.FC<DailyChallengeProps> = ({
  puzzle,
  todayRecord,
  stats,
  msUntilNext,
  onStartOfficial,
  onStartPractice,
  onBack,
}) => {
  const hasAttemptedToday = todayRecord !== null;
  const completedToday = Boolean(todayRecord?.completed);
  const mechanics = (puzzle.introducedMechanics ?? [])
    .map((m) => MECHANIC_LABELS[m])
    .filter((label): label is string => Boolean(label));

  return (
    <section
      className="subscreen-shell subscreen-shell--wide screen-transition"
      aria-label="Daily Circuit Challenge"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">
            DAILY CIRCUIT // UTC {puzzle.dateKey}
          </span>
          <h2 className="subscreen-title">
            CHALLENGE #{puzzle.challengeNumber}
          </h2>
        </div>

        <div className="subscreen-header__actions">
          <span className="daily-countdown-pill" title="Time until next UTC Daily Circuit">
            <Clock size={14} color="var(--neon-cyan)" />
            <span>NEXT IN {formatCountdown(msUntilNext)}</span>
          </span>

          <button type="button" className="util-btn" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>HOME</span>
          </button>
        </div>
      </header>

      <div className="daily-layout">
        {/* Left: Today's Challenge Briefing & Attempt CTA */}
        <div className="daily-briefing">
          <div className="daily-briefing__top">
            <span className="daily-tier-tag">{puzzle.tierLabel}</span>
            <span className={`difficulty-label difficulty-label--${puzzle.difficulty}`}>
              {puzzle.difficulty}
            </span>
          </div>

          <h3 className="daily-briefing__name">{puzzle.name}</h3>
          <p className="daily-briefing__desc">{puzzle.subtitle}</p>

          {mechanics.length > 0 && (
            <div className="daily-mechanics-row" aria-label="Featured Mechanics">
              {mechanics.map((label) => (
                <span key={label} className="daily-mechanic-chip">
                  {label}
                </span>
              ))}
            </div>
          )}

          <div className="daily-specs-strip">
            <div>
              <span>PAR MOVES</span>
              <strong>{puzzle.parMoves}</strong>
            </div>
            <div>
              <span>MOVE LIMIT</span>
              <strong>{puzzle.maxMoves}</strong>
            </div>
            <div>
              <span>TIME LIMIT</span>
              <strong>{formatTime(puzzle.timeLimit)}</strong>
            </div>
          </div>

          {/* Official Status Banner */}
          {!hasAttemptedToday ? (
            <div className="daily-status-box daily-status-box--ready">
              <Calendar size={16} color="var(--neon-cyan)" />
              <div>
                <strong>Official Attempt Ready</strong>
                <p>
                  You get one official attempt per UTC day for your daily record and streak.
                  Practice runs unlock afterwards without changing your official result.
                </p>
              </div>
            </div>
          ) : completedToday && todayRecord ? (
            <div className="daily-status-box daily-status-box--cleared">
              <CheckCircle2 size={18} color="var(--neon-green)" />
              <div className="daily-record-summary">
                <div className="daily-record-summary__head">
                  <strong>Official Record Locked</strong>
                  <span className="daily-record-stars" aria-label={`${todayRecord.stars} of 3 stars`}>
                    {[1, 2, 3].map((idx) => (
                      <Star
                        key={idx}
                        size={14}
                        fill={idx <= todayRecord.stars ? '#39FF88' : 'none'}
                        color={idx <= todayRecord.stars ? '#39FF88' : '#314463'}
                      />
                    ))}
                  </span>
                </div>
                <p>
                  {todayRecord.score.toLocaleString()} pts · {todayRecord.moves} moves ·{' '}
                  {formatTime(todayRecord.elapsedSeconds)} · {todayRecord.hintsUsed} hint
                  {todayRecord.hintsUsed === 1 ? '' : 's'}
                </p>
              </div>
            </div>
          ) : (
            <div className="daily-status-box daily-status-box--attempted">
              <RotateCcw size={16} color="var(--neon-amber)" />
              <div>
                <strong>Official Attempt Recorded (Incomplete)</strong>
                <p>
                  Today&apos;s official slot is locked. You can replay in Practice Mode as many
                  times as you like without affecting your official daily record.
                </p>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="daily-cta-stack">
            {!hasAttemptedToday ? (
              <button
                type="button"
                className="arcade-btn arcade-btn--primary"
                onClick={onStartOfficial}
              >
                <span className="arcade-btn__left">
                  <Play size={18} />
                  <span>START OFFICIAL ATTEMPT</span>
                </span>
                <span className="arcade-btn__meta">1 OFFICIAL RUN</span>
              </button>
            ) : (
              <button
                type="button"
                className="arcade-btn arcade-btn--daily"
                onClick={onStartPractice}
              >
                <span className="arcade-btn__left">
                  <RotateCcw size={17} />
                  <span>PLAY PRACTICE MODE</span>
                </span>
                <span className="arcade-btn__meta">RECORD PROTECTED</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Persistent Daily Statistics Rail */}
        <aside className="daily-stats-rail" aria-label="Daily Challenge Statistics">
          <div className="daily-stats-rail__head">
            <span className="rail-label">DAILY TELEMETRY</span>
            <span className="daily-streak-badge">
              <Flame size={14} color={stats.currentStreak > 0 ? '#FFB020' : '#61789C'} />
              {stats.currentStreak} DAY{stats.currentStreak === 1 ? '' : 'S'}
            </span>
          </div>

          <dl className="rail-list">
            <div className="rail-row">
              <dt className="rail-label">CHALLENGES COMPLETED</dt>
              <dd className="rail-val rail-val--green">{stats.completedCount}</dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">CURRENT STREAK</dt>
              <dd className="rail-val">
                {stats.currentStreak}
                <span> DAYS</span>
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">LONGEST STREAK</dt>
              <dd className="rail-val">
                {stats.longestStreak}
                <span> DAYS</span>
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">BEST MOVES</dt>
              <dd className="rail-val rail-val--cyan">
                {stats.bestMoves !== null ? stats.bestMoves : '—'}
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">BEST TIME</dt>
              <dd className="rail-val rail-val--cyan">
                {stats.bestTime !== null ? formatTime(stats.bestTime) : '—'}
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">AVG PERFORMANCE</dt>
              <dd className="rail-val">
                {stats.completedCount > 0 ? (
                  <>
                    <Trophy size={13} color="var(--neon-amber)" />
                    {stats.averageStars.toFixed(1)}★
                    <span> · {stats.averageScore.toLocaleString()}</span>
                  </>
                ) : (
                  '—'
                )}
              </dd>
            </div>
          </dl>

          <p className="rail-note">
            Challenge seeds reset daily at 00:00 UTC so every player worldwide solves the same
            verified circuit.
          </p>
        </aside>
      </div>
    </section>
  );
};
