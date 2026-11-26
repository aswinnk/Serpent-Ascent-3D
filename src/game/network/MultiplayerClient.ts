import {
  ConnectionStatus,
  OnlineRollEvent,
  OnlineRoomState,
} from './MultiplayerTypes';

export interface MultiplayerClientCallbacks {
  onStatusChange: (status: ConnectionStatus) => void;
  onRoomJoined: (room: OnlineRoomState, localPlayerId: number) => void;
  onRoomState: (room: OnlineRoomState) => void;
  onMatchStarted: (room: OnlineRoomState) => void;
  onRollEvent: (event: OnlineRollEvent, room: OnlineRoomState) => void;
  onRoomLeft: () => void;
  onError: (message: string) => void;
}

/**
 * Browser WebSocket sync client with auto-reconnection, heartbeat ping,
 * and in-memory reconnect token so dropped devices reclaim their exact seat.
 */
export class MultiplayerClient {
  private readonly callbacks: MultiplayerClientCallbacks;
  private socket: WebSocket | null = null;
  private status: ConnectionStatus = 'disconnected';
  private pendingQueue: Array<Record<string, unknown>> = [];

  private activeRoomCode: string | null = null;
  private reconnectToken: string | null = null;
  private localPlayerId: number | null = null;

  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectAttempt = 0;
  private disposed = false;

  constructor(callbacks: MultiplayerClientCallbacks) {
    this.callbacks = callbacks;
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.callbacks.onStatusChange(next);
  }

  public connect(): void {
    if (this.disposed) return;
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN ||
        this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.clearReconnectTimer();
    this.setStatus(this.activeRoomCode ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(this.getWsUrl());
    this.socket = ws;

    ws.onopen = () => {
      if (this.disposed) {
        ws.close();
        return;
      }
      this.reconnectAttempt = 0;
      this.setStatus('connected');
      this.startHeartbeat();

      // Reclaim seat automatically if reconnecting to an active room
      if (this.activeRoomCode && this.reconnectToken) {
        this.sendRaw({
          type: 'rejoin_room',
          code: this.activeRoomCode,
          reconnectToken: this.reconnectToken,
        });
      }

      // Flush any queued messages
      while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const msg = this.pendingQueue.shift()!;
        this.sendRaw(msg);
      }
    };

    ws.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data) as Record<string, unknown>;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'room:joined': {
          const room = msg.room as OnlineRoomState;
          const playerId = msg.playerId as number;
          const token = msg.reconnectToken as string;
          this.activeRoomCode = room.code;
          this.localPlayerId = playerId;
          this.reconnectToken = token;
          this.callbacks.onRoomJoined(room, playerId);
          break;
        }
        case 'room:state': {
          const room = msg.room as OnlineRoomState;
          this.callbacks.onRoomState(room);
          break;
        }
        case 'room:match_started': {
          const room = msg.room as OnlineRoomState;
          this.callbacks.onMatchStarted(room);
          break;
        }
        case 'room:roll_event': {
          const rollEvent = msg.event as OnlineRollEvent;
          const room = msg.room as OnlineRoomState;
          this.callbacks.onRollEvent(rollEvent, room);
          break;
        }
        case 'room:left': {
          this.clearSession();
          this.callbacks.onRoomLeft();
          break;
        }
        case 'room:error': {
          const message =
            typeof msg.message === 'string' ? msg.message : 'Room action failed.';
          this.callbacks.onError(message);
          break;
        }
        default:
          break;
      }
    };

    ws.onclose = () => {
      this.stopHeartbeat();
      if (this.socket === ws) {
        this.socket = null;
      }
      if (this.disposed) return;

      if (this.activeRoomCode && this.reconnectToken) {
        this.setStatus('reconnecting');
        this.scheduleReconnect();
      } else {
        this.setStatus('disconnected');
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect cleanly
    };
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    const delay = Math.min(8000, 750 * Math.pow(1.6, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.sendRaw({ type: 'ping' });
    }, 22000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private sendRaw(payload: Record<string, unknown>): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    try {
      this.socket.send(JSON.stringify(payload));
    } catch {
      // ignore transient write failure
    }
  }

  private send(payload: Record<string, unknown>): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.sendRaw(payload);
    } else {
      this.pendingQueue.push(payload);
      this.connect();
    }
  }

  public getLocalPlayerId(): number | null {
    return this.localPlayerId;
  }

  public createRoom(playerName: string): void {
    this.clearSession();
    this.send({ type: 'create_room', playerName });
  }

  public joinRoom(code: string, playerName: string): void {
    this.clearSession();
    this.send({ type: 'join_room', code: code.trim().toUpperCase(), playerName });
  }

  public addBot(): void {
    this.send({ type: 'add_bot' });
  }

  public removeBot(): void {
    this.send({ type: 'remove_bot' });
  }

  public startMatch(): void {
    this.send({ type: 'start_match' });
  }

  public restartMatch(): void {
    this.send({ type: 'restart_match' });
  }

  public sendRoll(power: number): void {
    this.send({ type: 'roll_dice', power });
  }

  public sendAnimDone(eventId: number): void {
    this.send({ type: 'anim_done', eventId });
  }

  public leaveRoom(): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.sendRaw({ type: 'leave_room' });
    }
    this.clearSession();
    this.callbacks.onRoomLeft();
  }

  private clearSession(): void {
    this.activeRoomCode = null;
    this.reconnectToken = null;
    this.localPlayerId = null;
    this.pendingQueue = [];
    this.clearReconnectTimer();
  }

  public dispose(): void {
    this.disposed = true;
    this.clearSession();
    this.stopHeartbeat();
    if (this.socket) {
      try {
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = null;
    }
  }
}
