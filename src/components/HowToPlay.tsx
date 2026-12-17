import React from 'react';
import { ArrowLeft, Play } from 'lucide-react';
import type { TileState } from '../game/types';
import { Tile } from './Tile';

interface HowToPlayProps {
  onBack: () => void;
  onStartPlaying: () => void;
}

const CORE_TILES: Array<{
  title: string;
  text: string;
  tile: TileState;
  energized: boolean;
  winning?: boolean;
}> = [
  {
    title: 'Power Source',
    text: 'Fixed emitter projecting live cyan current out of its directional nozzle.',
    tile: { row: 0, col: 0, type: 'source', rotation: 90, visualRotation: 90 },
    energized: true,
  },
  {
    title: 'Destination Core',
    text: 'Deliver continuous HIGH current into every receiver socket to clear the grid.',
    tile: { row: 0, col: 1, type: 'destination', rotation: 270, visualRotation: 270 },
    energized: true,
    winning: true,
  },
  {
    title: 'Straight Wire',
    text: 'Click to rotate 90° clockwise and bridge vertical or horizontal tracks.',
    tile: { row: 0, col: 2, type: 'straight', rotation: 90, visualRotation: 90 },
    energized: true,
  },
  {
    title: 'Corner Wire',
    text: 'Bends current around 90° turns. Neighboring openings must face each other.',
    tile: { row: 0, col: 3, type: 'corner', rotation: 90, visualRotation: 90 },
    energized: true,
  },
  {
    title: 'Circuit Switch',
    text: 'ON conducts HIGH. OFF blocks HIGH and emits driven LOW when fed upstream.',
    tile: { row: 0, col: 4, type: 'switch', rotation: 90, visualRotation: 90, isOn: false },
    energized: false,
  },
  {
    title: 'Firewall Block',
    text: 'Non-conductive barrier. Cannot rotate and blocks electricity completely.',
    tile: { row: 0, col: 5, type: 'obstacle', rotation: 0, visualRotation: 0 },
    energized: false,
  },
];

const ADVANCED_TILES: Array<{
  title: string;
  text: string;
  tile: TileState;
  energized: boolean;
}> = [
  {
    title: 'Splitter',
    text: 'Multi-way junction hub that fans one incoming line across parallel branches.',
    tile: { row: 1, col: 0, type: 'splitter', rotation: 90, visualRotation: 90 },
    energized: true,
  },
  {
    title: 'Diode',
    text: 'Strict one-way semiconductor. Conducts forward only and blocks reverse current.',
    tile: { row: 1, col: 1, type: 'diode', rotation: 90, visualRotation: 90 },
    energized: true,
  },
  {
    title: 'Inverter',
    text: 'Flips driven signals: HIGH → LOW and LOW → HIGH. Undriven inputs stay OFF.',
    tile: { row: 1, col: 2, type: 'inverter', rotation: 90, visualRotation: 90 },
    energized: true,
  },
  {
    title: 'AND Gate',
    text: 'Outputs HIGH only when both inputs are HIGH. Requires two driven inputs.',
    tile: { row: 1, col: 3, type: 'and_gate', rotation: 90, visualRotation: 90 },
    energized: true,
  },
  {
    title: 'XOR Gate',
    text: 'Outputs HIGH when one input is HIGH and the other is driven LOW. Rejects undriven pins.',
    tile: { row: 1, col: 6, type: 'xor_gate', rotation: 90, visualRotation: 90 },
    energized: true,
  },
  {
    title: 'Teleporter',
    text: 'Color-coded portal pairs (A, B) jump signals directly across sealed walls.',
    tile: {
      row: 1,
      col: 4,
      type: 'teleporter',
      rotation: 90,
      visualRotation: 90,
      properties: { pairId: 'A' },
    },
    energized: true,
  },
  {
    title: 'Capacitor',
    text: 'Accumulates HIGH charge across discrete ticks, then releases steady HIGH output.',
    tile: {
      row: 1,
      col: 5,
      type: 'capacitor',
      rotation: 90,
      visualRotation: 90,
      properties: { chargeThreshold: 2 },
    },
    energized: true,
  },
];

