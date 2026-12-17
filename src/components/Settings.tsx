import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Home,
  Music,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { SettingsState } from '../game/types';

interface SettingsProps {
  settings: SettingsState;
  returnLabel?: string | null;
  onUpdateSettings: (next: SettingsState) => void;
  onResetProgress: () => void;
  onReturn?: () => void;
  onBackToHome: () => void;
}

export const Settings: React.FC<SettingsProps> = ({
  settings,
  returnLabel = null,
  onUpdateSettings,
  onResetProgress,
  onReturn,
  onBackToHome,
}) => {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  const toggle = (key: keyof SettingsState) => {
    onUpdateSettings({
      ...settings,
      [key]: !settings[key],
    });
  };

  const handleConfirmReset = () => {
    onResetProgress();
    setConfirmingReset(false);
    setResetDone(true);
  };

  return (
    <section
      className="subscreen-shell subscreen-shell--narrow screen-transition"
      aria-label="Settings"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">SYSTEM CONFIGURATION</span>
          <h2 className="subscreen-title">SETTINGS</h2>
        </div>

        <div className="subscreen-header__actions">
          {returnLabel && onReturn && (
            <button
              type="button"
              className="util-btn util-btn--cyan"
              onClick={onReturn}
            >
              <ArrowLeft size={15} />
              <span>{returnLabel}</span>
            </button>
          )}
          <button
            type="button"
            className="util-btn"
            onClick={onBackToHome}
          >
            <Home size={15} />
            <span>HOME</span>
          </button>
        </div>
      </header>

      <div className="settings-surface">
        <div className="setting-item">
          <div className="setting-item__info">
            <Music size={18} className="setting-item__icon" />
            <div>
              <div className="setting-item__title">Ambient Music</div>
              <p className="setting-item__desc">
                Synthesized synthwave pulse during navigation and play.
              </p>
            </div>
          </div>
          <div className="setting-item__control">
            <span className="setting-state-label">
              {settings.musicEnabled ? 'ON' : 'OFF'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.musicEnabled}
              aria-label="Toggle Ambient Music"
              className={`toggle-switch ${settings.musicEnabled ? 'toggle-switch--on' : ''}`}
              onClick={() => toggle('musicEnabled')}
            >
              <span className="toggle-switch__knob" />
            </button>
          </div>
        </div>

        <div className="setting-item">
          <div className="setting-item__info">
            <Volume2 size={18} className="setting-item__icon" />
            <div>
              <div className="setting-item__title">Sound Effects</div>
              <p className="setting-item__desc">
                Wire rotation clicks, relay switches, hints, and completion chimes.
              </p>
            </div>
          </div>
          <div className="setting-item__control">
            <span className="setting-state-label">
              {settings.soundEnabled ? 'ON' : 'OFF'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.soundEnabled}
              aria-label="Toggle Sound Effects"
              className={`toggle-switch ${settings.soundEnabled ? 'toggle-switch--on' : ''}`}
              onClick={() => toggle('soundEnabled')}
            >
              <span className="toggle-switch__knob" />
            </button>
          </div>
        </div>

        <div className="setting-item">
          <div className="setting-item__info">
            <Sparkles size={18} className="setting-item__icon" />
            <div>
              <div className="setting-item__title">Animations</div>
              <p className="setting-item__desc">
                Animated electrical pulses, smooth tile rotations, and moving background grid.
              </p>
            </div>
          </div>
          <div className="setting-item__control">
            <span className="setting-state-label">
              {settings.animationsEnabled ? 'ON' : 'OFF'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.animationsEnabled}
              aria-label="Toggle Animations"
              className={`toggle-switch ${settings.animationsEnabled ? 'toggle-switch--on' : ''}`}
              onClick={() => toggle('animationsEnabled')}
            >
              <span className="toggle-switch__knob" />
            </button>
          </div>
        </div>

        <div className="setting-item setting-item--danger">
          <div className="setting-item__info">
            <Trash2 size={18} color="#FF3B6B" />
            <div>
              <div className="setting-item__title" style={{ color: '#FF7094' }}>
                Reset Progress
              </div>
              <p className="setting-item__desc">
                Clear unlocked levels, star ratings, and high scores from local storage.
              </p>
            </div>
          </div>

          {!confirmingReset && (
            <button
              type="button"
              className="cyber-btn cyber-btn--danger cyber-btn--compact"
              onClick={() => {
                setConfirmingReset(true);
                setResetDone(false);
              }}
            >
              RESET
            </button>
          )}
        </div>

        {confirmingReset && (
          <div className="danger-confirm-box" role="alert">
            <div className="danger-confirm-box__msg">
              <AlertTriangle size={16} color="#FF3B6B" />
              <span>Erase all saved level progress and star ratings? This cannot be undone.</span>
            </div>
            <div className="danger-confirm-box__actions">
              <button
                type="button"
                className="util-btn"
                onClick={() => setConfirmingReset(false)}
              >
                CANCEL
              </button>
              <button
                type="button"
                className="cyber-btn cyber-btn--danger cyber-btn--compact"
                onClick={handleConfirmReset}
              >
                CONFIRM RESET
              </button>
            </div>
          </div>
        )}

        {resetDone && (
          <div className="reset-done-banner">
            Progress wiped — Sector 01 is ready for a fresh run.
          </div>
        )}
      </div>

      <div className="subscreen-footer">
        <button
          type="button"
          className="arcade-btn arcade-btn--inline"
          onClick={onBackToHome}
        >
          <span className="arcade-btn__left">
            <Home size={16} />
            <span>BACK TO HOME</span>
          </span>
        </button>
      </div>
    </section>
  );
};
