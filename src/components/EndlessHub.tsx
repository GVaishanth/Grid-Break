import React, { useState } from 'react';
import {
  ArrowLeft,
  Infinity as InfinityIcon,
  Play,
  Shuffle,
  Trophy,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import { generateRunSeed } from '../game/arcadeModes';
import type { EndlessPersonalBest } from '../game/types';
import { formatTime } from './GameHUD';

interface EndlessHubProps {
  best: EndlessPersonalBest;
  onStartRun: (seed: string) => void;
  onBack: () => void;
}

const TIER_LADDER = [
  { range: 'LVL 01–02', name: 'INITIATION', desc: 'Switches, corners, and firewall detours' },
  { range: 'LVL 03–05', name: 'SYNAPTIC', desc: 'One-way Diodes and Switch(OFF) Inverters' },
  { range: 'LVL 06–08', name: 'BIFURCATION', desc: 'Splitters powering dual Destination cores' },
  { range: 'LVL 09–11', name: 'QUANTUM', desc: 'Sealed-wall Teleporters and Capacitors' },
  { range: 'LVL 12+', name: 'SINGULARITY', desc: 'AND/XOR convergence with tightening budgets' },
];

export const EndlessHub: React.FC<EndlessHubProps> = ({ best, onStartRun, onBack }) => {
  const [seed, setSeed] = useState<string>(() => generateRunSeed());

  return (
    <section
      className="subscreen-shell subscreen-shell--wide screen-transition"
      aria-label="Endless Mode"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">INFINITE SEEDED RUNS // PROGRESSIVE ESCALATION</span>
          <h2 className="subscreen-title">ENDLESS MODE</h2>
        </div>

        <button type="button" className="util-btn" onClick={onBack}>
          <ArrowLeft size={14} />
          <span>HOME</span>
        </button>
      </header>

      <div className="daily-layout">
        {/* Left: Seed Selector, Progression Ladder & Launch CTA */}
        <div className="daily-briefing">
          <div className="daily-briefing__top">
            <span className="daily-tier-tag">
              <InfinityIcon size={13} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              UNLIMITED SEQUENCE
            </span>
            <span className="difficulty-label difficulty-label--EXPERT">SCALING</span>
          </div>

          <p className="daily-briefing__desc">
            Push as deep as you can through an endless deterministic sequence of verified 7×7
            circuits. Stage multipliers climb with every clear; the run ends when you fail a grid or
            bank your score.
          </p>

          <div className="forge-name-row">
            <label htmlFor="endless-seed-input" className="rail-label">
              RUN SEED
            </label>
            <input
              id="endless-seed-input"
              type="text"
              maxLength={28}
              className="forge-text-input"
              value={seed}
              onChange={(e) => setSeed(e.target.value.toUpperCase())}
              placeholder="ENDLESS-SEED"
            />
            <button
              type="button"
              className="util-btn"
              onClick={() => {
                soundEngine.playClick();
                setSeed(generateRunSeed());
              }}
              title="Generate fresh random seed"
            >
              <Shuffle size={14} />
              <span>NEW SEED</span>
            </button>
          </div>

          <div className="endless-ladder">
            {TIER_LADDER.map((t) => (
              <div key={t.name} className="endless-ladder__row">
                <span className="endless-ladder__range">{t.range}</span>
                <strong>{t.name}</strong>
                <span>{t.desc}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="arcade-btn arcade-btn--primary"
            onClick={() => onStartRun(seed.trim() || generateRunSeed())}
          >
            <span className="arcade-btn__left">
              <Play size={18} />
              <span>START ENDLESS RUN</span>
            </span>
            <span className="arcade-btn__meta">{seed.trim() || 'RANDOM'}</span>
          </button>
        </div>

        {/* Right: Personal Best Telemetry Rail */}
        <aside className="daily-stats-rail" aria-label="Endless Personal Best">
          <div className="daily-stats-rail__head">
            <span className="rail-label">PERSONAL BEST</span>
            <Trophy size={15} color="var(--neon-cyan)" />
          </div>

          <dl className="rail-list">
            <div className="rail-row">
              <dt className="rail-label">HIGHEST LEVEL</dt>
              <dd className="rail-val rail-val--green">
                {best.highestLevel > 0 ? `LVL ${String(best.highestLevel).padStart(2, '0')}` : '—'}
              </dd>
            </div>
            <div className="rail-row">
              <dt className="rail-label">BEST RUN SCORE</dt>
              <dd className="rail-val rail-val--cyan">
                {best.bestScore > 0 ? best.bestScore.toLocaleString() : '—'}
              </dd>
            </div>
            <div className="rail-row">
              <dt className="rail-label">BEST RUN MOVES</dt>
              <dd className="rail-val">
                {best.bestTotalMoves !== null ? best.bestTotalMoves : '—'}
              </dd>
            </div>
            <div className="rail-row">
              <dt className="rail-label">BEST RUN TIME</dt>
              <dd className="rail-val">
                {best.bestTotalTime !== null ? formatTime(best.bestTotalTime) : '—'}
              </dd>
            </div>
            <div className="rail-row">
              <dt className="rail-label">TOTAL CLEARS</dt>
              <dd className="rail-val">{best.totalLevelsCleared}</dd>
            </div>
            <div className="rail-row">
              <dt className="rail-label">RUNS PLAYED</dt>
              <dd className="rail-val">{best.runsPlayed}</dd>
            </div>
          </dl>

          <p className="rail-note">
            {best.bestSeed
              ? `Best record achieved on seed ${best.bestSeed}. Enter any seed to replay an identical circuit sequence.`
              : 'Endless records are saved separately from Campaign and Daily Challenge progress.'}
          </p>
        </aside>
      </div>
    </section>
  );
};
