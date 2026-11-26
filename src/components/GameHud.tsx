import React, { useState } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FastForward,
  Gamepad2,
  Pause,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CameraMode, GameSnapshot, PlayerType, TurnPhase } from '../game/types';

interface GameHudProps {
  snapshot: GameSnapshot;
  dockCollapsed: boolean;
  onToggleDock: () => void;
  onBeginCharge: () => void;
  onReleaseCharge: () => void;
  onCancelCharge: () => void;
  onSetCameraMode: (mode: CameraMode) => void;
  onToggleSpeed: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

const CAMERA_OPTIONS: Array<{ mode: CameraMode; label: string }> = [
  { mode: CameraMode.Dynamic, label: 'Auto' },
  { mode: CameraMode.Overview, label: 'Board' },
  { mode: CameraMode.Follow, label: 'Follow' },
  { mode: CameraMode.Free, label: 'Free' },
];

const DieFaceIcon: React.FC<{ value: number | null }> = ({ value }) => {
  const v = value ?? 0;
  const pips: Record<number, Array<[number, number]>> = {
    1: [[12, 12]],
    2: [
      [7, 7],
      [17, 17],
    ],
    3: [
      [7, 7],
      [12, 12],
      [17, 17],
    ],
    4: [
      [7, 7],
      [17, 7],
      [7, 17],
      [17, 17],
    ],
    5: [
      [7, 7],
      [17, 7],
      [12, 12],
      [7, 17],
      [17, 17],
    ],
    6: [
      [7, 6.5],
      [17, 6.5],
      [7, 12],
      [17, 12],
      [7, 17.5],
      [17, 17.5],
    ],
  };

  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="4"
        fill="#f5ecdc"
        stroke="#c9a54a"
        strokeWidth="1.5"
      />
      {v === 0 ? (
        <text
          x="12"
          y="16"
          textAnchor="middle"
          fontSize="11"
          fontWeight="700"
          fill="#635542"
        >
          ?
        </text>
      ) : (
        (pips[v] ?? []).map(([cx, cy], i) => (
          <circle
            key={i}
            cx={cx}
            cy={cy}
            r={v === 1 ? 2.6 : 1.85}
            fill={v === 1 ? '#b82c24' : '#1f1914'}
          />
        ))
      )}
    </svg>
  );
};

