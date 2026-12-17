import React, { useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { soundEngine } from '../game/audio';
import { createBoardFromLevel } from '../game/circuit';
import { LEVELS } from '../game/levels';
import { loadSaveData } from '../game/storage';
import type { SaveData } from '../game/types';

interface LoadingScreenProps {
  onInitialized: (loadedSave: SaveData) => void;
}

const GAMEPLAY_TIPS = [
  'Adjacent wire openings must align head-to-head for electricity to flow.',
  'Click amber Switch breakers to close the relay and bridge high-voltage gaps.',
  'Armored Firewall blocks cannot conduct current — route power around them.',
  'Beat Par Moves and Target Time without hints to earn a 3-Star rating.',
  'Press Esc to pause or R to instantly reset a sector circuit.',
];

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ onInitialized }) => {
  const [targetProgress, setTargetProgress] = useState(8);
  const [displayProgress, setDisplayProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('INITIALIZING NEURAL GRID');
  const [tipIndex, setTipIndex] = useState(() => Math.floor(Math.random() * GAMEPLAY_TIPS.length));
  const [readyToFinish, setReadyToFinish] = useState(false);
  const [exiting, setExiting] = useState(false);

  const loadedSaveRef = useRef<SaveData | null>(null);

  useEffect(() => {
    const tipTimer = window.setInterval(() => {
      setTipIndex((prev) => (prev + 1) % GAMEPLAY_TIPS.length);
    }, 2400);
    return () => window.clearInterval(tipTimer);
  }, []);

  // Real initialization sequence using setTimeout yields so background/iframe tabs never stall
  useEffect(() => {
    let cancelled = false;
    const yieldTick = () => new Promise<void>((resolve) => window.setTimeout(resolve, 16));

    const runInit = async () => {
      try {
        setStatusLabel('RESTORING OPERATOR PROFILE');
        const save = loadSaveData();
        loadedSaveRef.current = save;
        document.documentElement.setAttribute(
          'data-animations',
          save.settings.animationsEnabled ? 'on' : 'off'
        );
        if (cancelled) return;
        setTargetProgress(32);

        await yieldTick();
        if (cancelled) return;

        setStatusLabel(`LOADING ${LEVELS.length} CIRCUIT MATRICES`);
        for (const lvl of LEVELS) {
          createBoardFromLevel(lvl);
        }
        if (cancelled) return;
        setTargetProgress(64);

        await yieldTick();
        if (cancelled) return;

        setStatusLabel('CALIBRATING AUDIO SYNTH');
        soundEngine.setSoundEnabled(save.settings.soundEnabled);
        soundEngine.setMusicEnabled(save.settings.musicEnabled);
        if (cancelled) return;
        setTargetProgress(84);

        setStatusLabel('SYNCING DISPLAY MATRIX');
        if (typeof document !== 'undefined' && 'fonts' in document) {
          await Promise.race([
            document.fonts.ready,
            new Promise<void>((resolve) => window.setTimeout(resolve, 350)),
          ]);
        }
      } finally {
        if (!cancelled) {
          setStatusLabel('GRID ONLINE');
          setTargetProgress(100);
        }
      }
    };

    runInit();

    return () => {
      cancelled = true;
    };
  }, []);

  // Smoothly interpolate visual progress bar (pure updater)
  useEffect(() => {
    if (readyToFinish) return;

    const intervalId = window.setInterval(() => {
      setDisplayProgress((prev) => {
        if (prev >= targetProgress) {
          return prev;
        }
        const delta = Math.max(2.5, (targetProgress - prev) * 0.22);
        return Math.min(targetProgress, prev + delta);
      });
    }, 16);

    return () => window.clearInterval(intervalId);
  }, [targetProgress, readyToFinish]);

  // Flip one-way completion flag cleanly once displayProgress reaches 100%
  useEffect(() => {
    if (displayProgress >= 100 && targetProgress === 100 && !readyToFinish) {
      setReadyToFinish(true);
    }
  }, [displayProgress, targetProgress, readyToFinish]);

  // One-way exit effect: depends strictly on `readyToFinish` so progress ticks never cancel timers
  useEffect(() => {
    if (!readyToFinish) return;

    const animationsOn = loadedSaveRef.current?.settings.animationsEnabled ?? true;
    const holdMs = animationsOn ? 150 : 20;
    const exitMs = animationsOn ? 240 : 30;

    const t1 = window.setTimeout(() => {
      setExiting(true);
    }, holdMs);

    const t2 = window.setTimeout(() => {
      onInitialized(loadedSaveRef.current ?? loadSaveData());
    }, holdMs + exitMs);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [readyToFinish, onInitialized]);

  const roundedPercent = Math.min(100, Math.round(displayProgress));

  return (
    <section
      className={`loading-screen ${exiting ? 'loading-screen--exiting' : ''}`}
      aria-label="Loading GRIDBREAK"
      role="status"
      aria-live="polite"
    >
      <div className="loading-monolith">
        <div className="loading-emblem" aria-hidden="true">
          <div className="loading-emblem__ring" />
          <Zap size={24} color="#00E5FF" />
        </div>

        <div className="loading-wordmark">
          <h1 className="brand-title">
            GRID<span>BREAK</span>
          </h1>
          <div className="brand-rule" aria-hidden="true" />
        </div>

        <div className="loading-meter">
          <div className="loading-meter__header">
            <span className="loading-meter__status">{statusLabel}</span>
            <span className="loading-meter__percent">{roundedPercent}%</span>
          </div>

          <div
            className="loading-bar-track"
            role="progressbar"
            aria-valuenow={roundedPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="loading-bar-fill"
              style={{ width: `${roundedPercent}%` }}
            />
          </div>
        </div>

        <p className="loading-tip" key={tipIndex}>
          <span className="loading-tip__prefix">TIP //</span> {GAMEPLAY_TIPS[tipIndex]}
        </p>
      </div>
    </section>
  );
};
