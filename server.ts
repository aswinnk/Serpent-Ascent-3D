import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Unambiguous room code alphabet (no 0/O/1/I)
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /^[A-Z2-9]{6}$/;
const MAX_ROOMS = 200;
const MAX_PLAYERS = 4;
const ROOM_IDLE_TTL_MS = 2 * 60 * 60 * 1000;

interface ServerBoardLink {
  id: string;
  type: 'ladder' | 'snake';
  from: number;
  to: number;
}

const BOARD_LINKS: ServerBoardLink[] = [
  { id: 'L1', type: 'ladder', from: 4, to: 25 },
  { id: 'L2', type: 'ladder', from: 13, to: 46 },
  { id: 'L3', type: 'ladder', from: 33, to: 49 },
  { id: 'L4', type: 'ladder', from: 42, to: 63 },
  { id: 'L5', type: 'ladder', from: 50, to: 69 },
  { id: 'L6', type: 'ladder', from: 62, to: 81 },
  { id: 'L7', type: 'ladder', from: 74, to: 92 },
  { id: 'L8', type: 'ladder', from: 21, to: 39 },
  { id: 'S1', type: 'snake', from: 27, to: 5 },
  { id: 'S2', type: 'snake', from: 40, to: 3 },
  { id: 'S3', type: 'snake', from: 43, to: 18 },
  { id: 'S4', type: 'snake', from: 54, to: 31 },
  { id: 'S5', type: 'snake', from: 66, to: 45 },
  { id: 'S6', type: 'snake', from: 76, to: 58 },
  { id: 'S7', type: 'snake', from: 89, to: 53 },
  { id: 'S8', type: 'snake', from: 98, to: 79 },
];

const LINK_BY_START = new Map<number, ServerBoardLink>(
  BOARD_LINKS.map((l) => [l.from, l]),
);

interface RoomPlayer {
  id: number;
  name: string;
  isBot: boolean;
  paletteIndex: number;
  connected: boolean;
  token: string;
  socket: WebSocket | null;
  tile: number;
  score: number;
  laddersClimbed: number;
  snakesHit: number;
  sixesRolled: number;
  turnsTaken: number;
  bumpsCaused: number;
}

interface RollEventPayload {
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

interface GameRoom {
  code: string;
  hostPlayerId: number;
  nextPlayerId: number;
  status: 'LOBBY' | 'PLAYING' | 'VICTORY';
  turnLocked: boolean;
  players: RoomPlayer[];
  activePlayerIndex: number;
  turnNumber: number;
  lastDiceValue: number | null;
  winnerId: number | null;
  eventSeq: number;
  pendingAnimEventId: number | null;
  ackedPlayerIds: Set<number>;
  unlockTimer: ReturnType<typeof setTimeout> | null;
  botTimer: ReturnType<typeof setTimeout> | null;
  lastActivityAt: number;
}

interface ClientMeta {
  roomCode: string | null;
  playerId: number | null;
  msgWindowStart: number;
  msgCount: number;
}

const rooms = new Map<string, GameRoom>();
const clientMeta = new WeakMap<WebSocket, ClientMeta>();

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, 14);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return ROOM_CODE_REGEX.test(normalized) ? normalized : null;
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  throw new Error('Unable to allocate unique room code');
}

function serializeRoom(room: GameRoom) {
  return {
    code: room.code,
    hostPlayerId: room.hostPlayerId,
    status: room.status,
    turnLocked: room.turnLocked,
    activePlayerIndex: room.activePlayerIndex,
    turnNumber: room.turnNumber,
    lastDiceValue: room.lastDiceValue,
    winnerId: room.winnerId,
    eventSeq: room.eventSeq,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      paletteIndex: p.paletteIndex,
      connected: p.isBot ? true : p.connected,
      tile: p.tile,
      score: p.score,
      laddersClimbed: p.laddersClimbed,
      snakesHit: p.snakesHit,
      sixesRolled: p.sixesRolled,
      turnsTaken: p.turnsTaken,
      bumpsCaused: p.bumpsCaused,
    })),
  };
}

function sendJson(ws: WebSocket | null, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore closed socket race
  }
}

function broadcastRoom(room: GameRoom, payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const player of room.players) {
    if (player.socket && player.socket.readyState === WebSocket.OPEN) {
      try {
        player.socket.send(serialized);
      } catch {
        // Ignore transient write failure
      }
    }
  }
}

function broadcastRoomState(room: GameRoom): void {
  broadcastRoom(room, {
    type: 'room:state',
    room: serializeRoom(room),
  });
}

