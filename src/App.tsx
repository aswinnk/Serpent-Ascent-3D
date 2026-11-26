import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { PauseModal, VictoryModal } from './components/GameModals';
import { TitleOverlay } from './components/TitleOverlay';
import { UnityScriptsModal } from './components/UnityScriptsModal';
import { DEFAULT_PLAYER_SETUPS } from './game/config/BoardConfig';
import { GameEngine } from './game/core/GameEngine';
import {
  CameraMode,
  GamePhase,
  GameSnapshot,
  PlayerSetupConfig,
  TurnPhase,
} from './game/types';

const INITIAL_SNAPSHOT: GameSnapshot = {
  gamePhase: GamePhase.Title,
  turnPhase: TurnPhase.WaitingForRoll,
  cameraMode: CameraMode.Dynamic,
  players: [],
  activePlayerIndex: 0,
  lastDiceValue: null,
  chargeProgress: 0,
  speedMultiplier: 1,
  muted: false,
  connectedGamepadName: null,
  banner: null,
  winnerId: null,
  turnNumber: 1,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [snapshot, setSnapshot] = useState<GameSnapshot>(INITIAL_SNAPSHOT);
  const [playerCount, setPlayerCount] = useState<number>(2);
  const [playerConfigs, setPlayerConfigs] = useState<PlayerSetupConfig[]>(() =>
    DEFAULT_PLAYER_SETUPS.map((c) => ({ ...c })),
  );
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [scriptsModalOpen, setScriptsModalOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Mount WebGLRenderer & 3D GameEngine exactly once in an isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GameEngine(mount, {
      onSnapshot: (next) => setSnapshot(next),
      onToggleHud: () => setDockCollapsed((prev) => !prev),
      onContextLostChange: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStartMatch = useCallback(() => {
    const activeConfigs = playerConfigs.slice(0, playerCount);
    setDockCollapsed(false);
    setScriptsModalOpen(false);
    engineRef.current?.startNewMatch(activeConfigs);
  }, [playerConfigs, playerCount]);

  const handleUpdatePlayer = useCallback(
    (index: number, patch: Partial<PlayerSetupConfig>) => {
      setPlayerConfigs((prev) =>
        prev.map((cfg, i) => (i === index ? { ...cfg, ...patch } : cfg)),
      );
    },
    [],
  );

  // Keyboard shortcuts for Title Screen start (Enter/Space) and Scripts modal Escape close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (scriptsModalOpen) {
        if (e.code === 'Escape') {
          e.preventDefault();
          setScriptsModalOpen(false);
        }
        return;
      }

      if (snapshot.gamePhase === GamePhase.Title) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
          if (e.code === 'Enter') {
            e.preventDefault();
            handleStartMatch();
          }
          return;
        }
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStartMatch();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot.gamePhase, scriptsModalOpen, handleStartMatch]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#12100e]">
      {/* Isolated WebGL 3D Scene Container */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 w-full h-full z-0"
        aria-label="3D Snakes and Ladders game board"
      />

      {/* Graceful WebGL Context Loss Banner */}
      {contextLost && (
        <div className="fixed inset-0 z-50 bg-[#12100e]/95 flex flex-col items-center justify-center p-6 text-center">
          <h2 className="font-display text-2xl font-bold text-[#f5efe6] mb-2">
            3D Viewport Paused
          </h2>
          <p className="text-sm text-[#b8ab99] max-w-md">
            Graphics context was temporarily interrupted. Restoring the 3D tabletop scene automatically…
          </p>
        </div>
      )}

      {/* Title Screen Shell */}
      {snapshot.gamePhase === GamePhase.Title && (
        <TitleOverlay
          playerCount={playerCount}
          setPlayerCount={setPlayerCount}
          playerConfigs={playerConfigs}
          onUpdatePlayer={handleUpdatePlayer}
          onStartMatch={handleStartMatch}
          onOpenScripts={() => setScriptsModalOpen(true)}
          connectedGamepadName={snapshot.connectedGamepadName}
        />
      )}

      {/* Playing / Paused Low-Occlusion HUD */}
      {(snapshot.gamePhase === GamePhase.Playing ||
        snapshot.gamePhase === GamePhase.Paused) && (
        <GameHud
          snapshot={snapshot}
          dockCollapsed={dockCollapsed}
          onToggleDock={() => setDockCollapsed((prev) => !prev)}
          onBeginCharge={() => engineRef.current?.beginUiRollCharge()}
          onReleaseCharge={() => engineRef.current?.releaseUiRollCharge()}
          onCancelCharge={() => engineRef.current?.cancelUiRollCharge()}
          onSetCameraMode={(mode) => engineRef.current?.setCameraMode(mode)}
          onToggleSpeed={() => engineRef.current?.toggleSpeed()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => engineRef.current?.togglePause()}
        />
      )}

      {/* Pause Modal */}
      {snapshot.gamePhase === GamePhase.Paused && !scriptsModalOpen && (
        <PauseModal
          onResume={() => engineRef.current?.togglePause()}
          onRestart={handleStartMatch}
          onMainMenu={() => engineRef.current?.returnToTitle()}
          onOpenScripts={() => setScriptsModalOpen(true)}
        />
      )}

      {/* Victory Leaderboard Modal */}
      {snapshot.gamePhase === GamePhase.Victory && (
        <VictoryModal
          snapshot={snapshot}
          onPlayAgain={handleStartMatch}
          onMainMenu={() => engineRef.current?.returnToTitle()}
        />
      )}

      {/* Unity C# Modular Architecture Scripts Viewer */}
      {scriptsModalOpen && (
        <UnityScriptsModal onClose={() => setScriptsModalOpen(false)} />
      )}
    </main>
  );
}
