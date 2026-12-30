import React from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  Download,
  FastForward,
  Film,
  Grid3X3,
  Infinity as InfinityIcon,
  Music,
  Play,
  Settings as SettingsIcon,
  Star,
  Timer,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { formatCountdown } from '../game/daily';
import { getLevelById, LEVELS, SECTORS } from '../game/levels';
import type { DailyRecord, SettingsState } from '../game/types';

interface MainMenuProps {
  bestTotalScore: number;
  totalStars: number;
  completedLevels: number;
  highestUnlockedLevel: number;
  completionPercentage: number;
  hasSavedGame: boolean;
  continueLevelId: number;
  dailyChallengeNumber: number;
  todayDailyRecord: DailyRecord | null;
  msUntilNextDaily: number;
  customPuzzleCount: number;
  replayCount: number;
  endlessHighestLevel: number;
  endlessBestScore: number;
  timeAttackMedals: number;
  timeAttackTotalSets: number;
  achievementsUnlocked: number;
  achievementsTotal: number;
  canInstallApp?: boolean;
  settings: SettingsState;
  onPlay: () => void;
  onContinue: () => void;
  onDailyChallenge: () => void;
  onEndlessMode: () => void;
  onTimeAttack: () => void;
  onCircuitForge: () => void;
  onReplays: () => void;
  onAchievements: () => void;
  onStatistics: () => void;
  onInstallApp?: () => void;
  onLevelSelect: () => void;
  onHowToPlay: () => void;
  onSettings: () => void;
  onToggleSound: () => void;
  onToggleMusic: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  bestTotalScore,
  totalStars,
  completedLevels,
  highestUnlockedLevel,
  completionPercentage,
  hasSavedGame,
  continueLevelId,
  dailyChallengeNumber,
  todayDailyRecord,
  msUntilNextDaily,
  customPuzzleCount,
  replayCount,
  endlessHighestLevel,
  endlessBestScore,
  timeAttackMedals,
  timeAttackTotalSets,
  achievementsUnlocked,
  achievementsTotal,
  canInstallApp = false,
  settings,
  onPlay,
  onContinue,
  onDailyChallenge,
  onEndlessMode,
  onTimeAttack,
  onCircuitForge,
  onReplays,
  onAchievements,
  onStatistics,
  onInstallApp,
  onLevelSelect,
  onHowToPlay,
  onSettings,
  onToggleSound,
  onToggleMusic,
}) => {
  const continueLevel = getLevelById(continueLevelId) ?? LEVELS[0];
  const maxStars = LEVELS.length * 3;
  const dailyStatusText = !todayDailyRecord
    ? 'READY'
    : todayDailyRecord.completed
      ? `CLEARED ${'★'.repeat(todayDailyRecord.stars)}`
      : 'PRACTICE';

  return (
    <div className="home-canvas screen-transition" aria-label="Home Screen">
      {/* Slim frameless top utility bar */}
      <header className="home-topbar">
        <div className="home-topbar__meta">
          <span className="home-topbar__dot" aria-hidden="true" />
          <span>
            CIRCUIT PROTOCOL // {SECTORS.length} SECTORS · {LEVELS.length} GRIDS
          </span>
        </div>

        <div className="home-topbar__tools" role="toolbar" aria-label="Profile, Audio and Settings">
          {canInstallApp && onInstallApp && (
            <button
              type="button"
              className="util-btn util-btn--green"
              onClick={onInstallApp}
              aria-label="Install GRIDBREAK App"
              title="Install GRIDBREAK as standalone app"
            >
              <Download size={15} />
              <span>INSTALL</span>
            </button>
          )}

          <button
            type="button"
            className="util-btn"
            onClick={onAchievements}
            aria-label="Open Achievements"
            title="Achievements"
          >
            <Award size={15} />
            <span>
              ACHIEVEMENTS ({achievementsUnlocked}/{achievementsTotal})
            </span>
          </button>

          <button
            type="button"
            className="util-btn"
            onClick={onStatistics}
            aria-label="Open Statistics"
            title="Statistics"
          >
            <BarChart3 size={15} />
            <span>STATS</span>
          </button>

          <button
            type="button"
            className={`util-btn ${settings.soundEnabled ? 'util-btn--cyan' : ''}`}
            onClick={onToggleSound}
            aria-pressed={settings.soundEnabled}
            aria-label={settings.soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            title={settings.soundEnabled ? 'SFX: ON' : 'SFX: OFF'}
          >
            {settings.soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span>SFX</span>
          </button>

          <button
            type="button"
            className={`util-btn ${settings.musicEnabled ? 'util-btn--green' : ''}`}
            onClick={onToggleMusic}
            aria-pressed={settings.musicEnabled}
            aria-label={settings.musicEnabled ? 'Turn off ambient music' : 'Turn on ambient music'}
            title={settings.musicEnabled ? 'Music: ON' : 'Music: OFF'}
          >
            <Music size={15} />
            <span>MUSIC</span>
          </button>

          <button
            type="button"
            className="util-btn"
            onClick={onSettings}
            aria-label="Open Settings"
            title="Settings"
          >
            <SettingsIcon size={15} />
            <span>SETTINGS</span>
          </button>
        </div>
      </header>

      {/* Open asymmetric arcade stage */}
      <div className="home-stage">
        <section className="home-primary" aria-label="Game Navigation">
          <div className="home-brand">
            <h1 className="home-logo">
              GRID<span>BREAK</span>
            </h1>
            <div className="brand-rule" aria-hidden="true" />
            <p className="home-tagline">
              Align high-voltage conduits, close circuit relays, and breach all {LEVELS.length} cyber grids.
            </p>
          </div>

          <nav className="home-menu-stack" aria-label="Main Menu">
            <button
              type="button"
              className="arcade-btn arcade-btn--primary"
              onClick={onPlay}
            >
              <span className="arcade-btn__left">
                <Play size={18} />
                <span>PLAY</span>
              </span>
              <span className="arcade-btn__meta">LVL 01</span>
            </button>

            {hasSavedGame && (
              <button
                type="button"
                className="arcade-btn arcade-btn--continue"
                onClick={onContinue}
              >
                <span className="arcade-btn__left">
                  <FastForward size={18} />
                  <span>CONTINUE</span>
                </span>
                <span className="arcade-btn__meta">
                  LVL {String(continueLevel.id).padStart(2, '0')} · {continueLevel.name}
                </span>
              </button>
            )}

            <button
              type="button"
              className="arcade-btn arcade-btn--daily"
              onClick={onDailyChallenge}
            >
              <span className="arcade-btn__left">
                <Calendar size={17} />
                <span>DAILY CHALLENGE</span>
              </span>
              <span className="arcade-btn__meta">
                #{dailyChallengeNumber} · {dailyStatusText} · {formatCountdown(msUntilNextDaily)}
              </span>
            </button>

            <button
              type="button"
              className="arcade-btn"
              onClick={onLevelSelect}
            >
              <span className="arcade-btn__left">
                <Grid3X3 size={17} />
                <span>LEVEL SELECTION</span>
              </span>
              <span className="arcade-btn__meta">
                {completedLevels}/{LEVELS.length}
              </span>
            </button>

            {/* Separate Endless & Time Attack Mode Cards */}
            <div className="mode-cards-grid" aria-label="Arcade Modes">
              <button
                type="button"
                className="mode-card mode-card--endless"
                onClick={onEndlessMode}
              >
                <div className="mode-card__top">
                  <InfinityIcon size={17} color="var(--neon-cyan)" />
                  <span className="mode-card__tag">
                    {endlessHighestLevel > 0 ? `BEST LVL ${endlessHighestLevel}` : 'SEEDED'}
                  </span>
                </div>
                <div className="mode-card__title">ENDLESS MODE</div>
                <div className="mode-card__sub">
                  {endlessBestScore > 0
                    ? `Best: ${endlessBestScore.toLocaleString()} pts`
                    : 'Unlimited scaling runs'}
                </div>
              </button>

              <button
                type="button"
                className="mode-card mode-card--timeattack"
                onClick={onTimeAttack}
              >
                <div className="mode-card__top">
                  <Timer size={17} color="var(--neon-green)" />
                  <span className="mode-card__tag">
                    {timeAttackMedals}/{timeAttackTotalSets} MEDALS
                  </span>
                </div>
                <div className="mode-card__title">TIME ATTACK</div>
                <div className="mode-card__sub">Fixed timed gauntlets</div>
              </button>
            </div>

            <button
              type="button"
              className="arcade-btn"
              onClick={onCircuitForge}
            >
              <span className="arcade-btn__left">
                <Wrench size={17} />
                <span>CIRCUIT FORGE</span>
              </span>
              <span className="arcade-btn__meta">
                {customPuzzleCount > 0 ? `${customPuzzleCount} SAVED` : 'EDITOR'}
              </span>
            </button>

            <button
              type="button"
              className="arcade-btn"
              onClick={onReplays}
            >
              <span className="arcade-btn__left">
                <Film size={17} />
                <span>REPLAYS</span>
              </span>
              <span className="arcade-btn__meta">
                {replayCount > 0 ? `${replayCount} RECORDED` : 'VIEWER'}
              </span>
            </button>

            <button
              type="button"
              className="arcade-btn"
              onClick={onHowToPlay}
            >
              <span className="arcade-btn__left">
                <BookOpen size={17} />
                <span>HOW TO PLAY</span>
              </span>
              <span className="arcade-btn__meta">MANUAL</span>
            </button>
          </nav>
        </section>

        {/* Translucent architectural telemetry rail */}
        <aside className="home-rail" aria-label="Player Progress">
          <div className="rail-progress">
            <div className="rail-progress__head">
              <span className="rail-label">GRID COMPLETION</span>
              <span className="rail-percent">{completionPercentage}%</span>
            </div>
            <div
              className="rail-bar-track"
              role="progressbar"
              aria-valuenow={completionPercentage}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="rail-bar-fill"
                style={{ width: `${completionPercentage}%` }}
              />
            </div>
          </div>

          <dl className="rail-list">
            <div className="rail-row">
              <dt className="rail-label">TOTAL STARS</dt>
              <dd className="rail-val rail-val--green">
                <Star size={14} fill="#39FF88" color="#39FF88" />
                {totalStars}
                <span>/{maxStars}</span>
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">LEVELS COMPLETED</dt>
              <dd className="rail-val">
                {completedLevels}
                <span>/{LEVELS.length}</span>
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">HIGHEST UNLOCKED</dt>
              <dd className="rail-val">
                LVL {String(highestUnlockedLevel).padStart(2, '0')}
              </dd>
            </div>

            <div className="rail-row">
              <dt className="rail-label">BEST SCORE</dt>
              <dd className="rail-val rail-val--cyan">
                {bestTotalScore.toLocaleString()}
              </dd>
            </div>
          </dl>

          <p className="rail-note">
            {completedLevels === LEVELS.length
              ? `All ${LEVELS.length} grids cleared. Replay any level to perfect your star count.`
              : hasSavedGame
                ? `Level ${String(continueLevel.id).padStart(2, '0')} (${continueLevel.name}) is ready to resume.`
                : 'Progress saves locally after each completed level.'}
          </p>
        </aside>
      </div>
    </div>
  );
};
