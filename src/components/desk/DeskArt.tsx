import React from 'react';
import type { ToolId } from './tools';
import './desk.css';

interface DeskArtProps {
  tool: ToolId;
  playing: boolean;
  onDone: () => void;
  className?: string;
}

export const DeskArt: React.FC<DeskArtProps> = ({ tool, playing, onDone, className }) => {
  const handleEnd = (event: React.AnimationEvent) => {
    if (event.target === event.currentTarget) {
      onDone();
    }
  };

  return (
    <svg
      className={className ? `desk-art ${className}` : 'desk-art'}
      viewBox="0 0 240 180"
      aria-hidden="true"
      data-tool={tool}
      data-playing={playing ? 'true' : 'false'}
    >
      {tool === 'merge' && (
        <>
          <g transform="rotate(-5 90 104)">
            <g className="merge-sheet-left">
              <rect x="40" y="54" width="76" height="102" rx="4" fill="var(--desk-paper)" />
              <rect x="52" y="76" width="46" height="5" rx="2.5" fill="var(--desk-rule)" />
              <rect x="52" y="90" width="52" height="5" rx="2.5" fill="var(--desk-rule)" />
              <rect x="52" y="104" width="38" height="5" rx="2.5" fill="var(--desk-rule)" />
              <rect x="52" y="118" width="48" height="5" rx="2.5" fill="var(--desk-rule)" />
            </g>
          </g>
          <g transform="rotate(4 146 104)">
            <g className="merge-sheet-right">
              <rect x="116" y="54" width="76" height="102" rx="4" fill="var(--desk-paper)" />
              <rect x="128" y="76" width="44" height="5" rx="2.5" fill="var(--desk-rule)" />
              <rect x="128" y="90" width="52" height="5" rx="2.5" fill="var(--desk-rule)" />
              <rect x="128" y="104" width="48" height="5" rx="2.5" fill="var(--desk-rule)" />
              <rect x="128" y="118" width="34" height="5" rx="2.5" fill="var(--desk-rule)" />
            </g>
          </g>
          <g className="merge-staple" opacity="0">
            <rect x="110" y="64" width="16" height="4" rx="1.5" fill="var(--desk-ink)" />
          </g>
          {/* Red stapler: flat steel base and straight rounded red arm hinged at right */}
          <g className="merge-stapler" onAnimationEnd={handleEnd}>
            <rect x="104" y="62" width="80" height="8" rx="3" fill="var(--desk-steel)" />
            <g transform="rotate(14 178 60)">
              <g className="merge-stapler-arm">
                <rect x="100" y="42" width="84" height="14" rx="7" fill="var(--desk-red)" />
              </g>
            </g>
            <circle cx="178" cy="60" r="4.5" fill="var(--desk-ink)" />
          </g>
        </>
      )}

      {tool === 'split' && (
        <>
          <g className="split-top">
            <rect x="44" y="34" width="114" height="56" rx="4" fill="var(--desk-paper)" />
            <rect x="58" y="50" width="64" height="5" rx="2.5" fill="var(--desk-rule)" />
            <rect x="58" y="64" width="84" height="5" rx="2.5" fill="var(--desk-rule)" />
          </g>
          <g className="split-bottom">
            <rect x="44" y="94" width="114" height="56" rx="4" fill="var(--desk-paper)" />
            <rect x="58" y="110" width="78" height="5" rx="2.5" fill="var(--desk-rule)" />
            <rect x="58" y="124" width="54" height="5" rx="2.5" fill="var(--desk-rule)" />
          </g>
          <line
            x1="44"
            y1="92"
            x2="158"
            y2="92"
            stroke="var(--desk-rule)"
            strokeWidth="2.5"
            strokeDasharray="6 5"
          />
          <g className="split-scissors" onAnimationEnd={handleEnd}>
            {/* Top blade grouped with bottom ring (crossing at pivot 174, 92) */}
            <g className="split-blade-top">
              <polygon points="174,90 124,78 126,86 174,95" fill="var(--desk-steel)" />
              <line
                x1="174"
                y1="92"
                x2="196"
                y2="108"
                stroke="var(--desk-red)"
                strokeWidth="6"
                strokeLinecap="round"
              />
              <circle cx="200" cy="111" r="13" fill="var(--desk-red)" />
              <circle cx="200" cy="111" r="6" fill="var(--bg-primary)" />
            </g>
            {/* Bottom blade grouped with top ring (crossing at pivot 174, 92) */}
            <g className="split-blade-bottom">
              <polygon points="174,94 124,106 126,98 174,89" fill="var(--desk-steel)" />
              <line
                x1="174"
                y1="92"
                x2="196"
                y2="76"
                stroke="var(--desk-red)"
                strokeWidth="6"
                strokeLinecap="round"
              />
              <circle cx="200" cy="73" r="13" fill="var(--desk-red)" />
              <circle cx="200" cy="73" r="6" fill="var(--bg-primary)" />
            </g>
            <circle cx="174" cy="92" r="3.5" fill="var(--desk-ink)" />
          </g>
        </>
      )}

      {tool === 'id-photo' && (
        <>
          {/* White print border */}
          <rect x="44" y="24" width="106" height="134" rx="4" fill="var(--desk-paper)" />
          {/* Yellow patterned background */}
          <rect x="54" y="34" width="86" height="114" rx="2" fill="var(--desk-yellow)" />
          <circle cx="70" cy="52" r="5" fill="var(--desk-paper)" opacity="0.45" />
          <circle cx="122" cy="54" r="6" fill="var(--desk-paper)" opacity="0.45" />
          <circle cx="68" cy="90" r="4" fill="var(--desk-paper)" opacity="0.45" />
          <circle cx="126" cy="96" r="5" fill="var(--desk-paper)" opacity="0.45" />
          {/* Plain light-blue replacement wipe */}
          <g className="photo-blue-bg" onAnimationEnd={handleEnd} opacity="0">
            <rect x="54" y="34" width="86" height="114" rx="2" fill="var(--accent-primary-light)" />
          </g>
          {/* Simple head and shoulders ending flush at photo bottom (y=148) */}
          <path d="M63 148 A34 26 0 0 1 131 148 Z" fill="var(--desk-blue)" />
          <circle cx="97" cy="84" r="21" fill="var(--desk-ink)" />
          <ellipse cx="97" cy="88" rx="17" ry="19" fill="var(--desk-pink)" />
          {/* Small camera */}
          <rect x="162" y="72" width="52" height="36" rx="6" fill="var(--desk-ink)" />
          <rect x="172" y="64" width="18" height="10" rx="3" fill="var(--desk-ink)" />
          <circle cx="188" cy="90" r="11" fill="var(--desk-steel)" />
          <circle cx="188" cy="90" r="6" fill="var(--desk-blue)" />
          <g className="photo-flash" opacity="0">
            <polygon
              points="190,40 194,54 208,58 194,62 190,76 186,62 172,58 186,54"
              fill="var(--desk-yellow)"
            />
          </g>
        </>
      )}

      {tool === 'edit' && (
        <>
          <g>
            <rect x="30" y="46" width="52" height="88" rx="5" fill="var(--desk-paper)" />
            <rect x="40" y="96" width="32" height="4" rx="2" fill="var(--desk-rule)" />
            <rect x="40" y="106" width="24" height="4" rx="2" fill="var(--desk-rule)" />
            <text
              x="56"
              y="80"
              textAnchor="middle"
              fontSize="24"
              fontWeight="800"
              fill="var(--desk-ink)"
            >
              1
            </text>
          </g>
          <g className="edit-card-3" onAnimationEnd={handleEnd}>
            <rect x="94" y="46" width="52" height="88" rx="5" fill="var(--desk-paper)" />
            <rect x="104" y="96" width="32" height="4" rx="2" fill="var(--desk-rule)" />
            <rect x="104" y="106" width="24" height="4" rx="2" fill="var(--desk-rule)" />
            <text
              x="120"
              y="80"
              textAnchor="middle"
              fontSize="24"
              fontWeight="800"
              fill="var(--desk-blue)"
            >
              3
            </text>
          </g>
          <g className="edit-card-2">
            <rect x="158" y="46" width="52" height="88" rx="5" fill="var(--desk-paper)" />
            <rect x="168" y="96" width="32" height="4" rx="2" fill="var(--desk-rule)" />
            <rect x="168" y="106" width="24" height="4" rx="2" fill="var(--desk-rule)" />
            <text
              x="184"
              y="80"
              textAnchor="middle"
              fontSize="24"
              fontWeight="800"
              fill="var(--desk-green)"
            >
              2
            </text>
          </g>
        </>
      )}

      {tool === 'convert' && (
        <>
          {/* Photo going in at the top */}
          <g className="convert-photo-in" onAnimationEnd={handleEnd}>
            <rect x="88" y="18" width="64" height="46" rx="4" fill="var(--desk-paper)" />
            <rect x="94" y="24" width="52" height="34" rx="2" fill="var(--desk-yellow)" />
            <polygon points="94,58 112,38 128,58" fill="var(--desk-green)" />
            <circle cx="134" cy="34" r="5" fill="var(--desk-paper)" />
          </g>
          {/* Sheet coming out below */}
          <g className="convert-sheet-out">
            <rect x="86" y="108" width="68" height="52" rx="4" fill="var(--desk-paper)" />
            <rect x="98" y="122" width="44" height="5" rx="2.5" fill="var(--desk-rule)" />
            <rect x="98" y="134" width="36" height="5" rx="2.5" fill="var(--desk-rule)" />
            <rect x="98" y="146" width="40" height="5" rx="2.5" fill="var(--desk-rule)" />
          </g>
          {/* Blue machine body */}
          <rect x="56" y="58" width="128" height="58" rx="10" fill="var(--desk-blue)" />
          <rect x="80" y="64" width="80" height="6" rx="3" fill="var(--desk-ink)" />
          <rect x="80" y="104" width="80" height="6" rx="3" fill="var(--desk-ink)" />
          <circle cx="164" cy="86" r="6" fill="var(--desk-yellow)" />
        </>
      )}

      {tool === 'compress' && (
        <>
          {/* Base */}
          <rect x="44" y="152" width="152" height="12" rx="4" fill="var(--desk-green)" />
          {/* Side posts */}
          <rect x="54" y="54" width="10" height="100" rx="3" fill="var(--desk-steel)" />
          <rect x="176" y="54" width="10" height="100" rx="3" fill="var(--desk-steel)" />
          {/* Top bar */}
          <rect x="44" y="44" width="152" height="14" rx="4" fill="var(--desk-green)" />
          {/* Paper stack */}
          <g className="compress-stack">
            <rect x="76" y="138" width="88" height="12" rx="2" fill="var(--desk-paper)" />
            <rect x="76" y="124" width="88" height="12" rx="2" fill="var(--desk-rule)" />
            <rect x="76" y="110" width="88" height="12" rx="2" fill="var(--desk-paper)" />
            <rect x="76" y="96" width="88" height="12" rx="2" fill="var(--desk-rule)" />
          </g>
          {/* Screw and press plate */}
          <g className="compress-plate" onAnimationEnd={handleEnd}>
            <rect x="114" y="20" width="12" height="68" rx="3" fill="var(--desk-steel)" />
            <rect x="94" y="18" width="52" height="10" rx="5" fill="var(--desk-green)" />
            <rect x="70" y="84" width="100" height="12" rx="3" fill="var(--desk-ink)" />
          </g>
        </>
      )}

      {tool === 'crop' && (
        <>
          {/* Yellow trimmer board */}
          <rect x="36" y="42" width="150" height="114" rx="8" fill="var(--desk-yellow)" />
          {/* Grid rules on board */}
          <rect x="48" y="54" width="112" height="4" rx="2" fill="var(--desk-ink)" opacity="0.2" />
          {/* Sheet on trimmer */}
          <rect x="64" y="64" width="98" height="78" rx="3" fill="var(--desk-paper)" />
          <rect x="76" y="82" width="58" height="5" rx="2.5" fill="var(--desk-rule)" />
          <rect x="76" y="96" width="68" height="5" rx="2.5" fill="var(--desk-rule)" />
          <rect x="76" y="110" width="50" height="5" rx="2.5" fill="var(--desk-rule)" />
          {/* Offcut strip */}
          <g className="crop-strip">
            <rect x="162" y="64" width="18" height="78" rx="2" fill="var(--desk-paper)" />
          </g>
          {/* Hinged trimmer arm */}
          <g className="crop-arm" onAnimationEnd={handleEnd}>
            <rect x="158" y="38" width="8" height="110" rx="4" fill="var(--desk-steel)" transform="rotate(-24 162 44)" />
            <circle cx="162" cy="44" r="6" fill="var(--desk-ink)" />
            <rect x="155" y="138" width="14" height="26" rx="6" fill="var(--desk-red)" transform="rotate(-24 162 44)" />
          </g>
        </>
      )}

      {tool === 'add-pages' && (
        <>
          {/* Open blue ring binder */}
          <rect x="34" y="62" width="172" height="96" rx="8" fill="var(--desk-blue)" />
          <rect x="44" y="70" width="70" height="80" rx="3" fill="var(--desk-paper)" />
          <rect x="126" y="70" width="70" height="80" rx="3" fill="var(--desk-paper)" />
          <rect x="54" y="88" width="48" height="4.5" rx="2" fill="var(--desk-rule)" />
          <rect x="54" y="100" width="40" height="4.5" rx="2" fill="var(--desk-rule)" />
          <rect x="136" y="88" width="48" height="4.5" rx="2" fill="var(--desk-rule)" />
          <rect x="136" y="100" width="44" height="4.5" rx="2" fill="var(--desk-rule)" />
          {/* Pink sheet held above the rings */}
          <g className="add-pink-sheet" onAnimationEnd={handleEnd}>
            <rect x="126" y="24" width="70" height="80" rx="3" fill="var(--desk-pink)" />
            <rect x="136" y="42" width="46" height="4.5" rx="2" fill="var(--desk-paper)" opacity="0.7" />
            <rect x="136" y="54" width="36" height="4.5" rx="2" fill="var(--desk-paper)" opacity="0.7" />
          </g>
          {/* Binder rings */}
          <rect x="112" y="82" width="16" height="6" rx="3" fill="var(--desk-steel)" />
          <rect x="112" y="107" width="16" height="6" rx="3" fill="var(--desk-steel)" />
          <rect x="112" y="132" width="16" height="6" rx="3" fill="var(--desk-steel)" />
        </>
      )}
    </svg>
  );
};
