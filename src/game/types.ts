export enum GamePhase {
  Title = 'TITLE',
  Playing = 'PLAYING',
  Paused = 'PAUSED',
  Victory = 'VICTORY',
}

export enum TurnPhase {
  WaitingForRoll = 'WAITING_FOR_ROLL',
  ChargingRoll = 'CHARGING_ROLL',
  DiceRolling = 'DICE_ROLLING',
  PawnMoving = 'PAWN_MOVING',
  TriggerClimb = 'TRIGGER_CLIMB',
  TriggerSlide = 'TRIGGER_SLIDE',
  TurnTransition = 'TURN_TRANSITION',
}

export enum CameraMode {
  Dynamic = 'DYNAMIC',
  Overview = 'OVERVIEW',
  Follow = 'FOLLOW',
  Free = 'FREE',
}

export enum PlayerType {
  Human = 'HUMAN',
  Bot = 'BOT',
}

export interface PlayerPalette {
  id: string;
  label: string;
  primaryHex: string;
  primaryColor: number;
  accentColor: number;
  emissiveColor: number;
}

export interface PlayerSetupConfig {
  id: number;
  name: string;
  type: PlayerType;
  paletteIndex: number;
}

export interface PlayerState {
  id: number;
  name: string;
  type: PlayerType;
  palette: PlayerPalette;
  connected: boolean;
  tile: number; // 0 = off-board staging, 1..100 = board squares
  score: number;
  laddersClimbed: number;
  snakesHit: number;
  sixesRolled: number;
  turnsTaken: number;
  bumpsCaused: number;
}

export interface BoardLink {
  id: string;
  type: 'ladder' | 'snake';
  from: number;
  to: number;
  themeIndex: number;
}

export interface TurnEventBanner {
  id: number;
  kind: 'info' | 'ladder' | 'snake' | 'bonus' | 'bump' | 'bounce' | 'victory';
  title: string;
  detail: string;
}

export interface GameSnapshot {
  gamePhase: GamePhase;
  turnPhase: TurnPhase;
  cameraMode: CameraMode;
  players: PlayerState[];
  activePlayerIndex: number;
  lastDiceValue: number | null;
  chargeProgress: number; // 0..1 while holding Roll
  speedMultiplier: 1 | 2;
  muted: boolean;
  connectedGamepadName: string | null;
  banner: TurnEventBanner | null;
  winnerId: number | null;
  turnNumber: number;
  isOnline: boolean;
  roomCode: string | null;
  localPlayerId: number | null;
  hostPlayerId: number | null;
  awaitingServerRoll: boolean;
}
