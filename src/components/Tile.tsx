import React from 'react';
import { getTilePortProfile, isInteractiveTile } from '../game/circuit';
import type {
  CapacitorRuntimeState,
  Direction,
  SignalState,
  TeleporterRole,
  TileState,
} from '../game/types';

export const TELEPORTER_CHANNEL_COLORS: Record<string, string> = {
  A: '#00E5FF',
  B: '#B967FF',
  C: '#FFB020',
  D: '#FF4FD8',
};

export function getTeleporterChannelColor(pairId?: string): string {
  if (!pairId) return TELEPORTER_CHANNEL_COLORS.A;
  return TELEPORTER_CHANNEL_COLORS[pairId.toUpperCase()] ?? '#00E5FF';
}

function signalColor(sig: SignalState | undefined, isGreen: boolean): string {
  if (sig === 'high') return isGreen ? '#39FF88' : '#00E5FF';
  if (sig === 'low') return '#FFB020';
  return '#334B6E';
}

interface TileProps {
  tile: TileState;
  energized: boolean;
  energizedDepth: number;
  /** Solved level: this tile is on the winning path. */
  isWinningPath: boolean;
  /** Derived from the AND-gate evaluation: an input or output route of a HIGH AND gate. */
  isAndActive?: boolean;
  isHinted: boolean;
  disabled?: boolean;
  signalState?: SignalState;
  portInputs?: Partial<Record<Direction, SignalState>>;
  portOutputs?: Partial<Record<Direction, SignalState>>;
  blockedPorts?: Set<Direction>;
  capacitorState?: CapacitorRuntimeState;
  teleporterRole?: TeleporterRole;
  isFaulty?: boolean;
  signalTraceMode?: boolean;
  onInteract?: (row: number, col: number) => void;
}

function recordEqual<T extends object>(a: T | undefined, b: T | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = Object.keys(a) as Array<keyof T>;
  if (keys.length !== Object.keys(b).length) return false;
  for (const k of keys) if (a[k] !== b[k]) return false;
  return true;
}