function clearRoomTimers(room: GameRoom): void {
  if (room.unlockTimer) {
    clearTimeout(room.unlockTimer);
    room.unlockTimer = null;
  }
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
}

function pickNextPaletteIndex(room: GameRoom): number {
  const used = new Set(room.players.map((p) => p.paletteIndex));
  for (let i = 0; i < MAX_PLAYERS; i++) {
    if (!used.has(i)) return i;
  }
  return room.players.length % MAX_PLAYERS;
}

function tokensMatch(expectedHex: string, candidateHex: string): boolean {
  if (!expectedHex || expectedHex.length !== candidateHex.length) return false;
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(candidateHex, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function resetPlayersForNewMatch(room: GameRoom): void {
  room.players.forEach((p, idx) => {
    p.paletteIndex = idx;
    p.tile = 0;
    p.score = 0;
    p.laddersClimbed = 0;
    p.snakesHit = 0;
    p.sixesRolled = 0;
    p.turnsTaken = 0;
    p.bumpsCaused = 0;
  });
  const hostStillExists = room.players.some((p) => p.id === room.hostPlayerId && !p.isBot);
  if (!hostStillExists) {
    const firstHuman = room.players.find((p) => !p.isBot);
    room.hostPlayerId = firstHuman ? firstHuman.id : (room.players[0]?.id ?? 0);
  }
}

function scheduleBotRollIfNeeded(room: GameRoom): void {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.status !== 'PLAYING' || room.turnLocked) return;
  const active = room.players[room.activePlayerIndex];
  if (!active || !active.isBot) return;

  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (room.status !== 'PLAYING' || room.turnLocked) return;
    const current = room.players[room.activePlayerIndex];
    if (!current || !current.isBot) return;
    const botPower = 0.42 + (crypto.randomInt(0, 48) / 100);
    resolveAuthoritativeRoll(room, current.id, botPower);
  }, 850);
}

function unlockTurnAfterAnim(room: GameRoom, expectedEventId: number): void {
  if (room.pendingAnimEventId !== expectedEventId) return;
  if (room.unlockTimer) {
    clearTimeout(room.unlockTimer);
    room.unlockTimer = null;
  }
  room.pendingAnimEventId = null;
  room.ackedPlayerIds.clear();
  room.turnLocked = false;
  broadcastRoomState(room);
  scheduleBotRollIfNeeded(room);
}

/**
 * Authoritatively rolls the die on the server, calculates movement, exact-100 bounce-back,
 * pawn-to-pawn bumps, snake/ladder link triggers, scores, and broadcasts a deterministic
 * roll event so every connected device animates the exact same 3D sequence in sync.
 */
function resolveAuthoritativeRoll(room: GameRoom, playerId: number, rawPower: number): void {
  if (room.status !== 'PLAYING' || room.turnLocked) return;
  const activePlayer = room.players[room.activePlayerIndex];
  if (!activePlayer || activePlayer.id !== playerId) return;

  room.lastActivityAt = Date.now();
  room.turnLocked = true;

  const power = Math.max(0.18, Math.min(1.0, Number.isFinite(rawPower) ? rawPower : 0.6));
  const rolledValue = crypto.randomInt(1, 7);
  const throwSeed = crypto.randomInt(1, 2147483647);

  activePlayer.turnsTaken += 1;
  room.lastDiceValue = rolledValue;

  const earnedBonusTurn = rolledValue === 6;
  if (earnedBonusTurn) {
    activePlayer.sixesRolled += 1;
    activePlayer.score += 15;
  }

  // Exact-100 step path with bounce-back
  const startTile = activePlayer.tile;
  const rawTarget = startTile + rolledValue;
  let stepCount = rolledValue;
  let landedTile = rawTarget;
  if (rawTarget > 100) {
    const overshoot = rawTarget - 100;
    landedTile = 100 - overshoot;
    stepCount = (100 - startTile) + overshoot;
  }

  activePlayer.tile = landedTile;
  activePlayer.score += stepCount * 2;

  // Pawn-to-pawn bump scoring on landed tile
  const bumpedOthers = room.players.filter(
    (p) => p.id !== activePlayer.id && p.tile === landedTile && landedTile > 0,
  );
  if (bumpedOthers.length > 0) {
    activePlayer.bumpsCaused += bumpedOthers.length;
    activePlayer.score += bumpedOthers.length * 10;
  }

  let hasLinkTraversal = false;

  // Check exact victory or snake/ladder trigger
  if (landedTile === 100) {
    activePlayer.score += 200;
    room.winnerId = activePlayer.id;
    room.status = 'VICTORY';
  } else {
    const link = LINK_BY_START.get(landedTile);
    if (link) {
      hasLinkTraversal = true;
      if (link.type === 'ladder') {
        activePlayer.laddersClimbed += 1;
        activePlayer.score += 50;
      } else {
        activePlayer.snakesHit += 1;
        activePlayer.score = Math.max(0, activePlayer.score - 25);
      }
      activePlayer.tile = link.to;
    }
  }

  // Compute next active player index
  let nextActiveIdx = room.activePlayerIndex;
  let nextTurnNumber = room.turnNumber;
  if (room.status === 'PLAYING' && !earnedBonusTurn) {
    nextActiveIdx = (room.activePlayerIndex + 1) % room.players.length;
    if (nextActiveIdx === 0) {
      nextTurnNumber += 1;
    }
  }

  room.activePlayerIndex = nextActiveIdx;
  room.turnNumber = nextTurnNumber;
  room.eventSeq += 1;

  const eventId = room.eventSeq;
  room.pendingAnimEventId = eventId;
  room.ackedPlayerIds.clear();

  const rollEvent: RollEventPayload = {
    eventId,
    playerId: activePlayer.id,
    rolledValue,
    power,
    throwSeed,
    nextActivePlayerIndex: nextActiveIdx,
    nextTurnNumber,
    earnedBonusTurn: room.status === 'PLAYING' ? earnedBonusTurn : false,
    winnerId: room.winnerId,
  };

  broadcastRoom(room, {
    type: 'room:roll_event',
    event: rollEvent,
    room: serializeRoom(room),
  });

  // Safety auto-unlock timer in case a client tab is backgrounded during animation
  const estimatedMs = Math.round(1650 + stepCount * 310 + (hasLinkTraversal ? 1450 : 0) + 950);
  room.unlockTimer = setTimeout(() => {
    unlockTurnAfterAnim(room, eventId);
  }, estimatedMs);
}

