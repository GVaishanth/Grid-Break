import React, { useMemo, useState } from 'react';
import { ArrowLeft, Award, CheckCircle2, Lock } from 'lucide-react';
import { ACHIEVEMENT_CATALOG } from '../game/achievements';
import type { AchievementCategory, ProfileSaveData } from '../game/types';

interface AchievementsProps {
  profile: ProfileSaveData;
  onBack: () => void;
}

const CATEGORY_TABS: Array<{ id: 'all' | AchievementCategory; label: string }> = [
  { id: 'all', label: 'ALL' },
  { id: 'campaign', label: 'CAMPAIGN' },
  { id: 'mechanics', label: 'MECHANICS' },
  { id: 'performance', label: 'PERFORMANCE' },
  { id: 'exploration', label: 'EXPLORATION' },
];

function formatUnlockDate(iso: string | null): string {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export const Achievements: React.FC<AchievementsProps> = ({ profile, onBack }) => {
  const [filter, setFilter] = useState<'all' | AchievementCategory>('all');

  const unlockedCount = useMemo(
    () =>
      ACHIEVEMENT_CATALOG.filter((def) => Boolean(profile.achievements[def.id]?.completed)).length,
    [profile.achievements]
  );

  const completionPct = Math.round((unlockedCount / ACHIEVEMENT_CATALOG.length) * 100);

  const visibleDefs = useMemo(
    () =>
      filter === 'all'
        ? ACHIEVEMENT_CATALOG
        : ACHIEVEMENT_CATALOG.filter((def) => def.category === filter),
    [filter]
  );

  return (
    <section
      className="subscreen-shell subscreen-shell--wide screen-transition"
      aria-label="Achievements"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">OPERATOR COMMENDATIONS // 4 CATEGORIES</span>
          <h2 className="subscreen-title">ACHIEVEMENTS</h2>
        </div>

        <button type="button" className="util-btn" onClick={onBack}>
          <ArrowLeft size={14} />
          <span>HOME</span>
        </button>
      </header>

      {/* Overall Unlock Progress */}
      <div className="sector-progress-strip">
        <div className="sector-progress-strip__stats">
          <span>
            <strong>{unlockedCount}</strong>/{ACHIEVEMENT_CATALOG.length} UNLOCKED
          </span>
          <span>
            <strong>{completionPct}%</strong> COMPLETE
          </span>
        </div>
        <div className="rail-bar-track" aria-hidden="true">
          <div className="rail-bar-fill" style={{ width: `${completionPct}%` }} />
        </div>

        <div className="ach-filter-row" role="tablist" aria-label="Filter Achievements">
          {CATEGORY_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={filter === t.id}
              className={`forge-mini-chip ${filter === t.id ? 'forge-mini-chip--on' : ''}`}
              onClick={() => setFilter(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Achievements Grid */}
      <div className="ach-grid">
        {visibleDefs.map((def) => {
          const rec = profile.achievements[def.id] ?? {
            id: def.id,
            progress: 0,
            target: def.target,
            completed: false,
            unlockedAt: null,
          };
          const pct = Math.min(100, Math.round((rec.progress / Math.max(1, def.target)) * 100));

          return (
            <article
              key={def.id}
              className={`ach-card ${rec.completed ? 'ach-card--unlocked' : 'ach-card--locked'}`}
            >
              <div className="ach-card__top">
                <span className={`ach-cat-tag ach-cat-tag--${def.category}`}>
                  {def.category.toUpperCase()}
                </span>
                {rec.completed ? (
                  <span className="ach-status ach-status--ok">
                    <CheckCircle2 size={13} />
                    UNLOCKED
                  </span>
                ) : (
                  <span className="ach-status">
                    <Lock size={12} />
                    LOCKED
                  </span>
                )}
              </div>

              <div className="ach-card__title-row">
                <Award
                  size={17}
                  color={rec.completed ? '#39FF88' : '#4B6894'}
                  style={{ flexShrink: 0 }}
                />
                <h3 className="ach-card__name">{def.name}</h3>
              </div>

              <p className="ach-card__desc">{def.description}</p>

              <div className="ach-card__footer">
                <div className="ach-progress-meta">
                  <span>{def.conditionLabel}</span>
                  <strong>
                    {rec.progress}/{def.target}
                  </strong>
                </div>
                <div className="rail-bar-track" aria-hidden="true">
                  <div className="rail-bar-fill" style={{ width: `${pct}%` }} />
                </div>
                {rec.completed && rec.unlockedAt && (
                  <div className="ach-card__timestamp">
                    Earned {formatUnlockDate(rec.unlockedAt)}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
