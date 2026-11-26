import React from 'react';
import { Code2, Home, LogOut, Play, RotateCcw, Trophy } from 'lucide-react';
import { GameSnapshot } from '../game/types';

interface PauseModalProps {
  isOnline: boolean;
  isHost: boolean;
  roomCode: string | null;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onOpenScripts: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  isOnline,
  isHost,
  roomCode,
  onResume,
  onRestart,
  onMainMenu,
  onOpenScripts,
}) => {
  return (
    <div className="fixed inset-0 z-30 bg-[#0d0b09]/78 flex items-center justify-center p-4">
      <div className="w-full max-w-[380px] bg-[#181410] border border-[#d4af37]/30 rounded-xl p-6 shadow-2xl">
        <h2 className="font-display text-2xl font-bold text-[#f5efe6] mb-1">
          {isOnline ? 'Online Match Menu' : 'Match Paused'}
        </h2>
        <p className="text-xs text-[#a89b89] mb-6">
          {isOnline
            ? `Room ${roomCode ?? ''} stays synced live while this menu is open.`
            : 'Press Esc or Start to resume · WASD / Stick orbits camera'}
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#d4af37] hover:bg-[#e1be4d] text-[#14100c] font-semibold text-sm transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume Match</span>
          </button>

          {(!isOnline || isHost) && (
            <button
              type="button"
              onClick={onRestart}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#241e18] hover:bg-[#2f271f] border border-white/10 text-[#efe6d6] font-medium text-sm transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restart Match</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenScripts}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#241e18] hover:bg-[#2f271f] border border-white/10 text-[#d4af37] font-medium text-sm transition-colors cursor-pointer"
          >
            <Code2 className="w-4 h-4" />
            <span>View Unity C# Scripts</span>
          </button>

          <button
            type="button"
            onClick={onMainMenu}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-transparent hover:bg-white/5 border border-white/10 text-[#b8ab99] font-medium text-sm transition-colors cursor-pointer"
          >
            {isOnline ? <LogOut className="w-4 h-4" /> : <Home className="w-4 h-4" />}
            <span>{isOnline ? 'Leave Room' : 'Title Screen'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface VictoryModalProps {
  snapshot: GameSnapshot;
  isOnline: boolean;
  isHost: boolean;
  onPlayAgain: () => void;
  onMainMenu: () => void;
}

export const VictoryModal: React.FC<VictoryModalProps> = ({
  snapshot,
  isOnline,
  isHost,
  onPlayAgain,
  onMainMenu,
}) => {
  const ranked = [...snapshot.players].sort((a, b) => {
    if (b.tile !== a.tile) return b.tile - a.tile;
    return b.score - a.score;
  });
  const winner = ranked[0];

  return (
    <div className="fixed inset-0 z-30 bg-[#0d0b09]/74 flex items-center justify-center p-4">
      <div className="w-full max-w-[480px] bg-[#181410] border border-[#d4af37]/40 rounded-xl p-6 shadow-2xl">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-lg bg-[#2a2216] border border-[#d4af37]/50 flex items-center justify-center text-[#f3d47a] shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold text-[#f7f1e6]">
              {winner?.name ?? 'Winner'} Wins
            </h2>
            <p className="text-xs text-[#b5a795]">
              Reached Square 100 in {snapshot.turnNumber} rounds · Score{' '}
              <span className="font-mono text-[#f3d47a] tabular-nums">{winner?.score ?? 0}</span>
            </p>
          </div>
        </div>

        {/* Standings Table */}
        <div className="border-t border-b border-white/10 py-3 mb-5">
          <div className="grid grid-cols-[28px_1fr_68px_64px_64px] gap-2 text-[11px] font-medium text-[#8d8170] pb-2">
            <span>#</span>
            <span>Player</span>
            <span className="text-right">Square</span>
            <span className="text-right">L / S</span>
            <span className="text-right">Score</span>
          </div>
          <div className="space-y-1.5">
            {ranked.map((p, idx) => (
              <div
                key={p.id}
                className={`grid grid-cols-[28px_1fr_68px_64px_64px] gap-2 items-center text-xs py-1.5 px-2 rounded-md ${
                  idx === 0 ? 'bg-[#262016] text-[#f7f1e6]' : 'text-[#cbbda9]'
                }`}
              >
                <span className="font-mono text-[#a89b89] tabular-nums">{idx + 1}</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: p.palette.primaryHex }}
                  />
                  <span className="font-medium truncate">{p.name}</span>
                </div>
                <span className="font-mono text-right tabular-nums">{p.tile}/100</span>
                <span className="font-mono text-right tabular-nums text-[#a89b89]">
                  {p.laddersClimbed}/{p.snakesHit}
                </span>
                <span className="font-mono text-right font-semibold text-[#f3d47a] tabular-nums">
                  {p.score}
                </span>
              </div>
            ))}
          </div>
        </div>

        {isOnline && !isHost && (
          <p className="text-xs text-center text-[#b8ab99] mb-3">
            Waiting for host to start a rematch...
          </p>
        )}

        <div className="flex items-center gap-3">
          {(!isOnline || isHost) && (
            <button
              type="button"
              onClick={onPlayAgain}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#d4af37] hover:bg-[#e1be4d] text-[#14100c] font-semibold text-sm transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Play Again</span>
            </button>
          )}
          <button
            type="button"
            onClick={onMainMenu}
            className="flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#241e18] hover:bg-[#2f271f] border border-white/10 text-[#efe6d6] font-medium text-sm transition-colors cursor-pointer"
          >
            {isOnline ? <LogOut className="w-4 h-4" /> : <Home className="w-4 h-4" />}
            <span>{isOnline ? 'Leave Room' : 'Title Screen'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