function handleDisconnect(ws: WebSocket, intentionalLeave = false): void {
  const meta = clientMeta.get(ws);
  if (!meta || !meta.roomCode || meta.playerId === null) return;

  const room = rooms.get(meta.roomCode);
  meta.roomCode = null;
  meta.playerId = null;
  if (!room) return;

  const playerIdx = room.players.findIndex((p) => p.socket === ws);
  if (playerIdx === -1) return;

  const player = room.players[playerIdx];
  player.socket = null;
  player.connected = false;

  if (room.status === 'LOBBY') {
    room.players.splice(playerIdx, 1);
    room.players.forEach((p, idx) => {
      p.paletteIndex = idx;
    });
  }

  // Transfer host if host disconnected and another connected human exists
  const connectedHumans = room.players.filter((p) => !p.isBot && p.connected);
  if (connectedHumans.length === 0) {
    // Keep playing rooms briefly for reconnection unless everyone explicitly left
    if (room.status === 'LOBBY' || intentionalLeave) {
      clearRoomTimers(room);
      rooms.delete(room.code);
      return;
    }
  } else {
    const currentHost = room.players.find((p) => p.id === room.hostPlayerId);
    if (!currentHost || !currentHost.connected || currentHost.isBot) {
      room.hostPlayerId = connectedHumans[0].id;
    }
  }

  room.lastActivityAt = Date.now();
  broadcastRoomState(room);
}

function checkRateLimit(ws: WebSocket): boolean {
  const meta = clientMeta.get(ws);
  if (!meta) return false;
  const now = Date.now();
  if (now - meta.msgWindowStart > 1000) {
    meta.msgWindowStart = now;
    meta.msgCount = 1;
    return true;
  }
  meta.msgCount += 1;
  return meta.msgCount <= 25;
}

