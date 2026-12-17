import React from 'react';

export const CyberBackground: React.FC = React.memo(() => {
  return (
    <div className="cyber-bg" aria-hidden="true">
      {/* Primary & major-sector drifting cybernetic grid */}
      <div className="cyber-bg__grid" />
      <div className="cyber-bg__scanline" />

      {/* Orthogonal electrical circuit network with travelling cyan & green wire pulses */}
      <svg
        className="cyber-bg__traces"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <filter id="cyberGlowCyan" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="cyberGlowGreen" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Base PCB circuit tracks */}
        <g stroke="#00E5FF" strokeWidth="1.25" strokeOpacity="0.2">
          {/* Original 4 corner pathways retained */}
          <path d="M0 160 H260 L310 210 H560" />
          <path d="M1440 240 H1120 L1070 190 H840" />
          <path d="M120 900 V660 L180 600 H460" />
          <path d="M1320 900 V640 L1260 580 H940" />
          {/* Extended outer & mid-field circuit buses */}
          <path d="M0 440 H150 L200 390 H360" />
          <path d="M1440 480 H1260 L1210 530 H1060" />
          <path d="M520 0 V96 L568 144 H760" />
          <path d="M920 900 V796 L872 748 H640" />
        </g>

        {/* Secondary fine green branch tracks */}
        <g stroke="#39FF88" strokeWidth="1" strokeOpacity="0.16">
          <path d="M0 720 H190 L240 670 H390" />
          <path d="M1440 120 H1220 L1170 170 H1010" />
          <path d="M310 210 V310 L350 350" />
          <path d="M1070 190 V310 L1110 350" />
        </g>

        {/* Animated cyan electrical pulses */}
        <g
          stroke="#00E5FF"
          strokeWidth="2.3"
          strokeLinecap="round"
          filter="url(#cyberGlowCyan)"
          className="bg-trace-pulse"
        >
          <path d="M0 160 H260 L310 210 H560" />
          <path d="M1440 240 H1120 L1070 190 H840" />
          <path d="M0 440 H150 L200 390 H360" />
          <path d="M520 0 V96 L568 144 H760" />
        </g>

        {/* Animated electric-green pulses */}
        <g
          stroke="#39FF88"
          strokeWidth="2.1"
          strokeLinecap="round"
          filter="url(#cyberGlowGreen)"
          className="bg-trace-pulse--green"
        >
          <path d="M120 900 V660 L180 600 H460" />
          <path d="M1320 900 V640 L1260 580 H940" />
          <path d="M1440 480 H1260 L1210 530 H1060" />
          <path d="M920 900 V796 L872 748 H640" />
        </g>

        {/* Subtle glowing circuit nodes & vias */}
        <g fill="#00E5FF">
          <circle cx="560" cy="210" r="3.5" className="bg-node-pulse" />
          <circle cx="840" cy="190" r="3.5" className="bg-node-pulse" />
          <circle cx="260" cy="160" r="2.5" fillOpacity="0.55" />
          <circle cx="1120" cy="240" r="2.5" fillOpacity="0.55" />
          <circle cx="360" cy="390" r="3" fillOpacity="0.5" />
          <circle cx="760" cy="144" r="3" className="bg-node-pulse" />
        </g>

        <g fill="#39FF88">
          <circle cx="460" cy="600" r="3.5" className="bg-node-pulse--delayed" />
          <circle cx="940" cy="580" r="3.5" className="bg-node-pulse--delayed" />
          <circle cx="1060" cy="530" r="3" fillOpacity="0.5" />
          <circle cx="640" cy="748" r="3" className="bg-node-pulse--delayed" />
        </g>
      </svg>

      {/* Soft edge vignette for foreground readability */}
      <div className="cyber-bg__vignette" />
    </div>
  );
});

CyberBackground.displayName = 'CyberBackground';
