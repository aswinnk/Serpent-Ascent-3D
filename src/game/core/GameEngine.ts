import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AudioManager } from '../audio/AudioManager';
import {
  DEFAULT_PLAYER_SETUPS,
  PLAYER_PALETTES,
  tileToWorldPos,
} from '../config/BoardConfig';
import { DicePhysicsController } from '../controllers/DicePhysicsController';
import { DynamicCameraRig } from '../controllers/DynamicCameraRig';
import { PawnController } from '../controllers/PawnController';
import { buildBoardWorld, BuiltBoardWorld } from '../scene/BoardBuilder';
import { CollisionSystem } from '../systems/CollisionSystem';
import { InputManager } from '../systems/InputManager';
import { ParticleSystem } from '../systems/ParticleSystem';
import {
  OnlineRollEvent,
  OnlineRoomState,
} from '../network/MultiplayerTypes';
import {
  CameraMode,
  GamePhase,
  GameSnapshot,
  PlayerSetupConfig,
  PlayerState,
  PlayerType,
  TurnEventBanner,
  TurnPhase,
} from '../types';

export interface OnlineEngineHooks {
  onRequestRoll: (power: number) => void;
  onAnimComplete: (eventId: number) => void;
}

export interface GameEngineCallbacks {
  onSnapshot: (snapshot: GameSnapshot) => void;
  onToggleHud: () => void;
  onContextLostChange?: (lost: boolean) => void;
}

const _focusVec = new THREE.Vector3();
const _pawnPosTmp = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Core GameManager & TurnManager orchestrator owning the Three.js WebGLRenderer,
 * studio PBR lighting rig, 60fps simulation loop, collision triggers, and turn-based rules.
 */
