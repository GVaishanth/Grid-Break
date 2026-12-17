import React from 'react';
import {
  ArrowLeft,
  Check,
  Lock,
  Settings as SettingsIcon,
  Star,
} from 'lucide-react';
import { getLevelsBySector, LEVELS, SECTORS } from '../game/levels';
import {
  getCompletedLevelsCount,
  getCompletionPercentage,
  getLevelUnlockStatus,
  getTotalStars,
} from '../game/storage';
import type { SaveData, TileType } from '../game/types';

interface LevelSelectorProps {
  saveData: SaveData;
  currentLevelId?: number;
  onSelectLevel: (levelId: number) => void;
  onOpenSettings: () => void;
  onBack: () => void;
}

const MECHANIC_LABELS: Partial<Record<TileType, string>> = {
  splitter: 'SPLITTER',
  diode: 'DIODE',
  inverter: 'INVERTER',
  and_gate: 'AND GATE',
  xor_gate: 'XOR GATE',
  teleporter: 'TELEPORTER',
  capacitor: 'CAPACITOR',
};

export const LevelSelector: React.FC<LevelSelectorProps> = ({
  saveData,
  currentLevelId,
  onSelectLevel,
  onOpenSettings,
  onBack,
}) => {
  const completedCount = getCompletedLevelsCount(saveData);
  const completionPct = getCompletionPercentage(saveData, LEVELS.length);
  const totalStars = getTotalStars(saveData);
  const maxStars = LEVELS.length * 3;

  return (
    <section
      className="subscreen-shell subscreen-shell--wide screen-transition"
      aria-label="Level Select"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">
            SECTOR MATRIX // {SECTORS.length} SECTORS · {LEVELS.length} LEVELS
          </span>
          <h2 className="subscreen-title">LEVEL SELECTION</h2>
        </div>

        <div className="subscreen-header__actions">
          <button
            type="button"
            className="util-btn"
            onClick={onOpenSettings}
            aria-label="Open Settings"
          >
            <SettingsIcon size={15} />
            <span>SETTINGS</span>
          </button>

          <button
            type="button"
            className="util-btn"
            onClick={onBack}
          >
            <ArrowLeft size={15} />
            <span>HOME</span>
          </button>
        </div>
      </header>

      {/* Overall progress strip + compact sector quick-jump */}
      <div className="sector-progress-strip">
        <div className="sector-progress-strip__stats">
          <span>
            <strong>{completedCount}</strong>/{LEVELS.length} COMPLETED
          </span>
          <span>
            <strong>{totalStars}</strong>/{maxStars} STARS
          </span>
          <span>
            <strong>{completionPct}%</strong> CLEARED
          </span>
        </div>
        <div className="rail-bar-track" aria-hidden="true">
          <div className="rail-bar-fill" style={{ width: `${completionPct}%` }} />
        </div>
        <nav className="sector-jump-bar" aria-label="Jump to Sector">
          {SECTORS.map((s) => (
            <a key={s.id} href={`#sector-${s.id}`} className="sector-jump-link">
              S{String(s.id).padStart(2, '0')} · {s.name}
            </a>
          ))}
        </nav>
      </div>

      {/* All Campaign Sectors (Sectors 01–08) */}
      <div className="sectors-stack">
        {SECTORS.map((sector) => {
          const sectorLevels = getLevelsBySector(sector.id);
          const sectorCompleted = sectorLevels.filter(
            (lvl) => saveData.levels[lvl.id]?.completed
          ).length;
          const sectorStars = sectorLevels.reduce(
            (sum, lvl) => sum + (saveData.levels[lvl.id]?.stars ?? 0),
            0
          );
          const sectorMaxStars = sectorLevels.length * 3;
          const isSectorCleared = sectorCompleted === sectorLevels.length;

          return (
            <div
              key={sector.id}
              id={`sector-${sector.id}`}
              className="sector-group"
              aria-label={`${sector.code} ${sector.name}`}
            >
              <div className="sector-header">
                <div className="sector-header__title">
                  <span className="sector-header__code">{sector.code}</span>
                  <span className="sector-header__sep" aria-hidden="true">—</span>
                  <h3 className="sector-header__name">{sector.name}</h3>
                </div>

                <div className="sector-header__meta">
                  <span className={isSectorCleared ? 'sector-meta--done' : ''}>
                    {sectorCompleted}/{sectorLevels.length} CLEARED
                  </span>
                  <span className="sector-meta__stars">
                    <Star
                      size={12}
                      fill={sectorStars > 0 ? '#39FF88' : 'none'}
                      color={sectorStars > 0 ? '#39FF88' : '#61789C'}
                    />
                    {sectorStars}/{sectorMaxStars}
                  </span>
                </div>
              </div>

              <div className="sector-levels-grid">
                {sectorLevels.map((level) => {
                  const unlockInfo = getLevelUnlockStatus(saveData, level.id);
                  const progress = saveData.levels[level.id];
                  const isUnlocked = unlockInfo.unlocked;
                  const isCompleted = unlockInfo.completed;
                  const stars = progress?.stars ?? 0;

                  const isSelected = currentLevelId === level.id && isUnlocked;
                  const isFinale = level.id === LEVELS.length;

                  const cardClass = [
                    'level-card',
                    !isUnlocked ? 'level-card--locked' : 'level-card--unlocked',
                    isCompleted ? 'level-card--completed' : '',
                    isSelected ? 'level-card--active' : '',
                    isFinale ? 'level-card--finale' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  const lockRequirementLabel = !isUnlocked
                    ? unlockInfo.starsNeeded > 0
                      ? `${level.requiredStars} ★ REQ`
                      : `CLEAR LVL ${String(level.id - 1).padStart(2, '0')}`
                    : null;

                  const mechanicTags = (level.introducedMechanics ?? [])
                    .map((m) => MECHANIC_LABELS[m])
                    .filter((label): label is string => Boolean(label));

                  const ariaDescription = !isUnlocked
                    ? `Level ${level.id}: ${level.name}, Locked. Requires ${level.requiredStars} total stars and completion of Level ${level.id - 1}.`
                    : `Level ${level.id}: ${level.name}, ${isCompleted ? 'Completed' : 'Unlocked'}, ${stars} of 3 stars.`;

                  return (
                    <button
                      key={level.id}
                      type="button"
                      className={cardClass}
                      disabled={!isUnlocked}
                      onClick={() => onSelectLevel(level.id)}
                      aria-label={ariaDescription}
                    >
                      <div className="level-card__top">
                        <span className="level-card__num">
                          {String(level.id).padStart(2, '0')}
                        </span>
                        {!isUnlocked ? (
                          <span className="level-lock-req">
                            <Lock size={12} />
                            <span>{lockRequirementLabel}</span>
                          </span>
                        ) : isCompleted ? (
                          <span className="level-state-dot level-state-dot--done" title="Completed">
                            <Check size={12} />
                          </span>
                        ) : (
                          <span className={`difficulty-label difficulty-label--${level.difficulty}`}>
                            {level.difficulty}
                          </span>
                        )}
                      </div>

                      <div className="level-card__name">
                        {level.name}
                        {isFinale && <span className="finale-tag">FINALE</span>}
                      </div>

                      {mechanicTags.length > 0 && (
                        <div className="level-card__mechanics">
                          {mechanicTags.slice(0, 3).join(' · ')}
                          {mechanicTags.length > 3 ? ` +${mechanicTags.length - 3}` : ''}
                        </div>
                      )}

                      <div className="level-card__footer">
                        <div className="level-card__stars" aria-label={`${stars} of 3 stars`}>
                          {[1, 2, 3].map((idx) => (
                            <Star
                              key={idx}
                              size={14}
                              fill={idx <= stars ? '#39FF88' : 'none'}
                              color={idx <= stars ? '#39FF88' : '#314463'}
                            />
                          ))}
                        </div>

                        <span className="level-card__meta">
                          {!isUnlocked
                            ? unlockInfo.starsNeeded > 0
                              ? `NEED +${unlockInfo.starsNeeded} ★`
                              : 'LOCKED'
                            : progress?.bestScore
                              ? progress.bestScore.toLocaleString()
                              : `PAR ${level.parMoves}`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
