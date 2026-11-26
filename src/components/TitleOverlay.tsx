import React from 'react';
import { Bot, Code2, Gamepad2, Play, User } from 'lucide-react';
import { PLAYER_PALETTES } from '../game/config/BoardConfig';
import { PlayerSetupConfig, PlayerType } from '../game/types';

interface TitleOverlayProps {
  playerCount: number;
  setPlayerCount: (count: number) => void;
  playerConfigs: PlayerSetupConfig[];
  onUpdatePlayer: (index: number, patch: Partial<PlayerSetupConfig>) => void;
  onStartMatch: () => void;
  onOpenScripts: () => void;
  connectedGamepadName: string | null;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  playerCount,
  setPlayerCount,
  playerConfigs,
  onUpdatePlayer,
  onStartMatch,
  onOpenScripts,
  connectedGamepadName,
}) => {
  const activeConfigs = playerConfigs.slice(0, playerCount);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Subtle directional left scrim so Title copy stays WCAG AA legible while leaving the live 3D board bright */}
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(16, 13, 10, 0.92) 0%, rgba(16, 13, 10, 0.72) 34%, rgba(16, 13, 10, 0.14) 64%, rgba(16, 13, 10, 0.05) 100%)',
        }}
      />

      {/* Main Left Editorial Lockup & Local Multiplayer Setup */}
      <div className="my-auto max-w-[440px] w-full pointer-events-auto">
        {/* Bespoke inline SVG Title Lockup */}
        <div className="mb-7">
          <svg
            viewBox="0 0 360 92"
            className="w-full max-w-[340px] h-auto"
            role="img"
            aria-label="Serpent & Ascent 3D"
          >
            {/* Geometric Ladder + Coiled Serpent Emblem */}
            <g transform="translate(2, 6)">
              <rect
                x="0"
                y="0"
                width="68"
                height="68"
                rx="10"
                fill="#1d1813"
                stroke="#d4af37"
                strokeWidth="1.5"
                strokeOpacity="0.65"
              />
              {/* Ladder rails */}
              <line x1="22" y1="12" x2="22" y2="56" stroke="#d4af37" strokeWidth="2.6" strokeLinecap="round" />
              <line x1="46" y1="12" x2="46" y2="56" stroke="#d4af37" strokeWidth="2.6" strokeLinecap="round" />
              {/* Ladder rungs */}
              <line x1="22" y1="21" x2="46" y2="21" stroke="#b38e3d" strokeWidth="2" />
              <line x1="22" y1="34" x2="46" y2="34" stroke="#b38e3d" strokeWidth="2" />
              <line x1="22" y1="47" x2="46" y2="47" stroke="#b38e3d" strokeWidth="2" />
              {/* Sinuous jade serpent weaving through the ladder */}
              <path
                d="M14 54 C 14 40, 54 44, 54 30 C 54 18, 28 22, 34 12"
                fill="none"
                stroke="#43b581"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <circle cx="34" cy="12" r="3.8" fill="#f2d179" />
            </g>

            {/* Wordmark Typography */}
            <text
              x="86"
              y="38"
              fill="#f7f1e6"
              fontFamily="Fraunces, Georgia, serif"
              fontWeight="700"
              fontSize="29"
              letterSpacing="-0.4"
            >
              Serpent &amp; Ascent
            </text>
            <text
              x="88"
              y="62"
              fill="#c9a85c"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontWeight="600"
              fontSize="12"
              letterSpacing="2.4"
            >
              3D TABLETOP EDITION
            </text>
          </svg>
        </div>

        {/* Setup Panel (Single elevation, solid dark walnut, zero backdrop-filter) */}
        <div className="bg-[#181410]/95 border border-[#d4af37]/25 rounded-xl p-5 shadow-2xl">
          <div className="flex items-center justify-between gap-4 mb-4">
            <span className="text-sm font-semibold text-[#efe6d6]">Local Players</span>
            <div className="flex items-center gap-1 bg-[#100d0a] p-1 rounded-lg border border-white/10">
              {[2, 3, 4].map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setPlayerCount(count)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    playerCount === count
                      ? 'bg-[#d4af37] text-[#14100c]'
                      : 'text-[#b5a998] hover:text-[#f5efe6]'
                  }`}
                >
                  {count}P
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 mb-5">
            {activeConfigs.map((cfg, idx) => {
              const palette = PLAYER_PALETTES[cfg.paletteIndex % PLAYER_PALETTES.length];
              const isBot = cfg.type === PlayerType.Bot;
              return (
                <div
                  key={cfg.id}
                  className="flex items-center gap-3 px-3 py-2 rounded-lg bg-[#120f0c] border border-white/8"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/25"
                    style={{ backgroundColor: palette.primaryHex }}
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={cfg.name}
                    maxLength={14}
                    aria-label={`Player ${idx + 1} name`}
                    onChange={(e) => onUpdatePlayer(idx, { name: e.target.value })}
                    className="flex-1 min-w-0 bg-transparent text-sm font-medium text-[#f5efe6] placeholder-[#7d7265] focus:outline-none focus-visible:underline"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePlayer(idx, {
                        type: isBot ? PlayerType.Human : PlayerType.Bot,
                      })
                    }
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isBot
                        ? 'bg-[#28221b] text-[#d6c7b2] hover:bg-[#332b22]'
                        : 'bg-[#21332a] text-[#9de3be] hover:bg-[#294035]'
                    }`}
                  >
                    {isBot ? <Bot className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
                    <span>{isBot ? 'AI Bot' : 'Human'}</span>
                  </button>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onStartMatch}
            className="w-full flex items-center justify-center gap-2.5 py-3 px-5 rounded-lg bg-[#d4af37] hover:bg-[#e1be4d] active:scale-[0.99] text-[#14100c] font-bold text-sm tracking-wide transition-all cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start Match</span>
          </button>

          <div className="mt-3.5 pt-3 border-t border-white/10 flex items-center justify-between text-xs text-[#a89b89]">
            <button
              type="button"
              onClick={onOpenScripts}
              className="inline-flex items-center gap-1.5 text-[#d4af37] hover:text-[#eccb62] transition-colors cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Unity C# Scripts</span>
            </button>
            <div className="flex items-center gap-1.5 text-[#a89b89]">
              <span>Exact 100 Finish</span>
              <span aria-hidden="true">·</span>
              <span>Roll 6 Bonus</span>
            </div>
          </div>
        </div>
      </div>

      {/* Single Flat Control-Hint Footer Line */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#b8ab99]">
        <div className="flex items-center gap-2.5">
          <span>Space / A Roll</span>
          <span aria-hidden="true">·</span>
          <span>WASD / Stick Orbit</span>
          <span aria-hidden="true">·</span>
          <span>C / Y Camera</span>
          <span aria-hidden="true">·</span>
          <span>H Hide HUD</span>
          <span aria-hidden="true">·</span>
          <span>Esc Pause</span>
        </div>
        {connectedGamepadName && (
          <div className="inline-flex items-center gap-1.5 text-[#9de3be]">
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>{connectedGamepadName}</span>
          </div>
        )}
      </div>
    </div>
  );
};