function handleMessage(ws: WebSocket, raw: string): void {
  if (!checkRateLimit(ws)) {
    sendJson(ws, { type: 'room:error', message: 'Too many requests. Please slow down.' });
    return;
  }

  let msg: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    msg = parsed as Record<string, unknown>;
  } catch {
    return;
  }

  const meta = clientMeta.get(ws);
  if (!meta) return;

  switch (msg.type) {
    case 'ping': {
      sendJson(ws, { type: 'pong' });
      return;
    }

    case 'create_room': {
      // Leave any existing room first
      if (meta.roomCode) handleDisconnect(ws, true);
      if (rooms.size >= MAX_ROOMS) {
        sendJson(ws, { type: 'room:error', message: 'Server room capacity reached. Try again shortly.' });
        return;
      }

      const code = generateRoomCode();
      const token = crypto.randomBytes(16).toString('hex');
      const name = sanitizeName(msg.playerName, 'Player 1');

      const hostPlayer: RoomPlayer = {
        id: 0,
        name,
        isBot: false,
        paletteIndex: 0,
        connected: true,
        token,
        socket: ws,
        tile: 0,
        score: 0,
        laddersClimbed: 0,
        snakesHit: 0,
        sixesRolled: 0,
        turnsTaken: 0,
        bumpsCaused: 0,
      };

      const room: GameRoom = {
        code,
        hostPlayerId: 0,
        nextPlayerId: 1,
        status: 'LOBBY',
        turnLocked: false,
        players: [hostPlayer],
        activePlayerIndex: 0,
        turnNumber: 1,
        lastDiceValue: null,
        winnerId: null,
        eventSeq: 0,
        pendingAnimEventId: null,
        ackedPlayerIds: new Set<number>(),
        unlockTimer: null,
        botTimer: null,
        lastActivityAt: Date.now(),
      };

      rooms.set(code, room);
      meta.roomCode = code;
      meta.playerId = 0;

      sendJson(ws, {
        type: 'room:joined',
        playerId: 0,
        reconnectToken: token,
        room: serializeRoom(room),
      });
      return;
    }

    case 'join_room': {
      if (meta.roomCode) handleDisconnect(ws, true);
      const code = sanitizeRoomCode(msg.code);
      if (!code) {
        sendJson(ws, { type: 'room:error', message: 'Enter a valid 6-character game code.' });
        return;
      }

      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, { type: 'room:error', message: `Room ${code} was not found.` });
        return;
      }

      if (room.status !== 'LOBBY') {
        sendJson(ws, {
          type: 'room:error',
          message: 'That match is already in progress.',
        });
        return;
      }

      if (room.players.length >= MAX_PLAYERS) {
        sendJson(ws, { type: 'room:error', message: 'This room is full (4/4 players).' });
        return;
      }

      const nextId = room.nextPlayerId++;
      const paletteIndex = pickNextPaletteIndex(room);
      const token = crypto.randomBytes(16).toString('hex');
      const name = sanitizeName(msg.playerName, `Player ${room.players.length + 1}`);

      const joinedPlayer: RoomPlayer = {
        id: nextId,
        name,
        isBot: false,
        paletteIndex,
        connected: true,
        token,
        socket: ws,
        tile: 0,
        score: 0,
        laddersClimbed: 0,
        snakesHit: 0,
        sixesRolled: 0,
        turnsTaken: 0,
        bumpsCaused: 0,
      };

      room.players.push(joinedPlayer);
      room.lastActivityAt = Date.now();
      meta.roomCode = code;
      meta.playerId = nextId;

      sendJson(ws, {
        type: 'room:joined',
        playerId: nextId,
        reconnectToken: token,
        room: serializeRoom(room),
      });
      broadcastRoomState(room);
      return;
    }

    case 'rejoin_room': {
      const code = sanitizeRoomCode(msg.code);
      const token = typeof msg.reconnectToken === 'string' ? msg.reconnectToken : '';
      if (!code || token.length !== 32) {
        sendJson(ws, { type: 'room:error', message: 'Reconnect session expired.' });
        return;
      }

      const room = rooms.get(code);
      if (!room) {
        sendJson(ws, { type: 'room:error', message: 'Room no longer exists.' });
        return;
      }

      const seat = room.players.find((p) => !p.isBot && tokensMatch(p.token, token));
      if (!seat) {
        sendJson(ws, { type: 'room:error', message: 'Could not verify player seat.' });
        return;
      }

      if (seat.socket && seat.socket !== ws) {
        const oldMeta = clientMeta.get(seat.socket);
        if (oldMeta) {
          oldMeta.roomCode = null;
          oldMeta.playerId = null;
        }
        try {
          seat.socket.close();
        } catch {
          // ignore
        }
      }

      seat.socket = ws;
      seat.connected = true;
      meta.roomCode = code;
      meta.playerId = seat.id;
      room.lastActivityAt = Date.now();

      sendJson(ws, {
        type: 'room:joined',
        playerId: seat.id,
        reconnectToken: seat.token,
        room: serializeRoom(room),
      });
      broadcastRoomState(room);
      return;
    }

    case 'add_bot': {
      if (!meta.roomCode || meta.playerId === null) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.status !== 'LOBBY' || room.hostPlayerId !== meta.playerId) return;
      if (room.players.length >= MAX_PLAYERS) return;

      const nextId = room.nextPlayerId++;
      const paletteIndex = pickNextPaletteIndex(room);
      const botNumber = room.players.filter((p) => p.isBot).length + 1;
      room.players.push({
        id: nextId,
        name: `Bot ${botNumber}`,
        isBot: true,
        paletteIndex,
        connected: true,
        token: '',
        socket: null,
        tile: 0,
        score: 0,
        laddersClimbed: 0,
        snakesHit: 0,
        sixesRolled: 0,
        turnsTaken: 0,
        bumpsCaused: 0,
      });
      room.lastActivityAt = Date.now();
      broadcastRoomState(room);
      return;
    }

    case 'remove_bot': {
      if (!meta.roomCode || meta.playerId === null) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.status !== 'LOBBY' || room.hostPlayerId !== meta.playerId) return;

      for (let i = room.players.length - 1; i >= 0; i--) {
        if (room.players[i].isBot) {
          room.players.splice(i, 1);
          break;
        }
      }
      resetPlayersForNewMatch(room);
      room.lastActivityAt = Date.now();
      broadcastRoomState(room);
      return;
    }

    case 'start_match': {
      if (!meta.roomCode || meta.playerId === null) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.status !== 'LOBBY' || room.hostPlayerId !== meta.playerId) return;
      if (room.players.length < 2) {
        sendJson(ws, {
          type: 'room:error',
          message: 'Need at least 2 players (invite a friend or add an AI Bot).',
        });
        return;
      }

      clearRoomTimers(room);
      resetPlayersForNewMatch(room);
      room.status = 'PLAYING';
      room.turnLocked = false;
      room.activePlayerIndex = 0;
      room.turnNumber = 1;
      room.lastDiceValue = null;
      room.winnerId = null;
      room.pendingAnimEventId = null;
      room.ackedPlayerIds.clear();
      room.lastActivityAt = Date.now();

      broadcastRoom(room, {
        type: 'room:match_started',
        room: serializeRoom(room),
      });
      scheduleBotRollIfNeeded(room);
      return;
    }

    case 'restart_match': {
      if (!meta.roomCode || meta.playerId === null) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.hostPlayerId !== meta.playerId) return;
      if (room.players.length < 2) return;

      clearRoomTimers(room);
      resetPlayersForNewMatch(room);
      room.status = 'PLAYING';
      room.turnLocked = false;
      room.activePlayerIndex = 0;
      room.turnNumber = 1;
      room.lastDiceValue = null;
      room.winnerId = null;
      room.pendingAnimEventId = null;
      room.ackedPlayerIds.clear();
      room.lastActivityAt = Date.now();

      broadcastRoom(room, {
        type: 'room:match_started',
        room: serializeRoom(room),
      });
      scheduleBotRollIfNeeded(room);
      return;
    }

    case 'roll_dice': {
      if (!meta.roomCode || meta.playerId === null) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const power = typeof msg.power === 'number' ? msg.power : 0.6;
      resolveAuthoritativeRoll(room, meta.playerId, power);
      return;
    }

    case 'anim_done': {
      if (!meta.roomCode || meta.playerId === null) return;
      const room = rooms.get(meta.roomCode);
      if (!room || room.pendingAnimEventId === null) return;
      const eventId = typeof msg.eventId === 'number' ? msg.eventId : -1;
      if (eventId !== room.pendingAnimEventId) return;

      room.ackedPlayerIds.add(meta.playerId);
      const connectedHumanIds = room.players
        .filter((p) => !p.isBot && p.connected)
        .map((p) => p.id);

      const allAcked = connectedHumanIds.every((id) => room.ackedPlayerIds.has(id));
      if (allAcked) {
        unlockTurnAfterAnim(room, eventId);
      }
      return;
    }

    case 'leave_room': {
      handleDisconnect(ws, true);
      sendJson(ws, { type: 'room:left' });
      return;
    }

    default:
      return;
  }
}

// Periodic idle room cleanup
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    const anyConnected = room.players.some((p) => !p.isBot && p.connected);
    const maxIdle = anyConnected ? ROOM_IDLE_TTL_MS : 5 * 60 * 1000;
    if (now - room.lastActivityAt > maxIdle) {
      clearRoomTimers(room);
      rooms.delete(code);
    }
  }
}, 60 * 1000);
cleanupInterval.unref?.();

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 8192,
  });

  wss.on('connection', (ws) => {
    clientMeta.set(ws, {
      roomCode: null,
      playerId: null,
      msgWindowStart: Date.now(),
      msgCount: 0,
    });

    ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : data.toString('utf8');
      handleMessage(ws, text);
    });

    ws.on('close', () => {
      handleDisconnect(ws, false);
    });

    ws.on('error', () => {
      handleDisconnect(ws, false);
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Serpent & Ascent 3D server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