export const GameHud: React.FC<GameHudProps> = ({
  snapshot,
  dockCollapsed,
  onToggleDock,
  onBeginCharge,
  onReleaseCharge,
  onCancelCharge,
  onSetCameraMode,
  onToggleSpeed,
  onToggleMute,
  onTogglePause,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);

  const activePlayer = snapshot.players[snapshot.activePlayerIndex];
  const isMyTurn = snapshot.isOnline
    ? activePlayer?.id === snapshot.localPlayerId
    : activePlayer?.type === PlayerType.Human;

  const canRoll =
    isMyTurn &&
    !snapshot.awaitingServerRoll &&
    (snapshot.turnPhase === TurnPhase.WaitingForRoll ||
      snapshot.turnPhase === TurnPhase.ChargingRoll);
  const isCharging = snapshot.turnPhase === TurnPhase.ChargingRoll;

  const statusText = (() => {
    if (!activePlayer) return '';
    if (snapshot.awaitingServerRoll) return 'Syncing Roll...';
    if (snapshot.turnPhase === TurnPhase.ChargingRoll) return 'Release to Throw';
    if (snapshot.turnPhase === TurnPhase.DiceRolling) return 'Dice Rolling';
    if (snapshot.turnPhase === TurnPhase.PawnMoving) return 'Moving Pawn';
    if (snapshot.turnPhase === TurnPhase.TriggerClimb) return 'Climbing Ladder';
    if (snapshot.turnPhase === TurnPhase.TriggerSlide) return 'Serpent Descent';
    if (activePlayer.type === PlayerType.Bot) return `${activePlayer.name} Thinking`;
    if (snapshot.isOnline && !isMyTurn) return `Waiting for ${activePlayer.name}`;
    return 'Hold or Click to Roll';
  })();

  const handleCopyRoomCode = () => {
    if (!snapshot.roomCode || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(snapshot.roomCode)
      .then(() => {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1600);
      })
      .catch(() => {
        // ignore clipboard error
      });
  };

  const bannerBorderColor = (() => {
    switch (snapshot.banner?.kind) {
      case 'ladder':
        return 'border-[#49b87c]/55';
      case 'snake':
        return 'border-[#d65047]/55';
      case 'bonus':
        return 'border-[#d4af37]/65';
      case 'bump':
        return 'border-[#5a96e0]/55';
      default:
        return 'border-[#d4af37]/30';
    }
  })();

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* TOP PERIMETER SCOREBOARD STRIP (Compact, unboxed typography, zero backdrop-filter) */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 w-[min(920px,95vw)] flex flex-col items-center gap-2.5">
        <div className="w-full bg-[#161310]/92 border border-[#d4af37]/25 rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-xl pointer-events-auto">
          <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 overflow-x-auto">
            {snapshot.players.map((player, idx) => {
              const isActive = idx === snapshot.activePlayerIndex;
              const isMe = snapshot.isOnline && player.id === snapshot.localPlayerId;
              const isOffline =
                snapshot.isOnline &&
                player.type === PlayerType.Human &&
                !player.connected;
              return (
                <div
                  key={player.id}
                  className={`flex-1 min-w-[126px] flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-lg border transition-colors ${
                    isActive
                      ? 'bg-[#262019] border-[#d4af37]/70'
                      : 'bg-[#120f0c]/85 border-white/8'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-sm shrink-0 border border-white/30"
                      style={{ backgroundColor: player.palette.primaryHex }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-[#f5efe6] truncate">
                          {player.name}
                        </span>
                        {isMe && (
                          <span className="text-[10px] font-medium text-[#f3d47a] shrink-0">
                            You
                          </span>
                        )}
                        {isOffline && (
                          <span className="text-[10px] font-medium text-[#d67a73] shrink-0">
                            Offline
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#a79a88] tabular-nums whitespace-nowrap">
                        {player.score} pts
                        {player.laddersClimbed > 0 ? ` · ↑${player.laddersClimbed}` : ''}
                        {player.snakesHit > 0 ? ` · ↓${player.snakesHit}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-semibold text-[#f3d47a] tabular-nums">
                      {player.tile}
                    </div>
                    <div className="text-[10px] text-[#8d8170] tabular-nums">/100</div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:flex flex-col items-end pl-3 border-l border-white/10 shrink-0 text-right">
            <span className="text-[11px] font-medium text-[#b8ab99] whitespace-nowrap">
              Turn <span className="font-mono text-[#f5efe6] tabular-nums">{snapshot.turnNumber}</span>
            </span>
            {snapshot.isOnline && snapshot.roomCode ? (
              <button
                type="button"
                onClick={handleCopyRoomCode}
                title="Copy Game Code"
                className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[#f3d47a] hover:text-[#ffe494] transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Room {snapshot.roomCode}</span>
                {copiedCode ? (
                  <Check className="w-3 h-3 text-[#9de3be]" />
                ) : (
                  <Copy className="w-3 h-3 opacity-80" />
                )}
              </button>
            ) : (
              <span className="text-[11px] text-[#8d8170] whitespace-nowrap">
                {snapshot.connectedGamepadName ? (
                  <span className="inline-flex items-center gap-1 text-[#8ed8b2]">
                    <Gamepad2 className="w-3 h-3" />
                    Gamepad
                  </span>
                ) : (
                  'Local Play'
                )}
              </span>
            )}
          </div>
        </div>

        {/* Auto-dismissing Turn Event Banner */}
        {snapshot.banner && (
          <div
            className={`px-4 py-1.5 rounded-lg bg-[#161310]/92 border ${bannerBorderColor} text-xs flex items-center gap-2.5 shadow-lg`}
          >
            <span className="font-semibold text-[#f5efe6] whitespace-nowrap">
              {snapshot.banner.title}
            </span>
            <span aria-hidden="true" className="text-[#8d8170]">
              ·
            </span>
            <span className="text-[#cbbda9] truncate max-w-[420px]">
              {snapshot.banner.detail}
            </span>
          </div>
        )}
      </div>

      {/* UNIFIED COLLAPSIBLE BOTTOM CONTROL DOCK (Zero side-panel occlusion) */}
      <div
        className="fixed bottom-4 left-1/2 w-[min(860px,95vw)] flex flex-col items-center transition-transform duration-200 ease-out"
        style={{
          transform: dockCollapsed
            ? 'translate(-50%, calc(100% - 28px))'
            : 'translate(-50%, 0)',
        }}
      >
        {/* Collapse / Expand Tab (Cinema / Zen Mode) */}
        <button
          type="button"
          onClick={onToggleDock}
          className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-1 rounded-t-lg bg-[#161310]/95 border border-b-0 border-[#d4af37]/25 text-[11px] font-medium text-[#c9bba8] hover:text-[#f5efe6] transition-colors cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Show Controls (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Hide Controls (H)</span>
            </>
          )}
        </button>

        {/* Main Horizontal Dock Bar */}
        <div className="pointer-events-auto w-full bg-[#161310]/95 border border-[#d4af37]/25 rounded-xl px-3.5 py-2.5 shadow-2xl flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
          {/* Primary Chargeable Dice Action + Last Roll Readout */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={!canRoll}
              onPointerDown={(e) => {
                e.preventDefault();
                onBeginCharge();
              }}
              onPointerUp={() => onReleaseCharge()}
              onPointerLeave={() => {
                if (isCharging) onReleaseCharge();
                else onCancelCharge();
              }}
              className={`relative overflow-hidden min-w-[168px] px-4 py-2.5 rounded-lg font-semibold text-sm transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-2 ${
                canRoll
                  ? 'bg-[#d4af37] hover:bg-[#e0be4c] text-[#14100c] cursor-pointer'
                  : 'bg-[#26201a] text-[#8f8373] cursor-not-allowed'
              }`}
            >
              {/* Live Throw Power Charge Meter */}
              {isCharging && (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 bg-[#fff2be]/45 transition-none"
                  style={{ width: `${Math.round(snapshot.chargeProgress * 100)}%` }}
                />
              )}
              <span className="relative z-10">{statusText}</span>
            </button>

            <div
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#100d0a] border border-white/10"
              title="Last rolled value"
            >
              <DieFaceIcon value={snapshot.lastDiceValue} />
              <span className="font-mono text-sm font-semibold text-[#f5efe6] tabular-nums w-3 text-center">
                {snapshot.lastDiceValue ?? '–'}
              </span>
            </div>
          </div>

          {/* Dynamic Camera Mode Segmented Control */}
          <div className="flex items-center gap-1.5 bg-[#100d0a] p-1 rounded-lg border border-white/10">
            <Camera className="w-3.5 h-3.5 text-[#a89b89] ml-1.5 mr-0.5 hidden md:block shrink-0" />
            {CAMERA_OPTIONS.map((opt) => {
              const selected = snapshot.cameraMode === opt.mode;
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => onSetCameraMode(opt.mode)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selected
                      ? 'bg-[#2e261d] text-[#f3d47a]'
                      : 'text-[#a89b89] hover:text-[#f5efe6]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Utility Cluster: Speed, Audio, Pause */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleSpeed}
              title="Toggle animation speed"
              className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-mono font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                snapshot.speedMultiplier === 2
                  ? 'bg-[#2a2319] border-[#d4af37]/60 text-[#f3d47a]'
                  : 'bg-[#100d0a] border-white/10 text-[#b8ab99] hover:text-[#f5efe6]'
              }`}
            >
              <FastForward className="w-3.5 h-3.5" />
              <span className="tabular-nums">{snapshot.speedMultiplier}x</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={snapshot.muted ? 'Unmute audio' : 'Mute audio'}
              title="Mute / Unmute (M)"
              className="p-2 rounded-lg bg-[#100d0a] border border-white/10 text-[#c9bba8] hover:text-[#f5efe6] transition-colors cursor-pointer"
            >
              {snapshot.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onTogglePause}
              aria-label="Pause match"
              title="Pause (Esc)"
              className="p-2 rounded-lg bg-[#100d0a] border border-white/10 text-[#c9bba8] hover:text-[#f5efe6] transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