export class GameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: GameEngineCallbacks;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly envRT: THREE.WebGLRenderTarget;

  private readonly boardWorld: BuiltBoardWorld;
  private readonly collisionSystem: CollisionSystem;
  private readonly inputManager: InputManager;
  private readonly audioManager: AudioManager;
  private readonly particles: ParticleSystem;
  private readonly diceController: DicePhysicsController;
  private readonly cameraRig: DynamicCameraRig;

  private pawns: PawnController[] = [];
  private players: PlayerState[] = [];
  private activePlayerIndex = 0;

  private gamePhase: GamePhase = GamePhase.Title;
  private turnPhase: TurnPhase = TurnPhase.WaitingForRoll;
  private speedMultiplier: 1 | 2 = 1;
  private lastDiceValue: number | null = null;
  private chargeProgress = 0;
  private chargeDirection = 1;
  private lastChargeTickStep = -1;
  private uiCharging = false;
  private connectedGamepadName: string | null = null;

  private banner: TurnEventBanner | null = null;
  private bannerTimer = 0;
  private bannerSeq = 0;
  private winnerId: number | null = null;
  private turnNumber = 1;

  // Step-by-step hop queue for active pawn
  private stepQueue: number[] = [];
  private stepIndex = 0;
  private earnedBonusTurn = false;
  private pendingTransitionTimer = 0;
  private botThinkTimer = 0;
  private victoryConfettiTimer = 0;

  // Online multiplayer sync state
  private isOnline = false;
  private roomCode: string | null = null;
  private localPlayerId: number | null = null;
  private hostPlayerId: number | null = null;
  private awaitingServerRoll = false;
  private onlineTurnLocked = false;
  private lastProcessedOnlineEventId = 0;
  private activeOnlineEventId: number | null = null;
  private pendingOnlineRoom: OnlineRoomState | null = null;
  private onlineHooks: OnlineEngineHooks | null = null;

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private lastTimestamp = 0;
  private elapsed = 0;
  private lastSnapshotEmit = 0;

  private readonly onResizeBound: () => void;
  private readonly onContextLostBound: (e: Event) => void;
  private readonly onContextRestoredBound: () => void;

  constructor(container: HTMLElement, callbacks: GameEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    // Scene & atmospheric horizon fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x161310);
    this.scene.fog = new THREE.FogExp2(0x161310, 0.0155);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.25, 160);

    // Mandatory studio environment reflection map on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // Balanced 3-point warm/cool studio lighting rig (1 shadow caster)
    const hemiLight = new THREE.HemisphereLight(0xcfe0ff, 0x3b281a, 0.72);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.05);
    keyLight.position.set(12, 22, 13);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 55;
    keyLight.shadow.camera.left = -14;
    keyLight.shadow.camera.right = 14;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa3c8ff, 0.78);
    rimLight.position.set(-14, 11, -15);
    this.scene.add(rimLight);

    // Build modular world & subsystems
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.boardWorld = buildBoardWorld(maxAniso);
    this.scene.add(this.boardWorld.root);

    this.collisionSystem = new CollisionSystem();
    this.inputManager = new InputManager();
    this.audioManager = new AudioManager();
    this.particles = new ParticleSystem(this.scene);

    this.diceController = new DicePhysicsController(maxAniso);
    this.diceController.setCollisionCallback((impact) => {
      this.audioManager.playDiceBounce(impact.intensity, impact.isWall);
      this.cameraRig.addShake(impact.intensity * (impact.isWall ? 0.24 : 0.16));
      this.particles.burst(
        impact.point,
        impact.isWall ? 7 : 5,
        [0xe8d9b8, 0xd4af37, 0x9c8768],
        {
          speedMin: 0.8,
          speedMax: 2.2,
          upwardBias: 1.4,
          scale: 0.6,
          life: 0.42,
        },
      );
    });
    this.scene.add(this.diceController.group);

    this.cameraRig = new DynamicCameraRig(this.camera, canvas, this.isSoftwareGl);

    // Stage initial preview pawns for the Title Screen showcase
    this.rebuildPlayers(DEFAULT_PLAYER_SETUPS.slice(0, 2));

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind resize & WebGL context lifecycle
    this.onResizeBound = this.handleResize.bind(this);
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.callbacks.onContextLostChange?.(true);
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.callbacks.onContextLostChange?.(false);
    };

    window.addEventListener('resize', this.onResizeBound);
    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);

    this.emitSnapshot(true);
    this.lastTimestamp = performance.now();
    this.scheduleNextTick();
  }

  // =========================================================
  // PUBLIC API FOR REACT HUD & CONTROLS
  // =========================================================

  public startNewMatch(configs: PlayerSetupConfig[]): void {
    this.audioManager.playUiClick();
    this.clearOnlineState();
    this.rebuildPlayers(configs);
    this.gamePhase = GamePhase.Playing;
    this.turnPhase = TurnPhase.WaitingForRoll;
    this.activePlayerIndex = 0;
    this.lastDiceValue = null;
    this.chargeProgress = 0;
    this.uiCharging = false;
    this.earnedBonusTurn = false;
    this.winnerId = null;
    this.turnNumber = 1;
    this.stepQueue = [];
    this.botThinkTimer = this.players[0]?.type === PlayerType.Bot ? 0.7 : 0;
    this.boardWorld.setPreviewTile(null);
    this.syncActivePawnHighlights();
    this.showBanner('info', `${this.players[0].name}'s Turn`, 'Hold Space, A, or Roll to throw');
    this.emitSnapshot(true);
  }

  /**
   * Starts or resyncs a live online room match across multiple devices using the server's authoritative state.
   */
  public startOnlineMatch(
    room: OnlineRoomState,
    localPlayerId: number,
    hooks: OnlineEngineHooks,
  ): void {
    this.audioManager.playUiClick();
    this.isOnline = true;
    this.roomCode = room.code;
    this.localPlayerId = localPlayerId;
    this.hostPlayerId = room.hostPlayerId;
    this.onlineHooks = hooks;
    this.awaitingServerRoll = false;
    this.onlineTurnLocked = room.turnLocked;
    this.lastProcessedOnlineEventId = room.eventSeq;
    this.activeOnlineEventId = null;
    this.pendingOnlineRoom = null;

    const configs: PlayerSetupConfig[] = room.players.map((p) => ({
      id: p.id,
      name: p.name,
      type: p.isBot ? PlayerType.Bot : PlayerType.Human,
      paletteIndex: p.paletteIndex,
    }));
    this.rebuildPlayers(configs);

    // Apply authoritative tiles & stats (supports both fresh start and mid-game reconnect!)
    this.applyAuthoritativeRoomData(room, true);

    this.gamePhase = room.status === 'VICTORY' ? GamePhase.Victory : GamePhase.Playing;
    this.turnPhase = TurnPhase.WaitingForRoll;
    this.chargeProgress = 0;
    this.uiCharging = false;
    this.earnedBonusTurn = false;
    this.stepQueue = [];
    this.botThinkTimer = 0;
    this.boardWorld.setPreviewTile(null);
    this.syncActivePawnHighlights();

    const active = this.players[this.activePlayerIndex];
    if (this.gamePhase === GamePhase.Playing && active) {
      const isMe = active.id === this.localPlayerId;
      this.showBanner(
        'info',
        `Room ${room.code} Synced`,
        isMe ? 'Your turn — hold Space, A, or Roll' : `Waiting for ${active.name} to roll`,
      );
    }
    this.emitSnapshot(true);
  }

  /**
   * Plays an authoritative server-broadcast dice roll & move sequence deterministically on this client.
   */
  public applyOnlineRollEvent(event: OnlineRollEvent, latestRoom: OnlineRoomState): void {
    if (!this.isOnline || this.roomCode !== latestRoom.code) return;
    if (event.eventId <= this.lastProcessedOnlineEventId) return; // Idempotent guard

    this.lastProcessedOnlineEventId = event.eventId;
    this.activeOnlineEventId = event.eventId;
    this.pendingOnlineRoom = latestRoom;
    this.awaitingServerRoll = false;
    this.onlineTurnLocked = true;
    this.uiCharging = false;
    this.chargeProgress = 0;

    // Ensure active index matches the rolling player for the animation
    const rollerIdx = this.players.findIndex((p) => p.id === event.playerId);
    if (rollerIdx !== -1) {
      this.activePlayerIndex = rollerIdx;
      this.syncActivePawnHighlights();
    }

    this.turnPhase = TurnPhase.DiceRolling;
    const active = this.players[this.activePlayerIndex];
    if (active) {
      active.turnsTaken += 1;
    }

    this.diceController.throwDice(
      event.power,
      this.speedMultiplier,
      (rolledValue) => {
        this.onDiceSettled(rolledValue);
      },
      event.rolledValue,
      event.throwSeed,
    );
    this.emitSnapshot(true);
  }

  /**
   * Reconciles live presence, host transfer, or unlocked turn state pushed by the server.
   */
  public reconcileOnlineRoom(room: OnlineRoomState): void {
    if (!this.isOnline || this.roomCode !== room.code) return;
    this.hostPlayerId = room.hostPlayerId;
    this.onlineTurnLocked = room.turnLocked;

    // Always sync player connection indicators immediately
    room.players.forEach((rp) => {
      const local = this.players.find((p) => p.id === rp.id);
      if (local) {
        local.connected = rp.connected;
        local.name = rp.name;
      }
    });

    // If no animation is currently playing, reconcile full authoritative board state
    const isAnimatingNow =
      this.turnPhase !== TurnPhase.WaitingForRoll &&
      this.turnPhase !== TurnPhase.ChargingRoll;

    if (!isAnimatingNow && this.activeOnlineEventId === null) {
      if (room.eventSeq > this.lastProcessedOnlineEventId) {
        this.lastProcessedOnlineEventId = room.eventSeq;
        this.applyAuthoritativeRoomData(room, true);
      } else {
        this.activePlayerIndex = room.activePlayerIndex;
        this.turnNumber = room.turnNumber;
        this.lastDiceValue = room.lastDiceValue;
        this.winnerId = room.winnerId;
      }
      if (room.status === 'VICTORY' && this.gamePhase !== GamePhase.Victory) {
        this.gamePhase = GamePhase.Victory;
      }
      this.syncActivePawnHighlights();
    } else if (this.pendingOnlineRoom) {
      this.pendingOnlineRoom = room;
    }

    this.emitSnapshot(true);
  }

  public clearAwaitingServerRoll(): void {
    if (!this.awaitingServerRoll) return;
    this.awaitingServerRoll = false;
    this.emitSnapshot(true);
  }

  public returnToTitle(): void {
    this.audioManager.playUiClick();
    this.clearOnlineState();
    this.gamePhase = GamePhase.Title;
    this.turnPhase = TurnPhase.WaitingForRoll;
    this.uiCharging = false;
    this.chargeProgress = 0;
    this.banner = null;
    this.boardWorld.setPreviewTile(null);
    this.emitSnapshot(true);
  }

  private clearOnlineState(): void {
    this.isOnline = false;
    this.roomCode = null;
    this.localPlayerId = null;
    this.hostPlayerId = null;
    this.awaitingServerRoll = false;
    this.onlineTurnLocked = false;
    this.lastProcessedOnlineEventId = 0;
    this.activeOnlineEventId = null;
    this.pendingOnlineRoom = null;
    this.onlineHooks = null;
  }

  private applyAuthoritativeRoomData(room: OnlineRoomState, snapPawns: boolean): void {
    this.activePlayerIndex = room.activePlayerIndex;
    this.turnNumber = room.turnNumber;
    this.lastDiceValue = room.lastDiceValue;
    this.winnerId = room.winnerId;

    room.players.forEach((rp, idx) => {
      const local = this.players[idx];
      if (!local) return;
      local.name = rp.name;
      local.connected = rp.connected;
      local.tile = rp.tile;
      local.score = rp.score;
      local.laddersClimbed = rp.laddersClimbed;
      local.snakesHit = rp.snakesHit;
      local.sixesRolled = rp.sixesRolled;
      local.turnsTaken = rp.turnsTaken;
      local.bumpsCaused = rp.bumpsCaused;
    });

    if (snapPawns) {
      const tileGroups = new Map<number, number[]>();
      this.players.forEach((p, idx) => {
        if (p.tile > 0) {
          const arr = tileGroups.get(p.tile) ?? [];
          arr.push(idx);
          tileGroups.set(p.tile, arr);
        }
      });
      this.players.forEach((p, idx) => {
        const pawn = this.pawns[idx];
        if (!pawn) return;
        if (p.tile <= 0) {
          pawn.snapToTile(0, 0, 1);
        } else {
          const group = tileGroups.get(p.tile) ?? [idx];
          pawn.snapToTile(p.tile, group.indexOf(idx), group.length);
        }
      });
    }
  }

  public togglePause(): void {
    if (this.gamePhase === GamePhase.Playing) {
      this.audioManager.playUiClick();
      this.gamePhase = GamePhase.Paused;
      this.uiCharging = false;
      this.emitSnapshot(true);
    } else if (this.gamePhase === GamePhase.Paused) {
      this.audioManager.playUiClick();
      this.gamePhase = GamePhase.Playing;
      this.emitSnapshot(true);
    }
  }

  public setCameraMode(mode: CameraMode): void {
    this.audioManager.playUiClick();
    this.cameraRig.setMode(mode);
    this.emitSnapshot(true);
  }

  public toggleSpeed(): void {
    this.audioManager.playUiClick();
    this.speedMultiplier = this.speedMultiplier === 1 ? 2 : 1;
    this.emitSnapshot(true);
  }

  public toggleMute(): void {
    this.audioManager.toggleMute();
    if (!this.audioManager.isMuted()) {
      this.audioManager.playUiClick();
    }
    this.emitSnapshot(true);
  }

  public beginUiRollCharge(): void {
    if (!this.canHumanRoll()) return;
    this.uiCharging = true;
    this.startRollCharge();
  }

  public releaseUiRollCharge(): void {
    if (!this.uiCharging) return;
    this.uiCharging = false;
    if (this.turnPhase === TurnPhase.ChargingRoll) {
      this.executeDiceThrow(Math.max(0.28, this.chargeProgress));
    }
  }

  public cancelUiRollCharge(): void {
    this.uiCharging = false;
  }

  // =========================================================
  // INTERNAL SETUP & TURN-BASED STATE MACHINE
  // =========================================================

  private rebuildPlayers(configs: PlayerSetupConfig[]): void {
    this.pawns.forEach((p) => {
      this.scene.remove(p.group);
      p.dispose();
    });
    this.pawns = [];
    this.players = configs.map((cfg, idx) => {
      const palette = PLAYER_PALETTES[cfg.paletteIndex % PLAYER_PALETTES.length];
      const pawn = new PawnController(idx, palette, this.boardWorld.contactShadowTex, idx);
      this.scene.add(pawn.group);
      this.pawns.push(pawn);

      return {
        id: idx,
        name: cfg.name.trim() || `Player ${idx + 1}`,
        type: cfg.type,
        palette,
        connected: true,
        tile: 0,
        score: 0,
        laddersClimbed: 0,
        snakesHit: 0,
        sixesRolled: 0,
        turnsTaken: 0,
        bumpsCaused: 0,
      };
    });
    this.syncActivePawnHighlights();
  }

  private canHumanRoll(): boolean {
    if (this.gamePhase !== GamePhase.Playing) return false;
    const active = this.players[this.activePlayerIndex];
    if (!active || active.type !== PlayerType.Human) return false;
    if (this.isOnline) {
      if (active.id !== this.localPlayerId) return false;
      if (this.awaitingServerRoll || this.onlineTurnLocked) return false;
    }
    return (
      this.turnPhase === TurnPhase.WaitingForRoll ||
      this.turnPhase === TurnPhase.ChargingRoll
    );
  }

  private startRollCharge(): void {
    if (this.turnPhase !== TurnPhase.WaitingForRoll) return;
    this.turnPhase = TurnPhase.ChargingRoll;
    this.chargeProgress = 0.08;
    this.chargeDirection = 1;
    this.lastChargeTickStep = -1;
    this.diceController.startCharging();
    this.emitSnapshot(true);
  }

  private executeDiceThrow(power: number): void {
    if (this.isOnline) {
      // Send roll request to authoritative server; server broadcasts seeded roll event to all systems
      this.awaitingServerRoll = true;
      this.turnPhase = TurnPhase.WaitingForRoll;
      this.chargeProgress = 0;
      this.uiCharging = false;
      this.onlineHooks?.onRequestRoll(power);
      this.emitSnapshot(true);
      return;
    }

    this.turnPhase = TurnPhase.DiceRolling;
    this.chargeProgress = 0;
    const active = this.players[this.activePlayerIndex];
    active.turnsTaken += 1;

    this.diceController.throwDice(power, this.speedMultiplier, (rolledValue) => {
      this.onDiceSettled(rolledValue);
    });
    this.emitSnapshot(true);
  }

  private onDiceSettled(rolledValue: number): void {
    if (this.disposed || this.gamePhase === GamePhase.Title) return;

    this.lastDiceValue = rolledValue;
    const player = this.players[this.activePlayerIndex];
    this.earnedBonusTurn = rolledValue === 6;

    if (rolledValue === 6) {
      player.sixesRolled += 1;
      player.score += 15;
      this.audioManager.playBonusSix();
    }

    // Build exact step-by-step path including exact-100 bounce-back if overshooting
    const startTile = player.tile;
    const rawTarget = startTile + rolledValue;
    const path: number[] = [];

    if (rawTarget <= 100) {
      for (let t = startTile + 1; t <= rawTarget; t++) {
        path.push(t);
      }
    } else {
      for (let t = startTile + 1; t <= 100; t++) {
        path.push(t);
      }
      const overshoot = rawTarget - 100;
      for (let b = 1; b <= overshoot; b++) {
        path.push(100 - b);
      }
      this.showBanner(
        'bounce',
        `Overshot 100`,
        `${player.name} rolled ${rolledValue} and bounces back to ${100 - overshoot}`,
      );
    }

    const finalStepTile = path[path.length - 1];
    this.boardWorld.setPreviewTile(finalStepTile, player.palette.primaryColor);

    this.stepQueue = path;
    this.stepIndex = 0;
    this.turnPhase = TurnPhase.PawnMoving;
    this.emitSnapshot(true);
    this.advanceNextHop();
  }

  private advanceNextHop(): void {
    if (this.disposed) return;
    const player = this.players[this.activePlayerIndex];
    const pawn = this.pawns[this.activePlayerIndex];

    if (this.stepIndex >= this.stepQueue.length) {
      this.onPawnMovementComplete();
      return;
    }

    const nextTile = this.stepQueue[this.stepIndex];
    const currentStepIdx = this.stepIndex;
    this.stepIndex += 1;

    // Preview slot index on landing tile
    const occupants = this.players.filter(
      (p, idx) => idx !== this.activePlayerIndex && p.tile === nextTile,
    );
    const totalAfter = occupants.length + 1;
    const slotIdx = occupants.length;

    pawn.hopToTile(
      nextTile,
      this.speedMultiplier,
      () => {
        player.tile = nextTile;
        player.score += 2;
        this.audioManager.playPawnStep(currentStepIdx);
        this.boardWorld.flashTile(nextTile, player.palette.primaryColor);
        this.relayoutTileSlots(nextTile);
        this.emitSnapshot(true);
        this.advanceNextHop();
      },
      slotIdx,
      totalAfter,
    );
  }

  private onPawnMovementComplete(): void {
    const player = this.players[this.activePlayerIndex];
    const pawn = this.pawns[this.activePlayerIndex];
    this.boardWorld.setPreviewTile(null);

    // 1. Check pawn-to-pawn bump collision on landed tile
    const pawnQueries = this.pawns.map((p, idx) => ({
      id: idx,
      tile: this.players[idx].tile,
      position: p.getWorldPosition(new THREE.Vector3()),
    }));
    const bumpedIds = this.collisionSystem.detectPawnBumps(this.activePlayerIndex, pawnQueries);
    if (bumpedIds.length > 0) {
      player.bumpsCaused += bumpedIds.length;
      player.score += 10 * bumpedIds.length;
      this.audioManager.playPawnBump();
      this.cameraRig.addShake(0.2);
      const activePos = pawn.getWorldPosition(_pawnPosTmp);
      bumpedIds.forEach((id) => this.pawns[id]?.triggerBumpRecoil(activePos));
      this.particles.burst(activePos, 10, [player.palette.primaryColor, 0xf2d179], {
        speedMin: 1.4,
        speedMax: 3.0,
        upwardBias: 1.8,
        scale: 0.72,
      });
      this.showBanner(
        'bump',
        `${player.name} Bumped Square ${player.tile}`,
        `Shared tile clash (+${10 * bumpedIds.length} pts)`,
      );
    }

    // 2. Check Victory at exact Square 100
    if (player.tile === 100) {
      player.score += 200;
      this.winnerId = player.id;
      this.gamePhase = GamePhase.Victory;
      this.turnPhase = TurnPhase.TurnTransition;
      this.audioManager.playVictoryFanfare();
      this.cameraRig.addShake(0.32);
      const winPos = tileToWorldPos(100, new THREE.Vector3());
      this.particles.burst(
        winPos,
        55,
        [0xf5d061, 0xc93838, 0x2f6fc4, 0x258a5c, 0xfff5d6],
        {
          speedMin: 2.2,
          speedMax: 6.2,
          upwardBias: 5.5,
          gravity: 7.2,
          scale: 1.1,
          life: 1.4,
        },
      );
      this.showBanner('victory', `${player.name} Reaches 100`, `Final Score: ${player.score}`);
      if (this.isOnline && this.activeOnlineEventId !== null) {
        const doneId = this.activeOnlineEventId;
        this.activeOnlineEventId = null;
        if (this.pendingOnlineRoom) {
          this.applyAuthoritativeRoomData(this.pendingOnlineRoom, false);
          this.pendingOnlineRoom = null;
        }
        this.onlineHooks?.onAnimComplete(doneId);
      }
      this.emitSnapshot(true);
      return;
    }

    // 3. Check 3D Trigger Volume Collisions (Ladder base or Snake head)
    const triggeredLink = this.collisionSystem.checkTriggerVolume(
      player.tile,
      pawn.getWorldPosition(_pawnPosTmp),
    );
    if (triggeredLink) {
      const built = this.boardWorld.linkPaths.get(triggeredLink.id);
      if (built) {
        if (triggeredLink.type === 'ladder') {
          this.turnPhase = TurnPhase.TriggerClimb;
          player.laddersClimbed += 1;
          player.score += 50;
          this.audioManager.playLadderClimb();
          this.showBanner(
            'ladder',
            `Ladder Ascent`,
            `${player.name} climbs ${triggeredLink.from} → ${triggeredLink.to} (+50 pts)`,
          );
          this.particles.burst(
            pawn.getWorldPosition(_pawnPosTmp),
            24,
            [0xf6d365, 0x72e0a8, 0xfff3c4],
            {
              speedMin: 1.6,
              speedMax: 4.0,
              upwardBias: 3.8,
              scale: 0.9,
              life: 0.95,
            },
          );
        } else {
          this.turnPhase = TurnPhase.TriggerSlide;
          player.snakesHit += 1;
          player.score = Math.max(0, player.score - 25);
          this.audioManager.playSnakeSlide();
          this.boardWorld.flareSnake(triggeredLink.id);
          this.cameraRig.addShake(0.38);
          this.showBanner(
            'snake',
            `Serpent Strike`,
            `${player.name} slides ${triggeredLink.from} → ${triggeredLink.to} (-25 pts)`,
          );
          this.particles.burst(
            pawn.getWorldPosition(_pawnPosTmp),
            22,
            [0xd9483b, 0x2d7d5e, 0xd4af37],
            {
              speedMin: 1.5,
              speedMax: 3.6,
              upwardBias: 2.2,
              scale: 0.85,
              life: 0.85,
            },
          );
        }

        const oldTile = player.tile;
        this.emitSnapshot(true);
        pawn.traversePath(
          triggeredLink.to,
          built.curve,
          triggeredLink.type,
          this.speedMultiplier,
          () => {
            player.tile = triggeredLink.to;
            this.relayoutTileSlots(oldTile);
            this.relayoutTileSlots(triggeredLink.to);
            this.boardWorld.flashTile(
              triggeredLink.to,
              triggeredLink.type === 'ladder' ? 0x72e0a8 : 0xd9483b,
            );
            this.particles.burst(
              tileToWorldPos(triggeredLink.to, _pawnPosTmp),
              16,
              triggeredLink.type === 'ladder'
                ? [0xf6d365, 0x72e0a8]
                : [0xd9483b, 0xe8d9b8],
              { speedMin: 1.2, speedMax: 3.2, upwardBias: 2.2 },
            );
            this.finishTurnResolution();
          },
        );
        return;
      }
    }

    this.finishTurnResolution();
  }

  private finishTurnResolution(): void {
    this.turnPhase = TurnPhase.TurnTransition;
    this.pendingTransitionTimer = 0.55 / this.speedMultiplier;

    if (this.earnedBonusTurn) {
      const player = this.players[this.activePlayerIndex];
      this.showBanner('bonus', `Rolled a 6 — Bonus Turn`, `${player.name} rolls again (+15 pts)`);
    }
    this.emitSnapshot(true);
  }

  private advanceToNextTurn(): void {
    if (this.isOnline) {
      const doneEventId = this.activeOnlineEventId;
      this.activeOnlineEventId = null;
      if (this.pendingOnlineRoom) {
        this.applyAuthoritativeRoomData(this.pendingOnlineRoom, false);
        this.pendingOnlineRoom = null;
      } else if (!this.earnedBonusTurn) {
        this.activePlayerIndex = (this.activePlayerIndex + 1) % this.players.length;
        if (this.activePlayerIndex === 0) this.turnNumber += 1;
      }
      this.earnedBonusTurn = false;
      this.turnPhase = TurnPhase.WaitingForRoll;
      this.syncActivePawnHighlights();
      if (doneEventId !== null) {
        this.onlineHooks?.onAnimComplete(doneEventId);
      }
      this.emitSnapshot(true);
      return;
    }

    if (!this.earnedBonusTurn) {
      this.activePlayerIndex = (this.activePlayerIndex + 1) % this.players.length;
      if (this.activePlayerIndex === 0) {
        this.turnNumber += 1;
      }
    }
    this.earnedBonusTurn = false;
    this.turnPhase = TurnPhase.WaitingForRoll;
    this.syncActivePawnHighlights();

    const nextPlayer = this.players[this.activePlayerIndex];
    if (nextPlayer.type === PlayerType.Bot) {
      this.botThinkTimer = 0.65 / this.speedMultiplier;
    } else {
      this.botThinkTimer = 0;
    }
    this.emitSnapshot(true);
  }

  private relayoutTileSlots(tile: number): void {
    if (tile <= 0) return;
    const indices: number[] = [];
    for (let i = 0; i < this.players.length; i++) {
      if (this.players[i].tile === tile) {
        indices.push(i);
      }
    }
    indices.forEach((pIdx, slotIdx) => {
      this.pawns[pIdx]?.setSlotLayout(slotIdx, indices.length);
    });
  }

  private syncActivePawnHighlights(): void {
    this.pawns.forEach((p, idx) => {
      p.setActiveTurn(idx === this.activePlayerIndex && this.gamePhase === GamePhase.Playing);
    });
  }

  private showBanner(
    kind: TurnEventBanner['kind'],
    title: string,
    detail: string,
  ): void {
    this.bannerSeq += 1;
    this.banner = { id: this.bannerSeq, kind, title, detail };
    this.bannerTimer = kind === 'victory' ? 999 : 3.2;
  }

  // =========================================================
  // 60FPS SIMULATION & SOFTWARE-WEBGL PACED RENDER LOOP
  // =========================================================

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = window.requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    // 1. Poll unified Keyboard + Gamepad input
    const input = this.inputManager.poll();
    if (input.connectedGamepadName !== this.connectedGamepadName) {
      this.connectedGamepadName = input.connectedGamepadName;
      this.emitSnapshot(true);
    }

    if (input.muteJustPressed) this.toggleMute();
    if (input.toggleHudJustPressed) this.callbacks.onToggleHud();

    if (input.pauseJustPressed) {
      if (this.gamePhase === GamePhase.Playing || this.gamePhase === GamePhase.Paused) {
        this.togglePause();
      }
    }

    if (this.gamePhase === GamePhase.Playing) {
      if (input.cameraCycleJustPressed) {
        this.audioManager.playUiClick();
        this.cameraRig.cycleMode();
        this.emitSnapshot(true);
      }
      if (input.cameraPresetJustPressed !== null) {
        const presets = [
          CameraMode.Dynamic,
          CameraMode.Overview,
          CameraMode.Follow,
          CameraMode.Free,
        ];
        const targetMode = presets[input.cameraPresetJustPressed - 1];
        if (targetMode) this.setCameraMode(targetMode);
      }

      // Handle chargeable roll via Keyboard (Space/Enter) or Gamepad (A)
      if (this.canHumanRoll()) {
        if (input.rollJustPressed && this.turnPhase === TurnPhase.WaitingForRoll) {
          this.startRollCharge();
        }
        if (this.turnPhase === TurnPhase.ChargingRoll) {
          if (input.rollHeld || this.uiCharging) {
            this.chargeProgress += dt * 1.45 * this.chargeDirection;
            if (this.chargeProgress >= 1) {
              this.chargeProgress = 1;
              this.chargeDirection = -1;
            } else if (this.chargeProgress <= 0.1) {
              this.chargeProgress = 0.1;
              this.chargeDirection = 1;
            }
            this.diceController.setChargeLevel(this.chargeProgress);
            const tickStep = Math.floor(this.chargeProgress * 6);
            if (tickStep !== this.lastChargeTickStep) {
              this.lastChargeTickStep = tickStep;
              this.audioManager.playChargeTick(this.chargeProgress);
            }
            this.emitSnapshot(false);
          } else if (input.rollJustReleased || !this.uiCharging) {
            this.executeDiceThrow(Math.max(0.28, this.chargeProgress));
          }
        }
      }

      // AI Bot auto-roll after natural pacing delay (local mode only; server drives bots in online rooms)
      const activePlayer = this.players[this.activePlayerIndex];
      if (
        !this.isOnline &&
        activePlayer &&
        activePlayer.type === PlayerType.Bot &&
        this.turnPhase === TurnPhase.WaitingForRoll
      ) {
        this.botThinkTimer -= dt;
        if (this.botThinkTimer <= 0) {
          const botPower = 0.45 + Math.random() * 0.45;
          this.executeDiceThrow(botPower);
        }
      }

      // Turn transition delay
      if (this.turnPhase === TurnPhase.TurnTransition) {
        this.pendingTransitionTimer -= dt;
        if (this.pendingTransitionTimer <= 0) {
          this.advanceToNextTurn();
        }
      }
    } else if (this.isOnline && this.gamePhase === GamePhase.Paused) {
      // Keep synced online animations progressing even while the local pause menu is open
      if (this.turnPhase === TurnPhase.TurnTransition) {
        this.pendingTransitionTimer -= dt;
        if (this.pendingTransitionTimer <= 0) {
          this.advanceToNextTurn();
        }
      }
    }

    // Banner decay
    if (this.banner && this.bannerTimer < 500) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.banner = null;
        this.emitSnapshot(true);
      }
    }

    // Periodic victory celebration sparkles
    if (this.gamePhase === GamePhase.Victory) {
      this.victoryConfettiTimer -= dt;
      if (this.victoryConfettiTimer <= 0) {
        this.victoryConfettiTimer = 1.1;
        tileToWorldPos(100, _pawnPosTmp);
        this.particles.burst(_pawnPosTmp, 18, [0xf6d365, 0xc93838, 0x2f6fc4, 0x258a5c], {
          speedMin: 1.5,
          speedMax: 4.2,
          upwardBias: 4.5,
          gravity: 6.5,
          life: 1.15,
        });
      }
    }

    // 2. Step 3D physics, pawns, board ambient animations, and particles
    if (this.gamePhase !== GamePhase.Paused || this.isOnline) {
      this.diceController.update(dt, this.elapsed, this.collisionSystem, this.speedMultiplier);
      for (let i = 0; i < this.pawns.length; i++) {
        this.pawns[i].update(dt, this.elapsed);
      }
      this.particles.update(dt);
    }

    const activePlayer = this.players[this.activePlayerIndex];
    this.boardWorld.updateAmbient(
      this.elapsed,
      this.gamePhase === GamePhase.Playing && activePlayer ? activePlayer.tile : 0,
      activePlayer ? activePlayer.palette.primaryColor : 0xf4c85b,
    );

    // 3. Determine dynamic camera focus target & update camera rig
    let focusKind: 'overview' | 'dice' | 'pawn' | 'victory' = 'overview';
    _focusVec.set(0, 0.2, 0);

    if (this.gamePhase === GamePhase.Victory) {
      focusKind = 'victory';
      tileToWorldPos(100, _focusVec);
    } else if (
      this.turnPhase === TurnPhase.DiceRolling ||
      this.turnPhase === TurnPhase.ChargingRoll
    ) {
      focusKind = 'dice';
      this.diceController.getPosition(_focusVec);
    } else if (
      this.turnPhase === TurnPhase.PawnMoving ||
      this.turnPhase === TurnPhase.TriggerClimb ||
      this.turnPhase === TurnPhase.TriggerSlide ||
      this.cameraRig.getMode() === CameraMode.Follow
    ) {
      focusKind = 'pawn';
      const activePawn = this.pawns[this.activePlayerIndex];
      if (activePawn) {
        activePawn.getWorldPosition(_focusVec);
      }
    }

    this.cameraRig.update(
      dt,
      this.elapsed,
      this.gamePhase,
      focusKind,
      _focusVec,
      input.orbitX,
      input.orbitY,
      input.zoomAxis,
    );

    // 4. Render frame
    if (!this.contextLost) {
      this.renderer.render(this.scene, this.camera);
    }

    this.scheduleNextTick();
  }

  private emitSnapshot(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastSnapshotEmit < 55) return;
    this.lastSnapshotEmit = now;

    this.callbacks.onSnapshot({
      gamePhase: this.gamePhase,
      turnPhase: this.turnPhase,
      cameraMode: this.cameraRig.getMode(),
      players: this.players.map((p) => ({ ...p })),
      activePlayerIndex: this.activePlayerIndex,
      lastDiceValue: this.lastDiceValue,
      chargeProgress: this.chargeProgress,
      speedMultiplier: this.speedMultiplier,
      muted: this.audioManager.isMuted(),
      connectedGamepadName: this.connectedGamepadName,
      banner: this.banner ? { ...this.banner } : null,
      winnerId: this.winnerId,
      turnNumber: this.turnNumber,
      isOnline: this.isOnline,
      roomCode: this.roomCode,
      localPlayerId: this.localPlayerId,
      hostPlayerId: this.hostPlayerId,
      awaitingServerRoll: this.awaitingServerRoll,
    });
  }

  private handleResize(): void {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
  }

  public dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResizeBound);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.inputManager.dispose();
    this.audioManager.dispose();
    this.cameraRig.dispose();
    this.diceController.dispose();
    this.particles.dispose();
    this.pawns.forEach((p) => p.dispose());
    this.boardWorld.dispose();
    this.envRT.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
