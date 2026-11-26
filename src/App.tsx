import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { PauseModal, VictoryModal } from './components/GameModals';
import { SetupMode, TitleOverlay } from './components/TitleOverlay';
import { UnityScriptsModal } from './components/UnityScriptsModal';
import { DEFAULT_PLAYER_SETUPS } from './game/config/BoardConfig';
import { GameEngine, OnlineEngineHooks } from './game/core/GameEngine';
import { MultiplayerClient } from './game/network/MultiplayerClient';
import {
  ConnectionStatus,
  OnlineRoomState,
} from './game/network/MultiplayerTypes';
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
  isOnline: false,
  roomCode: null,
  localPlayerId: null,
  hostPlayerId: null,
  awaitingServerRoll: false,
};

function readInitialInviteCode(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('code') ?? '';
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  } catch {
    return '';
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const localPlayerIdRef = useRef<number | null>(null);
  const isOnlineActiveRef = useRef<boolean>(false);

  const initialCode = useRef<string>(readInitialInviteCode()).current;

  const [snapshot, setSnapshot] = useState<GameSnapshot>(INITIAL_SNAPSHOT);
  const [setupMode, setSetupMode] = useState<SetupMode>(
    initialCode.length > 0 ? 'online' : 'local',
  );
  const [playerCount, setPlayerCount] = useState<number>(2);
  const [playerConfigs, setPlayerConfigs] = useState<PlayerSetupConfig[]>(() =>
    DEFAULT_PLAYER_SETUPS.map((c) => ({ ...c })),
  );
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [scriptsModalOpen, setScriptsModalOpen] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Online multiplayer UI state
  const [onlineName, setOnlineName] = useState<string>('Player 1');
  const [joinCode, setJoinCode] = useState<string>(initialCode);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomState | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<number | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<ConnectionStatus>('disconnected');
  const [roomError, setRoomError] = useState<string | null>(null);

  const getOnlineHooks = useCallback(
    (): OnlineEngineHooks => ({
      onRequestRoll: (power) => {
        mpClientRef.current?.sendRoll(power);
      },
      onAnimComplete: (eventId) => {
        mpClientRef.current?.sendAnimDone(eventId);
      },
    }),
    [],
  );

  // Mount WebGLRenderer & 3D GameEngine exactly once in an isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GameEngine(mount, {
      onSnapshot: (next) => {
        isOnlineActiveRef.current = next.isOnline;
        setSnapshot(next);
      },
      onToggleHud: () => setDockCollapsed((prev) => !prev),
      onContextLostChange: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Mount WebSocket MultiplayerClient once
  useEffect(() => {
    const client = new MultiplayerClient({
      onStatusChange: (status) => setConnectionStatus(status),
      onRoomJoined: (room, playerId) => {
        localPlayerIdRef.current = playerId;
        setLocalPlayerId(playerId);
        setOnlineRoom(room);
        setRoomError(null);
        setSetupMode('online');

        // Support instant mid-match sync on reconnect or late join
        if (room.status !== 'LOBBY') {
          setDockCollapsed(false);
          setScriptsModalOpen(false);
          engineRef.current?.startOnlineMatch(room, playerId, getOnlineHooks());
        }
      },
      onRoomState: (room) => {
        setOnlineRoom(room);
        if (isOnlineActiveRef.current) {
          engineRef.current?.reconcileOnlineRoom(room);
        }
      },
      onMatchStarted: (room) => {
        setOnlineRoom(room);
        setRoomError(null);
        setDockCollapsed(false);
        setScriptsModalOpen(false);
        const myId = localPlayerIdRef.current;
        if (myId !== null) {
          engineRef.current?.startOnlineMatch(room, myId, getOnlineHooks());
        }
      },
      onRollEvent: (event, room) => {
        setOnlineRoom(room);
        engineRef.current?.applyOnlineRollEvent(event, room);
      },
      onRoomLeft: () => {
        localPlayerIdRef.current = null;
        setLocalPlayerId(null);
        setOnlineRoom(null);
        if (isOnlineActiveRef.current) {
          engineRef.current?.returnToTitle();
        }
      },
      onError: (message) => {
        setRoomError(message);
        engineRef.current?.clearAwaitingServerRoll();
      },
    });
    mpClientRef.current = client;

    return () => {
      client.dispose();
      mpClientRef.current = null;
    };
  }, [getOnlineHooks]);

  const handleStartLocalMatch = useCallback(() => {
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

  const handleCreateRoom = useCallback(() => {
    setRoomError(null);
    mpClientRef.current?.createRoom(onlineName.trim() || 'Player 1');
  }, [onlineName]);

  const handleJoinRoom = useCallback(() => {
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) {
      setRoomError('Enter a valid 6-character Game Code.');
      return;
    }
    setRoomError(null);
    mpClientRef.current?.joinRoom(code, onlineName.trim() || 'Guest');
  }, [joinCode, onlineName]);

  const handleLeaveOnlineRoom = useCallback(() => {
    setRoomError(null);
    mpClientRef.current?.leaveRoom();
    engineRef.current?.returnToTitle();
  }, []);

  const handleRestartOrRematch = useCallback(() => {
    if (snapshot.isOnline) {
      mpClientRef.current?.restartMatch();
    } else {
      handleStartLocalMatch();
    }
  }, [snapshot.isOnline, handleStartLocalMatch]);

  const handleExitToMenu = useCallback(() => {
    if (snapshot.isOnline) {
      handleLeaveOnlineRoom();
    } else {
      engineRef.current?.returnToTitle();
    }
  }, [snapshot.isOnline, handleLeaveOnlineRoom]);

  // Keyboard shortcuts for Local Title Screen start (Enter/Space) and Scripts modal Escape close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (scriptsModalOpen) {
        if (e.code === 'Escape') {
          e.preventDefault();
          setScriptsModalOpen(false);
        }
        return;
      }

      if (snapshot.gamePhase === GamePhase.Title && setupMode === 'local') {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
          if (e.code === 'Enter') {
            e.preventDefault();
            handleStartLocalMatch();
          }
          return;
        }
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStartLocalMatch();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot.gamePhase, setupMode, scriptsModalOpen, handleStartLocalMatch]);

  const isOnlineHost =
    snapshot.isOnline &&
    snapshot.localPlayerId !== null &&
    snapshot.hostPlayerId === snapshot.localPlayerId;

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
          setupMode={setupMode}
          setSetupMode={setSetupMode}
          playerCount={playerCount}
          setPlayerCount={setPlayerCount}
          playerConfigs={playerConfigs}
          onUpdatePlayer={handleUpdatePlayer}
          onStartMatch={handleStartLocalMatch}
          onOpenScripts={() => setScriptsModalOpen(true)}
          connectedGamepadName={snapshot.connectedGamepadName}
          onlineName={onlineName}
          setOnlineName={setOnlineName}
          joinCode={joinCode}
          setJoinCode={setJoinCode}
          onlineRoom={onlineRoom}
          localPlayerId={localPlayerId}
          connectionStatus={connectionStatus}
          roomError={roomError}
          onClearRoomError={() => setRoomError(null)}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onAddBot={() => mpClientRef.current?.addBot()}
          onRemoveBot={() => mpClientRef.current?.removeBot()}
          onStartOnlineMatch={() => mpClientRef.current?.startMatch()}
          onLeaveRoom={handleLeaveOnlineRoom}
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
          isOnline={snapshot.isOnline}
          isHost={isOnlineHost}
          roomCode={snapshot.roomCode}
          onResume={() => engineRef.current?.togglePause()}
          onRestart={handleRestartOrRematch}
          onMainMenu={handleExitToMenu}
          onOpenScripts={() => setScriptsModalOpen(true)}
        />
      )}

      {/* Victory Leaderboard Modal */}
      {snapshot.gamePhase === GamePhase.Victory && (
        <VictoryModal
          snapshot={snapshot}
          isOnline={snapshot.isOnline}
          isHost={isOnlineHost}
          onPlayAgain={handleRestartOrRematch}
          onMainMenu={handleExitToMenu}
        />
      )}

      {/* Unity C# Modular Architecture Scripts Viewer */}
      {scriptsModalOpen && (
        <UnityScriptsModal onClose={() => setScriptsModalOpen(false)} />
      )}
    </main>
  );
}
