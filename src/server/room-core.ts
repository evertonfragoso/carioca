import { GameEngine } from '../engine/index.js';
import type {
  BotLevel,
  BotStrategy,
  ClientMessage,
  GameConfig,
  GameEvent,
  PlayerId,
  Rng,
  ServerMessage,
} from '../shared/index.js';
import type { RoomSnapshot, RoomStore } from './storage.js';

export type ServerErrorCode = Extract<ServerMessage, { type: 'error' }>['code'];

export interface RoomTransport {
  send(playerId: PlayerId, message: ServerMessage): void;
  scheduleAlarm?(atMs: number): Promise<void> | void;
  clearAlarm?(): Promise<void> | void;
  onLobbyUpdate?(code: string, isPublic: boolean, players: number): void;
}

export interface RoomServiceOptions {
  code: string;
  store: RoomStore;
  transport: RoomTransport;
  rng?: Rng;
  now?: () => number;
  makeToken?: () => string;
  bots?: Partial<Record<BotLevel, BotStrategy>>;
}

const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;

function defaultRng(): Rng {
  return { next: () => Math.random() };
}

function defaultToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export class RoomService {
  private readonly code: string;
  private readonly store: RoomStore;
  private readonly transport: RoomTransport;
  private readonly engine: GameEngine;
  private readonly now: () => number;
  private readonly makeToken: () => string;
  private readonly bots: Partial<Record<BotLevel, BotStrategy>>;
  private snapshot: RoomSnapshot | null;

  constructor(options: RoomServiceOptions) {
    this.code = options.code;
    this.store = options.store;
    this.transport = options.transport;
    this.engine = new GameEngine(options.rng ?? defaultRng());
    this.now = options.now ?? (() => Date.now());
    this.makeToken = options.makeToken ?? defaultToken;
    this.bots = options.bots ?? {};
    this.snapshot = this.store.load(this.code);
  }

  getSnapshot(): RoomSnapshot | null {
    return this.snapshot;
  }

  handleMessage(connectionPlayerId: PlayerId | null, msg: ClientMessage): PlayerId | null {
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      if (connectionPlayerId) this.sendError(connectionPlayerId, 'invalidAction');
      return connectionPlayerId;
    }

    switch (msg.type) {
      case 'createRoom':
        return this.createRoom(msg.nickname, msg.isPublic, msg.config);
      case 'joinRoom':
        return this.joinRoom(msg.code, msg.nickname, msg.token);
      case 'startGame':
        if (!connectionPlayerId) return null;
        this.startGame(connectionPlayerId);
        return connectionPlayerId;
      case 'addBot':
        if (!connectionPlayerId) return null;
        this.addBot(connectionPlayerId, msg.level, msg.replaces);
        return connectionPlayerId;
      case 'action':
        if (!connectionPlayerId) return null;
        this.applyAction(connectionPlayerId, msg.action, msg.version);
        return connectionPlayerId;
      case 'listRooms':
        return connectionPlayerId;
      default:
        if (connectionPlayerId) this.sendError(connectionPlayerId, 'invalidAction');
        return connectionPlayerId;
    }
  }

  private createRoom(nickname: string, isPublic: boolean, config: GameConfig): PlayerId {
    const playerId = 'p0';
    const token = this.makeToken();
    this.snapshot = {
      room: {
        code: this.code,
        isPublic: Boolean(isPublic),
        hostId: playerId,
        seats: [{ id: playerId, nickname, bot: null, connected: true }],
      },
      config: { ...config },
      game: null,
      events: [],
      tokens: { [playerId]: token },
    };
    this.persist();
    this.transport.send(playerId, { type: 'joined', playerId, token });
    this.broadcastRoom();
    this.updateLobby();
    return playerId;
  }

  private joinRoom(code: string, nickname: string, token?: string): PlayerId | null {
    if (!this.snapshot || code !== this.code) {
      return null;
    }
    const { room, tokens } = this.snapshot;

    // Reclaim existing seat via secret reconnect token.
    if (token) {
      const existingId = Object.keys(tokens).find((id) => tokens[id] === token);
      if (existingId) {
        const seat = room.seats.find((s) => s.id === existingId);
        if (seat) {
          seat.connected = true;
          seat.bot = null; // human takes back over from bot (RULES 5.6)
          const currentHost = room.seats.find((s) => s.id === room.hostId);
          if (!currentHost || !currentHost.connected || currentHost.bot !== null) {
            room.hostId = existingId;
          }
          this.persist();
          this.transport.send(existingId, { type: 'joined', playerId: existingId, token });
          this.broadcastRoom();
          this.sendViewTo(existingId, []);
          this.maybeScheduleAlarm();
          return existingId;
        }
      }
    }

    if (room.seats.length >= MAX_PLAYERS || this.snapshot.game !== null) {
      return null;
    }

    const playerId = `p${room.seats.length}`;
    const newToken = this.makeToken();
    room.seats.push({ id: playerId, nickname, bot: null, connected: true });
    tokens[playerId] = newToken;
    this.persist();
    this.transport.send(playerId, { type: 'joined', playerId, token: newToken });
    this.broadcastRoom();
    this.updateLobby();
    return playerId;
  }

  handleDisconnect(playerId: PlayerId): void {
    if (!this.snapshot) return;
    const { room, game } = this.snapshot;
    const seat = room.seats.find((s) => s.id === playerId);
    if (!seat) return;
    seat.connected = false;

    // Host migration when host leaves (RULES 5.6).
    if (room.hostId === playerId) {
      const nextHost = room.seats.find((s) => s.connected && s.bot === null);
      if (nextHost) room.hostId = nextHost.id;
    }

    // Disconnect on active player's turn pauses the game (clear alarm).
    if (game && game.status === 'playing' && game.players[game.turn.seat].id === playerId) {
      this.transport.clearAlarm?.();
    }

    this.persist();
    this.broadcastRoom();
  }

  private startGame(playerId: PlayerId): void {
    if (!this.snapshot) return;
    const { room } = this.snapshot;
    if (room.hostId !== playerId) {
      this.sendError(playerId, 'notHost');
      return;
    }
    if (room.seats.length < MIN_PLAYERS) {
      this.sendError(playerId, 'invalidAction');
      return;
    }
    const playerIds = room.seats.map((s) => s.id);
    this.snapshot.game = this.engine.create(this.snapshot.config, playerIds);
    this.snapshot.events = [];
    this.persist();
    this.broadcastViews([]);
    this.maybeRunBots();
    this.maybeScheduleAlarm();
  }

  private addBot(playerId: PlayerId, level: BotLevel, replaces?: PlayerId): void {
    if (!this.snapshot) return;
    const { room } = this.snapshot;
    if (room.hostId !== playerId) {
      this.sendError(playerId, 'notHost');
      return;
    }

    if (replaces) {
      const seat = room.seats.find((s) => s.id === replaces);
      if (!seat) {
        this.sendError(playerId, 'invalidAction');
        return;
      }
      seat.bot = level;
      this.persist();
      this.broadcastRoom();
      this.maybeRunBots();
      return;
    }

    if (room.seats.length >= MAX_PLAYERS || this.snapshot.game !== null) {
      this.sendError(playerId, 'roomFull');
      return;
    }
    const botId = `bot-${room.seats.length}`;
    room.seats.push({ id: botId, nickname: `Bot (${level})`, bot: level, connected: true });
    this.persist();
    this.broadcastRoom();
    this.updateLobby();
  }

  private applyAction(
    playerId: PlayerId,
    action: Extract<ClientMessage, { type: 'action' }>['action'],
    version: number,
  ): void {
    if (!this.snapshot || !this.snapshot.game) {
      this.sendError(playerId, 'roundNotActive');
      return;
    }
    const { game } = this.snapshot;
    if (version !== game.version) {
      this.sendError(playerId, 'staleVersion');
      return;
    }
    const res = this.engine.apply(game, playerId, action);
    if (!res.ok) {
      this.sendError(playerId, res.error);
      return;
    }
    this.snapshot.game = res.state;
    this.appendEvents(res.events);
    this.persist();
    this.broadcastViews(res.events);
    this.maybeRunBots();
    this.maybeScheduleAlarm();
  }

  onAlarm(): void {
    if (!this.snapshot || !this.snapshot.game) return;
    const { game, room } = this.snapshot;
    if (game.status !== 'playing') return;

    const currentPlayerId = game.players[game.turn.seat].id;
    const seat = room.seats.find((s) => s.id === currentPlayerId);
    // Do not auto-timeout a disconnected human (game is paused on their turn).
    if (seat && !seat.connected && seat.bot === null) return;

    const res = this.engine.timeout(game);
    if (!res.ok) return;
    this.snapshot.game = res.state;
    this.appendEvents(res.events);
    this.persist();
    this.broadcastViews(res.events);
    this.maybeRunBots();
    this.maybeScheduleAlarm();
  }

  private maybeRunBots(): void {
    if (!this.snapshot || !this.snapshot.game) return;
    let guard = 0;
    while (this.snapshot.game && this.snapshot.game.status === 'playing' && guard < 16) {
      const currentId = this.snapshot.game.players[this.snapshot.game.turn.seat].id;
      const seat = this.snapshot.room.seats.find((s) => s.id === currentId);
      if (!seat || !seat.bot) break;
      const strategy = this.bots[seat.bot];
      if (!strategy) break;

      const view = this.engine.view(this.snapshot.game, currentId);
      const action = strategy.choose(view, this.snapshot.events);
      const res = this.engine.apply(this.snapshot.game, currentId, action);
      if (!res.ok) break;
      this.snapshot.game = res.state;
      this.appendEvents(res.events);
      this.persist();
      this.broadcastViews(res.events);
      guard++;
    }
  }

  private appendEvents(events: GameEvent[]): void {
    if (!this.snapshot) return;
    if (events.some((e) => e.type === 'redealt')) {
      this.snapshot.events = [];
      return;
    }
    this.snapshot.events.push(...events);
  }

  private maybeScheduleAlarm(): void {
    if (!this.snapshot || !this.snapshot.game) {
      this.transport.clearAlarm?.();
      return;
    }
    const { game, room } = this.snapshot;
    if (game.status !== 'playing' || !game.config.turnLimitSeconds) {
      this.transport.clearAlarm?.();
      return;
    }
    const currentId = game.players[game.turn.seat].id;
    const seat = room.seats.find((s) => s.id === currentId);
    if (seat && !seat.connected && seat.bot === null) {
      this.transport.clearAlarm?.();
      return;
    }
    this.transport.scheduleAlarm?.(this.now() + game.config.turnLimitSeconds * 1000);
  }

  private sendError(playerId: PlayerId, code: ServerErrorCode): void {
    this.transport.send(playerId, { type: 'error', code });
  }

  private broadcastRoom(): void {
    if (!this.snapshot) return;
    for (const seat of this.snapshot.room.seats) {
      if (seat.bot === null && seat.connected) {
        this.transport.send(seat.id, { type: 'room', room: this.snapshot.room });
      }
    }
  }

  private broadcastViews(events: GameEvent[]): void {
    if (!this.snapshot || !this.snapshot.game) return;
    for (const seat of this.snapshot.room.seats) {
      if (seat.bot === null && seat.connected) {
        this.sendViewTo(seat.id, events);
      }
    }
  }

  private sendViewTo(playerId: PlayerId, events: GameEvent[]): void {
    if (!this.snapshot || !this.snapshot.game) return;
    const view = this.engine.view(this.snapshot.game, playerId);
    this.transport.send(playerId, { type: 'view', view, events });
  }

  private updateLobby(): void {
    if (!this.snapshot) return;
    this.transport.onLobbyUpdate?.(
      this.snapshot.room.code,
      this.snapshot.room.isPublic,
      this.snapshot.room.seats.length,
    );
  }

  private persist(): void {
    if (!this.snapshot) return;
    this.store.save(this.code, this.snapshot);
  }
}
