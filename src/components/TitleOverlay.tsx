import React, { useState } from 'react';
import {
  Bot,
  Check,
  Code2,
  Copy,
  Gamepad2,
  Globe,
  Link2,
  LogOut,
  Play,
  Plus,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { PLAYER_PALETTES } from '../game/config/BoardConfig';
import {
  ConnectionStatus,
  OnlineRoomState,
} from '../game/network/MultiplayerTypes';
import { PlayerSetupConfig, PlayerType } from '../game/types';

export type SetupMode = 'local' | 'online';

interface TitleOverlayProps {
  setupMode: SetupMode;
  setSetupMode: (mode: SetupMode) => void;
  playerCount: number;
  setPlayerCount: (count: number) => void;
  playerConfigs: PlayerSetupConfig[];
  onUpdatePlayer: (index: number, patch: Partial<PlayerSetupConfig>) => void;
  onStartMatch: () => void;
  onOpenScripts: () => void;
  connectedGamepadName: string | null;
  // Online multiplayer props
  onlineName: string;
  setOnlineName: (name: string) => void;
  joinCode: string;
  setJoinCode: (code: string) => void;
  onlineRoom: OnlineRoomState | null;
  localPlayerId: number | null;
  connectionStatus: ConnectionStatus;
  roomError: string | null;
  onClearRoomError: () => void;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onAddBot: () => void;
  onRemoveBot: () => void;
  onStartOnlineMatch: () => void;
  onLeaveRoom: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  setupMode,
  setSetupMode,
  playerCount,
  setPlayerCount,
  playerConfigs,
  onUpdatePlayer,
  onStartMatch,
  onOpenScripts,
  connectedGamepadName,
  onlineName,
  setOnlineName,
  joinCode,
  setJoinCode,
  onlineRoom,
  localPlayerId,
  connectionStatus,
  roomError,
  onClearRoomError,
  onCreateRoom,
  onJoinRoom,
  onAddBot,
  onRemoveBot,
  onStartOnlineMatch,
  onLeaveRoom,
}) => {
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);
  const activeConfigs = playerConfigs.slice(0, playerCount);

  const isHost =
    onlineRoom !== null &&
    localPlayerId !== null &&
    onlineRoom.hostPlayerId === localPlayerId;
  const hasBots = onlineRoom?.players.some((p) => p.isBot) ?? false;
  const canStartOnline = isHost && (onlineRoom?.players.length ?? 0) >= 2;

  const copyText = (text: string, field: 'code' | 'link') => {
    if (!navigator.clipboard) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedField(field);
        window.setTimeout(() => {
          setCopiedField((prev) => (prev === field ? null : prev));
        }, 1800);
      })
      .catch(() => {
        // Ignore clipboard errors in restricted frames
      });
  };

  const handleCopyCode = () => {
    if (!onlineRoom) return;
    copyText(onlineRoom.code, 'code');
  };

  const handleCopyInviteLink = () => {
    if (!onlineRoom) return;
    const url = new URL(window.location.href);
    url.searchParams.set('code', onlineRoom.code);
    copyText(url.toString(), 'link');
  };

  const statusLabel = (() => {
    switch (connectionStatus) {
      case 'connected':
        return 'Room Synced';
      case 'connecting':
        return 'Connecting...';
      case 'reconnecting':
        return 'Reconnecting...';
      default:
        return 'Offline';
    }
  })();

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

      {/* Main Left Editorial Lockup & Match Setup */}
      <div className="my-auto max-w-[448px] w-full pointer-events-auto">
        {/* Bespoke inline SVG Title Lockup */}
        <div className="mb-6">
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
          {/* 2-Tab Mode Switcher: Local Match vs Online Room */}
          <div className="grid grid-cols-2 gap-1 bg-[#100d0a] p-1 rounded-lg border border-white/10 mb-4">
            <button
              type="button"
              onClick={() => {
                onClearRoomError();
                setSetupMode('local');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                setupMode === 'local'
                  ? 'bg-[#2a2319] text-[#f3d47a] border border-[#d4af37]/35'
                  : 'text-[#a89b89] hover:text-[#f5efe6] border border-transparent'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Local Match</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClearRoomError();
                setSetupMode('online');
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                setupMode === 'online'
                  ? 'bg-[#2a2319] text-[#f3d47a] border border-[#d4af37]/35'
                  : 'text-[#a89b89] hover:text-[#f5efe6] border border-transparent'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Online Room</span>
            </button>
          </div>

          {setupMode === 'local' ? (
            <>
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
            </>
          ) : !onlineRoom ? (
            /* Online Room Entry: Host or Join with 6-char Game Code */
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="online-player-name"
                  className="block text-xs font-medium text-[#b8ab99] mb-1.5"
                >
                  Your Display Name
                </label>
                <input
                  id="online-player-name"
                  type="text"
                  value={onlineName}
                  maxLength={14}
                  placeholder="Player 1"
                  onChange={(e) => {
                    onClearRoomError();
                    setOnlineName(e.target.value);
                  }}
                  className="w-full px-3 py-2.5 rounded-lg bg-[#120f0c] border border-white/12 text-sm font-medium text-[#f5efe6] placeholder-[#7d7265] focus:outline-none focus:border-[#d4af37]/60"
                />
              </div>

              <button
                type="button"
                onClick={onCreateRoom}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#d4af37] hover:bg-[#e1be4d] active:scale-[0.99] text-[#14100c] font-bold text-sm transition-all cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>Host New Room</span>
              </button>

              <div className="flex items-center gap-3 text-[11px] text-[#8d8170]">
                <span className="h-px flex-1 bg-white/10" />
                <span>or join with a Game Code</span>
                <span className="h-px flex-1 bg-white/10" />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onJoinRoom();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={joinCode}
                  maxLength={6}
                  aria-label="6-character game code"
                  placeholder="GAME CODE"
                  onChange={(e) => {
                    onClearRoomError();
                    const cleaned = e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, '')
                      .slice(0, 6);
                    setJoinCode(cleaned);
                  }}
                  className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-[#120f0c] border border-white/12 font-mono text-sm font-semibold tracking-[0.2em] text-[#f3d47a] placeholder-[#6e6357] placeholder:tracking-normal placeholder:font-sans focus:outline-none focus:border-[#d4af37]/60"
                />
                <button
                  type="submit"
                  disabled={joinCode.trim().length < 6}
                  className={`px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    joinCode.trim().length >= 6
                      ? 'bg-[#2a2319] hover:bg-[#362d20] border border-[#d4af37]/50 text-[#f3d47a] cursor-pointer'
                      : 'bg-[#1f1a15] border border-white/8 text-[#786d5f] cursor-not-allowed'
                  }`}
                >
                  Join
                </button>
              </form>

              {roomError && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-lg bg-[#2a1715] border border-[#d65047]/50 text-xs text-[#f0a59f]"
                >
                  {roomError}
                </div>
              )}

              <p className="text-[11px] leading-relaxed text-[#9e907e]">
                Open this app on another device or browser tab and enter the 6-character Game Code—or open the shared invite link—to sync live on the same 3D board.
              </p>
            </div>
          ) : (
            /* Active Online Room Lobby */
            <div className="space-y-4">
              {/* Game Code & Share Controls */}
              <div className="p-3 rounded-lg bg-[#120f0c] border border-[#d4af37]/30 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-medium text-[#a89b89]">
                    Game Code · <span className="text-[#9de3be]">{statusLabel}</span>
                  </div>
                  <div className="font-mono text-2xl font-bold tracking-[0.22em] text-[#f3d47a] tabular-nums mt-0.5">
                    {onlineRoom.code}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#262018] hover:bg-[#332b20] border border-white/10 text-xs font-medium text-[#efe6d6] transition-colors cursor-pointer"
                  >
                    {copiedField === 'code' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#9de3be]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#d4af37]" />
                        <span>Copy Code</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#262018] hover:bg-[#332b20] border border-white/10 text-xs font-medium text-[#d4af37] transition-colors cursor-pointer"
                  >
                    {copiedField === 'link' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#9de3be]" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Invite Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Synced Player Roster */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-[#efe6d6] tabular-nums">
                    Players ({onlineRoom.players.length}/4)
                  </span>
                  {isHost && (
                    <div className="flex items-center gap-1.5">
                      {onlineRoom.players.length < 4 && (
                        <button
                          type="button"
                          onClick={onAddBot}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#241e18] hover:bg-[#2f271f] border border-white/10 text-[11px] font-medium text-[#efe6d6] transition-colors cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Bot</span>
                        </button>
                      )}
                      {hasBots && (
                        <button
                          type="button"
                          onClick={onRemoveBot}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#241e18] hover:bg-[#2f271f] border border-white/10 text-[11px] font-medium text-[#cbbda9] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove Bot</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {onlineRoom.players.map((p) => {
                    const palette = PLAYER_PALETTES[p.paletteIndex % PLAYER_PALETTES.length];
                    const isMe = p.id === localPlayerId;
                    const isSeatHost = p.id === onlineRoom.hostPlayerId;
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg bg-[#120f0c] border border-white/8"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/25"
                            style={{ backgroundColor: palette.primaryHex }}
                            aria-hidden="true"
                          />
                          <span className="text-sm font-medium text-[#f5efe6] truncate">
                            {p.name}
                          </span>
                          {isMe && (
                            <span className="text-[11px] font-medium text-[#f3d47a] shrink-0">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] shrink-0">
                          {isSeatHost && (
                            <span className="text-[#d4af37] font-semibold">Host</span>
                          )}
                          {p.isBot ? (
                            <span className="inline-flex items-center gap-1 text-[#b8ab99]">
                              <Bot className="w-3 h-3" />
                              AI Bot
                            </span>
                          ) : !p.connected ? (
                            <span className="text-[#d67a73]">Offline</span>
                          ) : (
                            <span className="text-[#9de3be]">Ready</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {roomError && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-lg bg-[#2a1715] border border-[#d65047]/50 text-xs text-[#f0a59f]"
                >
                  {roomError}
                </div>
              )}

              {/* Start / Waiting + Leave Controls */}
              <div className="space-y-2">
                {isHost ? (
                  <button
                    type="button"
                    disabled={!canStartOnline}
                    onClick={onStartOnlineMatch}
                    className={`w-full flex items-center justify-center gap-2.5 py-3 px-5 rounded-lg font-bold text-sm tracking-wide transition-all ${
                      canStartOnline
                        ? 'bg-[#d4af37] hover:bg-[#e1be4d] active:scale-[0.99] text-[#14100c] cursor-pointer'
                        : 'bg-[#26201a] text-[#8f8373] cursor-not-allowed'
                    }`}
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>
                      {canStartOnline
                        ? 'Start Online Match'
                        : 'Waiting for 2+ Players (or Add Bot)'}
                    </span>
                  </button>
                ) : (
                  <div className="w-full text-center py-2.5 px-4 rounded-lg bg-[#120f0c] border border-white/10 text-xs font-medium text-[#cbbda9]">
                    Waiting for host to start the match...
                  </div>
                )}

                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-transparent hover:bg-white/5 border border-white/10 text-xs font-medium text-[#b8ab99] hover:text-[#f5efe6] transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave Room</span>
                </button>
              </div>
            </div>
          )}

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