export const HowToPlay: React.FC<HowToPlayProps> = ({ onBack, onStartPlaying }) => {
  return (
    <section
      className="subscreen-shell subscreen-shell--wide screen-transition"
      aria-label="How to Play"
    >
      <header className="subscreen-header">
        <div>
          <span className="subscreen-eyebrow">OPERATOR MANUAL</span>
          <h2 className="subscreen-title">HOW TO PLAY</h2>
        </div>

        <button
          type="button"
          className="util-btn"
          onClick={onBack}
        >
          <ArrowLeft size={15} />
          <span>HOME</span>
        </button>
      </header>

      <div className="manual-section">
        <h3 className="manual-block__title">Core Components — Sectors 01–04</h3>
        <div className="manual-tile-grid">
          {CORE_TILES.map((item) => (
            <div key={item.title} className="manual-tile-item">
              <div className="manual-tile-item__preview">
                <Tile
                  tile={item.tile}
                  energized={item.energized}
                  energizedDepth={0}
                  isWinningPath={Boolean(item.winning)}
                  isHinted={false}
                  disabled
                />
              </div>
              <div>
                <h4 className="manual-tile-item__title">{item.title}</h4>
                <p className="manual-tile-item__text">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="manual-section">
        <h3 className="manual-block__title">Advanced Logic Components — Sectors 05–08</h3>
        <div className="manual-tile-grid">
          {ADVANCED_TILES.map((item) => (
            <div key={item.title} className="manual-tile-item">
              <div className="manual-tile-item__preview">
                <Tile
                  tile={item.tile}
                  energized={item.energized}
                  energizedDepth={0}
                  isWinningPath={false}
                  isHinted={false}
                  capacitorState={
                    item.tile.type === 'capacitor'
                      ? { charge: 2, threshold: 2, discharged: true }
                      : undefined
                  }
                  disabled
                />
              </div>
              <div>
                <h4 className="manual-tile-item__title">{item.title}</h4>
                <p className="manual-tile-item__text">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="manual-columns">
        <div className="manual-block">
          <h3 className="manual-block__title">Rules & Scoring</h3>
          <ul className="manual-list">
            <li>
              Route electricity from the <strong>Power Source</strong> to every{' '}
              <strong>Destination Core</strong> before the timer or move limit expires.
            </li>
            <li>
              Earn up to <strong>3 Stars</strong> per level by finishing near Par Moves, beating
              target time, and avoiding hints. Cumulative stars unlock higher sectors.
            </li>
            <li>
              Press <strong>T</strong> or click <strong>TRACE</strong> in the HUD to inspect live
              HI / LO / OFF signal states, blocked diode ports, and capacitor charge levels.
            </li>
          </ul>
        </div>

        <div className="manual-block">
          <h3 className="manual-block__title">Controls</h3>
          <div className="shortcut-list">
            <div className="shortcut-row">
              <kbd>CLICK</kbd>
              <span>Rotate wire/logic tile 90° clockwise or toggle switch ON/OFF</span>
            </div>
            <div className="shortcut-row">
              <kbd>T</kbd>
              <span>Toggle Signal Trace overlay (HI / LO / Charge / Blocked)</span>
            </div>
            <div className="shortcut-row">
              <kbd>ESC</kbd>
              <span>Pause or resume the current level</span>
            </div>
            <div className="shortcut-row">
              <kbd>R</kbd>
              <span>Restart the active level immediately</span>
            </div>
            <div className="shortcut-row">
              <kbd>H</kbd>
              <span>Align the next tile using an available hint</span>
            </div>
          </div>
        </div>
      </div>

      <div className="subscreen-footer subscreen-footer--split">
        <button
          type="button"
          className="arcade-btn arcade-btn--inline"
          onClick={onBack}
        >
          <span className="arcade-btn__left">
            <ArrowLeft size={16} />
            <span>BACK TO HOME</span>
          </span>
        </button>

        <button
          type="button"
          className="arcade-btn arcade-btn--primary arcade-btn--inline"
          onClick={onStartPlaying}
        >
          <span className="arcade-btn__left">
            <Play size={16} />
            <span>ENTER THE GRID</span>
          </span>
        </button>
      </div>
    </section>
  );
};