function setEqual(a: Set<Direction> | undefined, b: Set<Direction> | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

/**
 * Memo comparator. The evaluation derives fresh record and Set objects on every move, so identity
 * alone would re-render every tile. Those props are compared by value. `tile` and `onInteract` stay
 * identity checks: the board is immutable, so an unchanged tile keeps its object.
 */
function tilePropsEqual(prev: TileProps, next: TileProps): boolean {
  for (const key of Object.keys(next) as Array<keyof TileProps>) {
    const p = prev[key];
    const n = next[key];
    if (p === n) continue;
    switch (key) {
      case 'portInputs':
      case 'portOutputs':
        if (!recordEqual(p as object | undefined, n as object | undefined)) return false;
        break;
      case 'blockedPorts':
        if (!setEqual(p as Set<Direction> | undefined, n as Set<Direction> | undefined)) return false;
        break;
      case 'capacitorState':
        if (!recordEqual(p as object | undefined, n as object | undefined)) return false;
        break;
      default:
        return false;
    }
  }
  return true;
}

export const Tile: React.FC<TileProps> = React.memo(
  ({
    tile,
    energized,
    energizedDepth,
    isWinningPath,
    isAndActive = false,
    isHinted,
    disabled = false,
    signalState = energized ? 'high' : 'off',
    portInputs,
    portOutputs,
    blockedPorts,
    capacitorState,
    teleporterRole = 'idle',
    isFaulty = false,
    signalTraceMode = false,
    onInteract,
  }) => {
    const interactive = isInteractiveTile(tile);
    const isLocked = Boolean(tile.properties?.locked);
    const isSwitchOff = tile.type === 'switch' && !tile.isOn;
    const isLowDriven = !energized && signalState === 'low';
    const profile = getTilePortProfile(tile);
    // Green marks an active HIGH route: the winning path of a solved level, or a route that carries
    // the HIGH output of an AND gate. Solved-level styling (tile-cell--winning) keeps isWinningPath only.
    const isGreen = isWinningPath || isAndActive;

    const strokeColor = isFaulty
      ? '#FF3B6B'
      : isGreen
        ? '#39FF88'
        : energized
          ? '#00E5FF'
          : isLowDriven
            ? '#9A7638'
            : '#334B6E';

    const coreColor = isFaulty
      ? '#FFD1DE'
      : isGreen
        ? '#D7FFE9'
        : energized
          ? '#C4F9FF'
          : isLowDriven
            ? '#FFB020'
            : '#4B6894';

    const glowFilter = isFaulty
      ? 'drop-shadow(0 0 7px rgba(255, 59, 107, 0.9))'
      : isGreen
        ? 'drop-shadow(0 0 6px rgba(57, 255, 136, 0.85))'
        : energized
          ? 'drop-shadow(0 0 6px rgba(0, 229, 255, 0.85))'
          : 'none';

    const pulseDelay = `${(energizedDepth * 0.06).toFixed(2)}s`;

    const classNames = [
      'tile-cell',
      tile.type === 'empty' ? 'tile-cell--empty' : '',
      interactive ? 'tile-cell--interactive' : '',
      energized && tile.type !== 'source' && tile.type !== 'destination'
        ? 'tile-cell--energized'
        : '',
      isLowDriven && tile.type !== 'switch' ? 'tile-cell--low' : '',
      isWinningPath ? 'tile-cell--winning' : '',
      tile.type === 'obstacle' ? 'tile-cell--obstacle' : '',
      tile.type === 'source' ? 'tile-cell--source' : '',
      tile.type === 'destination' ? 'tile-cell--destination' : '',
      isSwitchOff ? 'tile-cell--switch-off' : '',
      isFaulty ? 'tile-cell--fault' : '',
      isHinted ? 'tile-cell--hinted' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const ariaLabel = (() => {
      const pos = `Row ${tile.row + 1}, Column ${tile.col + 1}`;
      const lockSuffix = isLocked ? ' (Locked)' : '';
      switch (tile.type) {
        case 'straight':
          return `${pos}: Straight wire, rotation ${tile.rotation} degrees${lockSuffix}.${isLocked ? '' : ' Click to rotate.'}`;
        case 'corner':
          return `${pos}: Corner wire, rotation ${tile.rotation} degrees${lockSuffix}.${isLocked ? '' : ' Click to rotate.'}`;
        case 'switch':
          return `${pos}: Circuit switch, currently ${tile.isOn ? 'ON' : 'OFF'}${lockSuffix}.${isLocked ? '' : ' Click to toggle.'}`;
        case 'source':
          return `${pos}: Power source`;
        case 'destination':
          return `${pos}: Target destination`;
        case 'obstacle':
          return `${pos}: Firewall obstacle`;
        case 'splitter':
          return `${pos}: Signal splitter, rotation ${tile.rotation} degrees${lockSuffix}.`;
        case 'diode':
          return `${pos}: One-way diode, rotation ${tile.rotation} degrees${lockSuffix}.`;
        case 'inverter':
          return `${pos}: Signal inverter, rotation ${tile.rotation} degrees${lockSuffix}.`;
        case 'and_gate':
          return `${pos}: AND logic gate, rotation ${tile.rotation} degrees${lockSuffix}.`;
        case 'xor_gate':
          return `${pos}: XOR logic gate, rotation ${tile.rotation} degrees${lockSuffix}.`;
        case 'teleporter':
          return `${pos}: Teleporter channel ${tile.properties?.pairId ?? 'A'}, role ${teleporterRole}${lockSuffix}.`;
        case 'capacitor':
          return `${pos}: Capacitor, charge ${capacitorState?.charge ?? 0} of ${capacitorState?.threshold ?? tile.properties?.chargeThreshold ?? 2}${lockSuffix}.`;
        default:
          return `${pos}: Empty cell`;
      }
    })();

    const handleClick = () => {
      if (!disabled && interactive && onInteract) {
        onInteract(tile.row, tile.col);
      }
    };

    // Helper signals for dual-input gates (inA = W at 0deg, inB = E at 0deg) and 1-input tiles (in0 = S at 0deg)
    const in0Signal: SignalState = profile.inputs[0]
      ? (portInputs?.[profile.inputs[0]] ?? 'off')
      : 'off';
    const in1Signal: SignalState = profile.inputs[1]
      ? (portInputs?.[profile.inputs[1]] ?? 'off')
      : 'off';
    const out0Signal: SignalState = profile.outputs[0]
      ? (portOutputs?.[profile.outputs[0]] ?? 'off')
      : 'off';

    const portalChannel = (tile.properties?.pairId ?? 'A').toUpperCase();
    const portalColor = isFaulty
      ? '#FF3B6B'
      : isGreen
        ? '#39FF88'
        : getTeleporterChannelColor(portalChannel);

    const capThreshold = capacitorState?.threshold ?? tile.properties?.chargeThreshold ?? 2;
    const capCharge = capacitorState?.charge ?? 0;
    const capDischarged = Boolean(capacitorState?.discharged);
    const isXorConflict = tile.type === 'xor_gate' && in0Signal === 'high' && in1Signal === 'high';
    const isReverseBlocked = Boolean(blockedPorts && blockedPorts.size > 0);

    return (
      <button
        type="button"
        className={classNames}
        onClick={handleClick}
        disabled={disabled || !interactive}
        aria-label={ariaLabel}
        data-tile-type={tile.type}
        data-energized={energized ? 'true' : 'false'}
        data-signal={signalState}
      >
        <div
          className="tile-rotator"
          style={{
            transform:
              tile.type === 'empty' || tile.type === 'obstacle'
                ? 'none'
                : `rotate(${tile.visualRotation}deg)`,
          }}
        >
          <svg className="tile-svg" viewBox="0 0 100 100" fill="none">
            {tile.type === 'empty' && (
              <g opacity="0.28">
                <circle cx="20" cy="20" r="1.5" fill="#4B6894" />
                <circle cx="80" cy="20" r="1.5" fill="#4B6894" />
                <circle cx="20" cy="80" r="1.5" fill="#4B6894" />
                <circle cx="80" cy="80" r="1.5" fill="#4B6894" />
              </g>
            )}

            {tile.type === 'obstacle' && (
              <g>
                <rect
                  x="12"
                  y="12"
                  width="76"
                  height="76"
                  rx="8"
                  fill="#101829"
                  stroke="#364663"
                  strokeWidth="2.5"
                />
                <path
                  d="M22 78 L78 22 M22 50 L50 22 M50 78 L78 50"
                  stroke="#FF3B6B"
                  strokeOpacity="0.22"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                <path
                  d="M36 36 L64 64 M64 36 L36 64"
                  stroke="#FF3B6B"
                  strokeOpacity="0.72"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                />
                <circle cx="22" cy="22" r="2.5" fill="#526585" />
                <circle cx="78" cy="22" r="2.5" fill="#526585" />
                <circle cx="22" cy="78" r="2.5" fill="#526585" />
                <circle cx="78" cy="78" r="2.5" fill="#526585" />
              </g>
            )}

            {tile.type === 'straight' && (
              <g style={{ filter: glowFilter }}>
                <rect x="41" y="0" width="18" height="9" rx="2" fill="#1D2F4C" stroke={strokeColor} strokeWidth="1.5" />
                <rect x="41" y="91" width="18" height="9" rx="2" fill="#1D2F4C" stroke={strokeColor} strokeWidth="1.5" />
                <line x1="50" y1="0" x2="50" y2="100" stroke={strokeColor} strokeWidth="12" />
                <line
                  x1="50"
                  y1="0"
                  x2="50"
                  y2="100"
                  stroke={coreColor}
                  strokeWidth="4"
                  strokeOpacity={energized ? 0.95 : isLowDriven ? 0.8 : 0.45}
                  strokeDasharray={isLowDriven ? '4 6' : undefined}
                />
                {energized && (
                  <line
                    x1="50"
                    y1="0"
                    x2="50"
                    y2="100"
                    stroke="#FFFFFF"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    className="wire-flow"
                    style={{ animationDelay: pulseDelay }}
                  />
                )}
                <circle cx="50" cy="50" r="6" fill="#0D1628" stroke={strokeColor} strokeWidth="2.5" />
                <circle cx="50" cy="50" r="2.2" fill={energized ? '#FFFFFF' : '#4B6894'} />
              </g>
            )}

            {tile.type === 'corner' && (
              <g style={{ filter: glowFilter }}>
                <rect x="41" y="0" width="18" height="9" rx="2" fill="#1D2F4C" stroke={strokeColor} strokeWidth="1.5" />
                <rect x="91" y="41" width="9" height="18" rx="2" fill="#1D2F4C" stroke={strokeColor} strokeWidth="1.5" />
                <path
                  d="M 50 0 L 50 38 Q 50 50 62 50 L 100 50"
                  stroke={strokeColor}
                  strokeWidth="12"
                  strokeLinejoin="round"
                  fill="none"
                />
                <path
                  d="M 50 0 L 50 38 Q 50 50 62 50 L 100 50"
                  stroke={coreColor}
                  strokeWidth="4"
                  strokeOpacity={energized ? 0.95 : isLowDriven ? 0.8 : 0.45}
                  strokeDasharray={isLowDriven ? '4 6' : undefined}
                  fill="none"
                />
                {energized && (
                  <path
                    d="M 50 0 L 50 38 Q 50 50 62 50 L 100 50"
                    stroke="#FFFFFF"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    fill="none"
                    className="wire-flow"
                    style={{ animationDelay: pulseDelay }}
                  />
                )}
                <circle cx="52" cy="48" r="5.5" fill="#0D1628" stroke={strokeColor} strokeWidth="2.5" />
              </g>
            )}

            {tile.type === 'source' && (
              <g style={{ filter: 'drop-shadow(0 0 7px rgba(0, 229, 255, 0.85))' }}>
                <line x1="50" y1="0" x2="50" y2="30" stroke={isGreen ? '#39FF88' : '#00E5FF'} strokeWidth="12" />
                <line x1="50" y1="0" x2="50" y2="30" stroke="#FFFFFF" strokeWidth="4" className="wire-flow" />
                <circle
                  cx="50"
                  cy="54"
                  r="24"
                  stroke="#00E5FF"
                  strokeWidth="2"
                  strokeOpacity="0.65"
                  className="source-pulse-ring"
                />
                <polygon
                  points="50,28 73,41 73,67 50,80 27,67 27,41"
                  fill="#0A223A"
                  stroke={isGreen ? '#39FF88' : '#00E5FF'}
                  strokeWidth="3.5"
                />
                <path
                  d="M53 39 L41 55 H50 L47 69 L59 53 H50 Z"
                  fill={isGreen ? '#39FF88' : '#00E5FF'}
                />
              </g>
            )}

            {tile.type === 'destination' && (
              <g
                style={{
                  filter: isGreen
                    ? 'drop-shadow(0 0 9px rgba(57, 255, 136, 0.95))'
                    : 'none',
                }}
              >
                <line
                  x1="50"
                  y1="0"
                  x2="50"
                  y2="30"
                  stroke={isGreen ? '#39FF88' : '#3C6270'}
                  strokeWidth="12"
                />
                {isGreen && (
                  <line x1="50" y1="0" x2="50" y2="30" stroke="#FFFFFF" strokeWidth="4" className="wire-flow" />
                )}
                <circle
                  cx="50"
                  cy="54"
                  r="24"
                  fill={isGreen ? '#0E3829' : '#0B1729'}
                  stroke="#39FF88"
                  strokeOpacity={isGreen ? 1 : 0.45}
                  strokeWidth="3.5"
                />
                <circle
                  cx="50"
                  cy="54"
                  r="14"
                  fill="none"
                  stroke={isGreen ? '#D7FFE9' : '#39FF88'}
                  strokeOpacity={isGreen ? 0.95 : 0.35}
                  strokeWidth="2.5"
                  strokeDasharray="6 4"
                />
                <circle cx="50" cy="54" r="6" fill={isGreen ? '#39FF88' : '#255248'} />
              </g>
            )}

            {tile.type === 'switch' && (
              <g
                style={{
                  filter: tile.isOn
                    ? glowFilter || 'drop-shadow(0 0 5px rgba(0, 229, 255, 0.45))'
                    : 'drop-shadow(0 0 4px rgba(255, 176, 32, 0.35))',
                }}
              >
                <line x1="50" y1="0" x2="50" y2="28" stroke={tile.isOn ? strokeColor : '#665232'} strokeWidth="12" />
                <line x1="50" y1="72" x2="50" y2="100" stroke={tile.isOn ? strokeColor : '#665232'} strokeWidth="12" />
                <rect
                  x="22"
                  y="26"
                  width="56"
                  height="48"
                  rx="10"
                  fill={tile.isOn ? '#0A2236' : '#1E1610'}
                  stroke={isGreen ? '#39FF88' : tile.isOn ? '#00E5FF' : '#FFB020'}
                  strokeWidth="3"
                />
                <circle cx="50" cy="33" r="4.5" fill={tile.isOn ? (isGreen ? '#39FF88' : '#00E5FF') : '#FFB020'} />
                <circle cx="50" cy="67" r="4.5" fill={tile.isOn ? (isGreen ? '#39FF88' : '#00E5FF') : '#FFB020'} />
                {tile.isOn ? (
                  <>
                    <line x1="50" y1="0" x2="50" y2="100" stroke={isGreen ? '#39FF88' : '#00E5FF'} strokeWidth="6" />
                    {energized && (
                      <line
                        x1="50"
                        y1="0"
                        x2="50"
                        y2="100"
                        stroke="#FFFFFF"
                        strokeWidth="4"
                        strokeLinecap="round"
                        className="wire-flow"
                        style={{ animationDelay: pulseDelay }}
                      />
                    )}
                    <circle cx="50" cy="50" r="8" fill={isGreen ? '#39FF88' : '#00E5FF'} />
                  </>
                ) : (
                  <>
                    <line x1="50" y1="67" x2="66" y2="40" stroke="#FFB020" strokeWidth="4.5" strokeLinecap="round" />
                    <circle cx="50" cy="50" r="3" fill="#FFB020" opacity="0.4" />
                  </>
                )}
              </g>
            )}

            {/* ==================== PHASE 03B NEW TILE RENDERERS ==================== */}

            {/* 1. SPLITTER: Input S -> Outputs W, E (+ N if cross variant) */}
            {tile.type === 'splitter' && (
              <g style={{ filter: glowFilter }}>
                <line x1="50" y1="50" x2="50" y2="100" stroke={strokeColor} strokeWidth="11" />
                <line x1="0" y1="50" x2="100" y2="50" stroke={strokeColor} strokeWidth="11" />
                {tile.properties?.splitterVariant === 'cross' && (
                  <line x1="50" y1="0" x2="50" y2="50" stroke={strokeColor} strokeWidth="11" />
                )}

                <line x1="50" y1="50" x2="50" y2="100" stroke={coreColor} strokeWidth="3.5" strokeOpacity={energized ? 0.95 : 0.45} />
                <line x1="0" y1="50" x2="100" y2="50" stroke={coreColor} strokeWidth="3.5" strokeOpacity={energized ? 0.95 : 0.45} />
                {tile.properties?.splitterVariant === 'cross' && (
                  <line x1="50" y1="0" x2="50" y2="50" stroke={coreColor} strokeWidth="3.5" strokeOpacity={energized ? 0.95 : 0.45} />
                )}

                {energized && (
                  <>
                    <path d="M50 100 V50 H0" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" className="wire-flow" style={{ animationDelay: pulseDelay }} />
                    <path d="M50 100 V50 H100" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" className="wire-flow" style={{ animationDelay: pulseDelay }} />
                    {tile.properties?.splitterVariant === 'cross' && (
                      <line x1="50" y1="100" x2="50" y2="0" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" className="wire-flow" style={{ animationDelay: pulseDelay }} />
                    )}
                  </>
                )}

                {/* Outward output directional chevrons */}
                <path d="M24 44 L15 50 L24 56" stroke={coreColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M76 44 L85 50 L76 56" stroke={coreColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                {tile.properties?.splitterVariant === 'cross' && (
                  <path d="M44 24 L50 15 L56 24" stroke={coreColor} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                )}

                {/* Central diamond splitter prism */}
                <polygon points="50,34 66,50 50,66 34,50" fill="#0B1930" stroke={strokeColor} strokeWidth="3" />
                <circle cx="50" cy="50" r="4.5" fill={energized ? '#FFFFFF' : strokeColor} />
              </g>
            )}

            {/* 2. DIODE: Strict one-way conductor S -> N */}
            {tile.type === 'diode' && (
              <g style={{ filter: glowFilter }}>
                <line x1="50" y1="62" x2="50" y2="100" stroke={signalColor(in0Signal, isGreen)} strokeWidth="10" />
                <line x1="50" y1="0" x2="50" y2="34" stroke={signalColor(out0Signal, isGreen)} strokeWidth="10" />
                {energized && (
                  <line x1="50" y1="100" x2="50" y2="0" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" className="wire-flow" style={{ animationDelay: pulseDelay }} />
                )}
                {/* Semiconductor body */}
                <polygon
                  points="50,34 31,64 69,64"
                  fill={energized ? '#0C2D46' : '#0E182B'}
                  stroke={strokeColor}
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />
                {/* Cathode barrier bar */}
                <line
                  x1="30"
                  y1="31"
                  x2="70"
                  y2="31"
                  stroke={isReverseBlocked ? '#FF3B6B' : energized ? '#FFFFFF' : strokeColor}
                  strokeWidth="5"
                  strokeLinecap="round"
                />
              </g>
            )}

            {/* 3. INVERTER: Reverses driven signal S -> N (HIGH <-> LOW, OFF -> OFF) */}
            {tile.type === 'inverter' && (
              <g style={{ filter: glowFilter }}>
                <line x1="50" y1="66" x2="50" y2="100" stroke={signalColor(in0Signal, false)} strokeWidth="10" />
                <line x1="50" y1="0" x2="50" y2="23" stroke={signalColor(out0Signal, isGreen)} strokeWidth="10" />
                {out0Signal === 'high' && (
                  <line x1="50" y1="23" x2="50" y2="0" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" className="wire-flow" style={{ animationDelay: pulseDelay }} />
                )}
                <polygon
                  points="50,36 32,68 68,68"
                  fill="#121431"
                  stroke={out0Signal === 'high' ? (isGreen ? '#39FF88' : '#00E5FF') : '#B967FF'}
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                {/* Inversion bubble */}
                <circle
                  cx="50"
                  cy="28"
                  r="6.5"
                  fill="#091224"
                  stroke={out0Signal === 'high' ? (isGreen ? '#39FF88' : '#00E5FF') : '#B967FF'}
                  strokeWidth="3"
                />
                <circle cx="50" cy="56" r="3.5" fill={signalColor(in0Signal, false)} />
              </g>
            )}

            {/* 4. AND GATE: Inputs W & E -> Output N */}
            {tile.type === 'and_gate' && (
              <g style={{ filter: glowFilter }}>
                <path d="M 0 50 H 24 V 60 H 34" stroke={signalColor(in0Signal, false)} strokeWidth="8" fill="none" strokeLinejoin="round" />
                <path d="M 100 50 H 76 V 60 H 66" stroke={signalColor(in1Signal, false)} strokeWidth="8" fill="none" strokeLinejoin="round" />
                <line x1="50" y1="0" x2="50" y2="26" stroke={signalColor(out0Signal, isGreen)} strokeWidth="10" />
                {out0Signal === 'high' && (
                  <line x1="50" y1="26" x2="50" y2="0" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" className="wire-flow" style={{ animationDelay: pulseDelay }} />
                )}
                {/* D-shaped AND gate shell */}
                <path
                  d="M 28 72 V 46 A 22 22 0 0 1 72 46 V 72 Z"
                  fill={out0Signal === 'high' ? '#0B2B3F' : '#0E192E'}
                  stroke={out0Signal === 'high' ? strokeColor : '#4B6894'}
                  strokeWidth="3"
                />
                {/* Independent live input status LEDs */}
                <circle cx="38" cy="60" r="4.5" fill={signalColor(in0Signal, false)} />
                <circle cx="62" cy="60" r="4.5" fill={signalColor(in1Signal, false)} />
                <circle cx="50" cy="40" r="4" fill={out0Signal === 'high' ? (isGreen ? '#39FF88' : '#00E5FF') : '#293B5A'} />
              </g>
            )}

            {/* 5. XOR GATE: Inputs W & E -> Output N (exactly one HIGH) */}
            {tile.type === 'xor_gate' && (
              <g style={{ filter: glowFilter }}>
                <path d="M 0 50 H 24 V 62 H 34" stroke={signalColor(in0Signal, false)} strokeWidth="8" fill="none" strokeLinejoin="round" />
                <path d="M 100 50 H 76 V 62 H 66" stroke={signalColor(in1Signal, false)} strokeWidth="8" fill="none" strokeLinejoin="round" />
                <line x1="50" y1="0" x2="50" y2="24" stroke={signalColor(out0Signal, isGreen)} strokeWidth="10" />
                {out0Signal === 'high' && (
                  <line x1="50" y1="24" x2="50" y2="0" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" className="wire-flow" style={{ animationDelay: pulseDelay }} />
                )}
                {/* Double curved XOR base arc */}
                <path d="M 28 76 Q 50 67 72 76" stroke={isXorConflict ? '#FFB020' : '#4B6894'} strokeWidth="2.8" fill="none" strokeLinecap="round" />
                <path
                  d="M 28 69 Q 50 60 72 69 Q 72 38 50 24 Q 28 38 28 69 Z"
                  fill={isXorConflict ? '#281C12' : out0Signal === 'high' ? '#0B2B3F' : '#0E192E'}
                  stroke={isXorConflict ? '#FFB020' : out0Signal === 'high' ? strokeColor : '#4B6894'}
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                {/* Dual live input LEDs */}
                <circle cx="40" cy="55" r="4" fill={signalColor(in0Signal, false)} />
                <circle cx="60" cy="55" r="4" fill={signalColor(in1Signal, false)} />
                <circle cx="50" cy="38" r="3.5" fill={isXorConflict ? '#FFB020' : out0Signal === 'high' ? (isGreen ? '#39FF88' : '#00E5FF') : '#293B5A'} />
              </g>
            )}

            {/* 6. TELEPORTER: Paired portal with channel color, upright glyph & entry/exit indicator */}
            {tile.type === 'teleporter' && (
              <g style={{ filter: `drop-shadow(0 0 6px ${portalColor})` }}>
                <line x1="50" y1="0" x2="50" y2="28" stroke={energized ? portalColor : '#3A5173'} strokeWidth="10" />
                {energized && (
                  <line x1="50" y1="0" x2="50" y2="28" stroke="#FFFFFF" strokeWidth="3.5" className="wire-flow" style={{ animationDelay: pulseDelay }} />
                )}
                {/* Entry / Exit directional chevron near port */}
                {teleporterRole === 'entry' && (
                  <path d="M43 13 L50 21 L57 13" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                )}
                {teleporterRole === 'exit' && (
                  <path d="M43 20 L50 12 L57 20" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                )}
                {/* Concentric portal rings */}
                <circle
                  cx="50"
                  cy="55"
                  r="25"
                  fill="#0B1326"
                  stroke={portalColor}
                  strokeWidth="3"
                  strokeOpacity={energized ? 1 : 0.65}
                />
                <circle
                  cx="50"
                  cy="55"
                  r="17"
                  fill="none"
                  stroke={portalColor}
                  strokeWidth="2"
                  strokeDasharray="6 4"
                  className={energized ? 'portal-spin' : ''}
                />
                {/* Upright channel letter (counter-rotated) */}
                <g transform={`rotate(${-tile.visualRotation}, 50, 55)`}>
                  <text
                    x="50"
                    y="61"
                    textAnchor="middle"
                    fill={portalColor}
                    fontFamily="Orbitron, monospace"
                    fontSize="16"
                    fontWeight="800"
                  >
                    {portalChannel}
                  </text>
                </g>
              </g>
            )}

            {/* 7. CAPACITOR: Discrete-tick charge storage S -> N */}
            {tile.type === 'capacitor' && (
              <g style={{ filter: capDischarged ? glowFilter : 'none' }}>
                <line x1="50" y1="70" x2="50" y2="100" stroke={signalColor(in0Signal, false)} strokeWidth="10" />
                <line x1="50" y1="0" x2="50" y2="30" stroke={signalColor(out0Signal, isGreen)} strokeWidth="10" />
                {capDischarged && (
                  <line x1="50" y1="30" x2="50" y2="0" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" className="wire-flow" style={{ animationDelay: pulseDelay }} />
                )}
                {/* Housing */}
                <rect
                  x="22"
                  y="28"
                  width="56"
                  height="44"
                  rx="7"
                  fill="#0A1629"
                  stroke={capDischarged ? (isGreen ? '#39FF88' : '#00E5FF') : capCharge > 0 ? '#FFB020' : '#435C82'}
                  strokeWidth="2.8"
                />
                {/* Parallel capacitor plates */}
                <line x1="30" y1="36" x2="70" y2="36" stroke={capDischarged ? '#39FF88' : '#00E5FF'} strokeWidth="3.5" strokeLinecap="round" />
                <line x1="30" y1="64" x2="70" y2="64" stroke={in0Signal === 'high' ? '#00E5FF' : '#4B6894'} strokeWidth="3.5" strokeLinecap="round" />
                {/* Segmented discrete charge bars */}
                {Array.from({ length: Math.min(4, capThreshold) }).map((_, idx) => {
                  const segCount = Math.min(4, capThreshold);
                  const filled = capCharge > idx || capDischarged;
                  const segWidth = 34 / segCount - 2;
                  const x = 33 + idx * (34 / segCount);
                  return (
                    <rect
                      key={idx}
                      x={x}
                      y="44"
                      width={Math.max(4, segWidth)}
                      height="12"
                      rx="2"
                      fill={
                        filled
                          ? capDischarged
                            ? isGreen
                              ? '#39FF88'
                              : '#00E5FF'
                            : '#FFB020'
                          : '#1B2A45'
                      }
                    />
                  );
                })}
              </g>
            )}
          </svg>
        </div>

        {/* Subtle corner anchor badge for locked non-rotatable puzzle tiles */}
        {isLocked && (
          <span className="tile-lock-pin" aria-hidden="true" title="Locked tile" />
        )}

        {/* Signal Trace Mode Overlay (kept upright, completely decoupled from simulation) */}
        {signalTraceMode && tile.type !== 'empty' && tile.type !== 'obstacle' && (
          <div className="signal-trace-overlay" aria-hidden="true">
            <span
              className={`trace-pill ${
                isFaulty
                  ? 'trace-pill--err'
                  : signalState === 'high'
                    ? 'trace-pill--hi'
                    : signalState === 'low'
                      ? 'trace-pill--lo'
                      : 'trace-pill--off'
              }`}
            >
              {isFaulty
                ? 'ERR'
                : tile.type === 'capacitor'
                  ? `${capCharge}/${capThreshold}`
                  : tile.type === 'teleporter' && teleporterRole !== 'idle'
                    ? teleporterRole === 'entry'
                      ? `${portalChannel} IN`
                      : teleporterRole === 'exit'
                        ? `${portalChannel} OUT`
                        : `${portalChannel} IO`
                    : signalState === 'high'
                      ? 'HI'
                      : signalState === 'low'
                        ? 'LO'
                        : '0'}
            </span>

            {blockedPorts &&
              Array.from(blockedPorts).map((dir) => (
                <span key={dir} className={`trace-blocked trace-blocked--${dir}`}>
                  ×
                </span>
              ))}
          </div>
        )}
      </button>
    );
  },
  tilePropsEqual
);

Tile.displayName = 'Tile';
