export interface OnlineRoomPlayer {
  id: number;
  name: string;
  isBot: boolean;
  paletteIndex: number;
  connected: boolean;
  tile: number;
  score: number;
  laddersClimbed: number;
  snakesHit: number;
  sixesRolled: number;
  turnsTaken: number;
  bumpsCaused: number;
}

export interface OnlineRoomState {
  code: string;
  hostPlayerId: number;
  status: 'LOBBY' | 'PLAYING' | 'VICTORY';
  turnLocked: boolean;
  activePlayerIndex: number;
  turnNumber: number;
  lastDiceValue: number | null;
  winnerId: number | null;
  eventSeq: number;
  players: OnlineRoomPlayer[];
}

export interface OnlineRollEvent {
  eventId: number;
  playerId: number;
  rolledValue: number;
  power: number;
  throwSeed: number;
  nextActivePlayerIndex: number;
  nextTurnNumber: number;
  earnedBonusTurn: boolean;
  winnerId: number | null;
}

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
