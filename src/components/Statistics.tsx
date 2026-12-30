import React from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Clock,
  Flame,
  Footprints,
  Infinity as InfinityIcon,
  Lightbulb,
  Star,
} from 'lucide-react';
import { formatPlaytime } from '../game/achievements';
import type { PlayerStatisticsSnapshot } from '../game/types';

interface StatisticsProps {
  stats: PlayerStatisticsSnapshot;
  onOpenAchievements: () => void;
  onBack: () => void;
}

export const Statistics: React.FC<StatisticsProps> = ({
  stats,
  onOpenAchievements,
  onBack,
}) => {
  return (
    <section
      className="subscreen-shell subscreen-shell--wide screen-transition"
      aria-label="Player Statistics"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">LIFETIME OPERATOR TELEMETRY</span>
          <h2 className="subscreen-title">STATISTICS</h2>
        </div>

        <div className="subscreen-header__actions">
          <button
            type="button"
            className="util-btn util-btn--cyan"
            onClick={onOpenAchievements}
          >
            <Award size={14} />
            <span>
              ACHIEVEMENTS ({stats.achievementsUnlocked}/{stats.achievementsTotal})
            </span>
          </button>

          <button type="button" className="util-btn" onClick={onBack}>
            <ArrowLeft size={14} />
            <span>HOME</span>
          </button>
        </div>
      </header>

      {/* Primary Campaign Completion Banner */}
      <div className="sector-progress-strip">
        <div className="sector-progress-strip__stats">
          <span>
            CAMPAIGN COMPLETION: <strong>{stats.campaignCompletionPct}%</strong>
          </span>
          <span>
            LEVELS COMPLETED:{' '}
            <strong>
              {stats.campaignLevelsCompleted}/{stats.totalCampaignLevels}
            </strong>
          </span>
          <span>
            TOTAL STARS:{' '}
            <strong style={{ color: 'var(--neon-green)' }}>
              {stats.totalStars}/{stats.maxStars}
            </strong>
          </span>
        </div>
        <div className="rail-bar-track" aria-hidden="true">
          <div
            className="rail-bar-fill"
            style={{ width: `${stats.campaignCompletionPct}%` }}
          />
        </div>
      </div>

      {/* Two-Column Architectural Telemetry Breakdown */}
      <div className="stats-columns">
        <div className="stats-group">
          <h3 className="manual-block__title">
            <BarChart3 size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            CORE PERFORMANCE
          </h3>

          <dl className="rail-list">
            <div className="rail-row">
              <dt className="rail-label">
                <Clock size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                TOTAL PLAYTIME
              </dt>
              <dd className="rail-val rail-val--cyan">
                {formatPlaytime(stats.totalPlaytimeSeconds)}
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">
                <Footprints size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                TOTAL MOVES
              </dt>
              <dd className="rail-val">{stats.totalMoves.toLocaleString()}</dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">AVG MOVES / LEVEL</dt>
              <dd className="rail-val">
                {stats.averageMovesPerLevel > 0 ? stats.averageMovesPerLevel : '—'}
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">
                <Lightbulb size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                HINTS USED
              </dt>
              <dd className="rail-val">{stats.hintsUsed}</dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">BEST NO-RESTART STREAK</dt>
              <dd className="rail-val rail-val--green">{stats.bestNoRestartStreak}</dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">TOTAL CLEARS (ALL MODES)</dt>
              <dd className="rail-val">{stats.totalClearsAllModes}</dd>
            </div>
          </dl>
        </div>

        <div className="stats-group">
          <h3 className="manual-block__title">
            <Star size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            MODE &amp; EXPLORATION RECORDS
          </h3>

          <dl className="rail-list">
            <div className="rail-row">
              <dt className="rail-label">
                <Flame size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                DAILY CHALLENGE STREAK
              </dt>
              <dd className="rail-val" style={{ color: 'var(--neon-amber)' }}>
                {stats.dailyCurrentStreak}
                <span> CURRENT · {stats.dailyLongestStreak} BEST</span>
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">DAILY CHALLENGES CLEARED</dt>
              <dd className="rail-val">{stats.dailyCompletedCount}</dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">
                <InfinityIcon size={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                ENDLESS PERSONAL RECORD
              </dt>
              <dd className="rail-val rail-val--cyan">
                {stats.endlessHighestLevel > 0
                  ? `LVL ${stats.endlessHighestLevel}`
                  : '—'}
                {stats.endlessBestScore > 0 && (
                  <span> · {stats.endlessBestScore.toLocaleString()}</span>
                )}
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">TIME ATTACK MEDALS</dt>
              <dd className="rail-val rail-val--green">{stats.timeAttackMedals} / 3</dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">CUSTOM PUZZLES FORGED</dt>
              <dd className="rail-val">{stats.customPuzzlesCreated}</dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">REPLAYS RECORDED</dt>
              <dd className="rail-val">{stats.replaysRecorded}</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
};
