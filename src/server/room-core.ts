import { GameEngine } from '../engine/index.js';
import type {
  BotLevel,
  BotStrategy,
  ClientMessage,
  GameConfig,
  GameEvent,
  PlayerId,
  Result,
  Rng,
  ServerMessage,
} from '../shared/index.js';
import type { RoomSnapshot, RoomStore } from './storage.js';
import { isClientMessage } from './validation.js';

export type ServerErrorCode = Extract<ServerMessage, { type: 'error' }>['code'];

export interface RoomTransport {
  send(playerId: PlayerId, message: ServerMessage): void;
  scheduleAlarm?(atMs: number): Promise<void> | void;
  clearAlarm?(): Promise<void> | void;
  onLobbyUpdate?(code: string, isPublic: boolean, players: number, joinable: boolean): Promise<void> | void;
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
const MIN_RESUME_TURN_MS = 15_000;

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

  async handleMessage(
    connectionPlayerId: PlayerId | null,
    msg: ClientMessage,
    reply?: (message: ServerMessage) => void,
  ): Promise<PlayerId | null> {
    const sendDirect = (message: ServerMessage, to: PlayerId | null = connectionPlayerId) => {
      if (reply) reply(message);
      else if (to) this.transport.send(to, message);
    };

    if (!isClientMessage(msg)) {
      sendDirect({ type: 'error', code: 'invalidAction' });
      return connectionPlayerId;
    }

    switch (msg.type) {
      case 'createRoom':
        if (connectionPlayerId) {
          sendDirect({ type: 'error', code: 'invalidAction' });
          return connectionPlayerId;
        }
        return await this.createRoom(msg.nickname, msg.isPublic, msg.config, sendDirect);
      case 'joinRoom':
        if (connectionPlayerId) {
          sendDirect({ type: 'error', code: 'invalidAction' });
          return connectionPlayerId;
        }
        return await this.joinRoom(msg.code, msg.nickname, msg.token, sendDirect);
      case 'continue':
        if (!connectionPlayerId) return null;
        this.continueRound(connectionPlayerId);
        return connectionPlayerId;
      case 'leave':
        if (!connectionPlayerId) return null;
        return (await this.leaveLobby(connectionPlayerId)) ? null : connectionPlayerId;
      case 'removeBot':
        if (!connectionPlayerId) return null;
        await this.removeBot(connectionPlayerId, msg.playerId);
        return connectionPlayerId;
      case 'startGame':
        if (!connectionPlayerId) return null;
        await this.startGame(connectionPlayerId);
        return connectionPlayerId;
      case 'addBot':
        if (!connectionPlayerId) return null;
        await this.addBot(connectionPlayerId, msg.level, msg.replaces);
        return connectionPlayerId;
      case 'action':
        if (!connectionPlayerId) return null;
        await this.applyAction(connectionPlayerId, msg.action, msg.version);
        return connectionPlayerId;
      default:
        sendDirect({ type: 'error', code: 'invalidAction' });
        return connectionPlayerId;
    }
  }

  private validNickname(nickname: unknown): nickname is string {
    return typeof nickname === 'string' && nickname.trim().length > 0 && nickname.trim().length <= 24;
  }

  private validConfig(config: unknown): config is GameConfig {
    if (!config || typeof config !== 'object') return false;
    const c = config as Partial<GameConfig>;
    if (c.preset !== 'fast' && c.preset !== 'normal' && c.preset !== 'long') return false;
    if (typeof c.wrap !== 'boolean') return false;
    if (c.turnLimitSeconds !== null) {
      if (typeof c.turnLimitSeconds !== 'number' || !Number.isFinite(c.turnLimitSeconds) || c.turnLimitSeconds <= 0) {
        return false;
      }
    }
    return true;
  }

  private async createRoom(
    nickname: string,
    isPublic: boolean,
    config: GameConfig,
    sendDirect: (message: ServerMessage, to?: PlayerId | null) => void,
  ): Promise<PlayerId | null> {
    if (this.snapshot || !this.store.isIssued()) {
      sendDirect({ type: 'error', code: 'invalidAction' });
      return null;
    }
    if (!this.validNickname(nickname) || typeof isPublic !== 'boolean' || !this.validConfig(config)) {
      sendDirect({ type: 'error', code: 'invalidAction' });
      return null;
    }
    const playerId = 'p0';
    const token = this.makeToken();
    const cleanName = nickname.trim();
    this.snapshot = {
      room: {
        code: this.code,
        isPublic: Boolean(isPublic),
        hostId: playerId,
        seats: [{ id: playerId, nickname: cleanName, bot: null, connected: true }],
      },
      config: { preset: config.preset, wrap: config.wrap, turnLimitSeconds: config.turnLimitSeconds },
      game: null,
      events: [],
      tokens: { [playerId]: token },
      readyForNextRound: [],
      lastRound: null,
    };
    this.persist();
    sendDirect({ type: 'joined', playerId, token }, playerId);
    sendDirect({ type: 'room', room: this.snapshot.room }, playerId);
    await this.updateLobby();
    return playerId;
  }

  private async joinRoom(
    code: string,
    nickname: string,
    token: string | undefined,
    sendDirect: (message: ServerMessage, to?: PlayerId | null) => void,
  ): Promise<PlayerId | null> {
    if (typeof code !== 'string' || (token !== undefined && typeof token !== 'string')) {
      sendDirect({ type: 'error', code: 'invalidAction' });
      return null;
    }
    if (!this.snapshot || code !== this.code) {
      sendDirect({ type: 'error', code: 'roomNotFound' });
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
          this.ensureHost();
          this.persist();
          this.maybeScheduleAlarm();
          sendDirect({ type: 'joined', playerId: existingId, token }, existingId);
          sendDirect({ type: 'room', room }, existingId);
          this.broadcastRoom(existingId);
          if (this.snapshot.game) {
            const game = this.snapshot.game;
            const onTurn = game.status === 'playing' && game.players[game.turn.seat].id === existingId;
            if (onTurn) {
              this.broadcastViews([]);
            } else {
              sendDirect(
                {
                  type: 'view',
                  view: this.engine.view(game, existingId),
                  events: [],
                  turnRemainingMs: this.turnRemainingMs(),
                  lastRound: this.snapshot.lastRound ?? null,
                },
                existingId,
              );
            }
          }
          await this.updateLobby();
          return existingId;
        }
      }
    }

    if (!this.validNickname(nickname)) {
      sendDirect({ type: 'error', code: 'invalidAction' });
      return null;
    }

    if (room.seats.length >= MAX_PLAYERS || this.snapshot.game !== null) {
      sendDirect({ type: 'error', code: 'roomFull' });
      return null;
    }

    const playerId = this.nextPlayerId();
    const newToken = this.makeToken();
    room.seats.push({ id: playerId, nickname: nickname.trim(), bot: null, connected: true });
    tokens[playerId] = newToken;
    this.ensureHost();
    this.persist();
    sendDirect({ type: 'joined', playerId, token: newToken }, playerId);
    sendDirect({ type: 'room', room }, playerId);
    this.broadcastRoom(playerId);
    await this.updateLobby();
    return playerId;
  }

  private async leaveLobby(playerId: PlayerId): Promise<boolean> {
    if (!this.snapshot || this.snapshot.game !== null) return false;
    const { room, tokens } = this.snapshot;
    const index = room.seats.findIndex((s) => s.id === playerId && s.bot === null);
    if (index === -1) return false;
    room.seats.splice(index, 1);
    delete tokens[playerId];
    this.ensureHost();
    this.persist();
    this.broadcastRoom();
    await this.updateLobby();
    return true;
  }

  private nextPlayerId(): PlayerId {
    if (!this.snapshot) return 'p0';
    const used = new Set(this.snapshot.room.seats.map((s) => s.id));
    for (let i = 0; ; i++) {
      const id = `p${i}`;
      if (!used.has(id)) return id;
    }
  }

  private nextBotId(): PlayerId {
    if (!this.snapshot) return 'bot-0';
    const used = new Set(this.snapshot.room.seats.map((s) => s.id));
    for (let i = 0; ; i++) {
      const id = `bot-${i}`;
      if (!used.has(id)) return id;
    }
  }

  async handleDisconnect(playerId: PlayerId): Promise<void> {
    if (!this.snapshot) return;
    const { room, game } = this.snapshot;
    const seat = room.seats.find((s) => s.id === playerId);
    if (!seat) return;
    seat.connected = false;

    // Host migration when host leaves (RULES 5.6).
    if (room.hostId === playerId) {
      this.ensureHost();
    }

    // Disconnect on active player's turn pauses the game (save time left, clear alarm).
    if (game && game.status === 'playing' && game.players[game.turn.seat].id === playerId) {
      if (game.config.turnLimitSeconds) {
        const deadline = this.snapshot.turnDeadline;
        if (deadline && deadline.turnNumber === game.turn.number) {
          this.snapshot.pausedTurnRemainingMs = {
            turnNumber: game.turn.number,
            remainingMs: Math.max(0, deadline.atMs - this.now()),
          };
        }
      }
      this.snapshot.turnDeadline = null;
      this.transport.clearAlarm?.();
      this.persist();
      this.broadcastViews([]);
    } else {
      this.persist();
    }
    this.broadcastRoom();
    this.maybeAdvanceRound();
    await this.updateLobby();
  }

  private continueRound(playerId: PlayerId): void {
    if (!this.snapshot || !this.snapshot.game) return;
    if (this.snapshot.game.status !== 'roundOver') {
      this.sendError(playerId, 'roundNotActive');
      return;
    }
    const ready = new Set(this.snapshot.readyForNextRound ?? []);
    ready.add(playerId);
    this.snapshot.readyForNextRound = Array.from(ready);
    this.persist();
    this.maybeAdvanceRound();
  }

  private maybeAdvanceRound(): void {
    if (!this.snapshot || !this.snapshot.game) return;
    if (this.snapshot.game.status !== 'roundOver') return;
    const ready = new Set(this.snapshot.readyForNextRound ?? []);
    const connectedHumans = this.snapshot.room.seats.filter((s) => s.bot === null && s.connected);
    if (connectedHumans.some((s) => !ready.has(s.id))) return;

    const res = this.engine.nextRound(this.snapshot.game);
    if (!res.ok) return;
    this.snapshot.game = res.state;
    this.snapshot.events = [];
    this.snapshot.readyForNextRound = [];
    this.snapshot.turnDeadline = null;
    this.snapshot.pausedTurnRemainingMs = null;
    this.snapshot.lastRound = null;
    this.persist();
    this.maybeScheduleAlarm();
    this.broadcastViews([]);
    this.maybeRunBots();
    this.maybeScheduleAlarm();
  }

  private async startGame(playerId: PlayerId): Promise<void> {
    if (!this.snapshot) return;
    const { room } = this.snapshot;
    if (room.hostId !== playerId) {
      this.sendError(playerId, 'notHost');
      return;
    }
    if (this.snapshot.game !== null) {
      this.sendError(playerId, 'invalidAction');
      return;
    }
    if (room.seats.length < MIN_PLAYERS) {
      this.sendError(playerId, 'invalidAction');
      return;
    }
    const playerIds = room.seats.map((s) => s.id);
    this.snapshot.game = this.engine.create(this.snapshot.config, playerIds);
    this.snapshot.events = [];
    this.snapshot.readyForNextRound = [];
    this.snapshot.pausedTurnRemainingMs = null;
    this.snapshot.lastRound = null;
    this.persist();
    this.maybeScheduleAlarm();
    this.broadcastViews([]);
    this.maybeRunBots();
    this.maybeScheduleAlarm();
    await this.updateLobby();
  }

  private async addBot(playerId: PlayerId, level: BotLevel, replaces?: PlayerId): Promise<void> {
    if (!this.snapshot) return;
    const { room } = this.snapshot;
    if (room.hostId !== playerId) {
      this.sendError(playerId, 'notHost');
      return;
    }
    if (level !== 'easy' && level !== 'medium' && level !== 'hard') {
      this.sendError(playerId, 'invalidAction');
      return;
    }

    if (replaces) {
      const seat = room.seats.find((s) => s.id === replaces);
      if (!seat || (seat.bot === null && seat.connected)) {
        this.sendError(playerId, 'invalidAction');
        return;
      }
      seat.bot = level;
      this.ensureHost();
      this.persist();
      this.broadcastRoom();
      this.maybeRunBots();
      this.maybeAdvanceRound();
      this.maybeScheduleAlarm();
      await this.updateLobby();
      return;
    }

    if (room.seats.length >= MAX_PLAYERS || this.snapshot.game !== null) {
      this.sendError(playerId, 'roomFull');
      return;
    }
    const botId = this.nextBotId();
    room.seats.push({ id: botId, nickname: `Bot (${level})`, bot: level, connected: true });
    this.persist();
    this.broadcastRoom();
    await this.updateLobby();
  }

  private async removeBot(playerId: PlayerId, targetId: PlayerId): Promise<void> {
    if (!this.snapshot) return;
    const { room } = this.snapshot;
    if (room.hostId !== playerId) {
      this.sendError(playerId, 'notHost');
      return;
    }
    if (this.snapshot.game !== null) {
      this.sendError(playerId, 'invalidAction');
      return;
    }
    const index = room.seats.findIndex((s) => s.id === targetId && s.bot !== null);
    if (index === -1) {
      this.sendError(playerId, 'invalidAction');
      return;
    }
    room.seats.splice(index, 1);
    this.persist();
    this.broadcastRoom();
    await this.updateLobby();
  }

  private async applyAction(
    playerId: PlayerId,
    action: Extract<ClientMessage, { type: 'action' }>['action'],
    version: number,
  ): Promise<void> {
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
    this.recordRound(res.events);
    this.persist();
    this.maybeScheduleAlarm();
    this.broadcastViews(res.events);
    this.maybeRunBots();
    this.maybeScheduleAlarm();
    if (this.snapshot.game?.status === 'gameOver') await this.updateLobby();
  }

  async onAlarm(): Promise<void> {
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
    this.snapshot.turnDeadline = null;
    this.snapshot.pausedTurnRemainingMs = null;
    this.appendEvents(res.events);
    this.recordRound(res.events);
    this.persist();
    this.maybeScheduleAlarm();
    this.broadcastViews(res.events);
    this.maybeRunBots();
    this.maybeScheduleAlarm();
    if (this.snapshot.game?.status === 'gameOver') await this.updateLobby();
  }

  private maybeRunBots(): void {
    if (!this.snapshot || !this.snapshot.game) return;
    let guard = 0;
    // shortcut: cap stops a broken all-bot game from looping forever; real bot games stay far below it
    while (guard < 100_000) {
      const snap = this.snapshot;
      if (!snap || !snap.game || snap.game.status !== 'playing') break;
      const currentId: PlayerId = snap.game.players[snap.game.turn.seat].id;
      const seat = snap.room.seats.find((s) => s.id === currentId);
      if (!seat || !seat.bot) break;
      const strategy: BotStrategy | undefined = this.bots[seat.bot];

      let res: Result;
      if (strategy) {
        try {
          const view = this.engine.view(snap.game, currentId);
          const action = strategy.choose(view, snap.events);
          res = this.engine.apply(snap.game, currentId, action);
        } catch {
          res = this.engine.timeout(snap.game);
        }
        if (!res.ok) {
          // A bot failure must not stall the game. Timeout applies the legal fallback turn.
          res = this.engine.timeout(snap.game);
        }
      } else {
        res = this.engine.timeout(snap.game);
      }
      if (!res.ok) break;
      snap.game = res.state;
      this.appendEvents(res.events);
      this.recordRound(res.events);
      this.persist();
      this.maybeScheduleAlarm();
      this.broadcastViews(res.events);
      guard++;
    }
  }

  private appendEvents(events: GameEvent[]): void {
    if (!this.snapshot) return;
    if (events.some((e) => e.type === 'redealt')) {
      this.snapshot.events = [];
      this.snapshot.turnDeadline = null;
      return;
    }
    this.snapshot.events.push(...events);
  }

  private recordRound(events: readonly GameEvent[]): void {
    if (!this.snapshot) return;
    const roundOver = events.find(
      (e): e is Extract<GameEvent, { type: 'roundOver' }> => e.type === 'roundOver',
    );
    if (!roundOver) return;
    const gameOver = events.find(
      (e): e is Extract<GameEvent, { type: 'gameOver' }> => e.type === 'gameOver',
    );
    this.snapshot.lastRound = {
      winnerId: roundOver.winnerId,
      points: { ...roundOver.points },
      gameWinnerIds: gameOver ? [...gameOver.winnerIds] : null,
    };
  }

  private turnRemainingMs(): number | null {
    if (!this.snapshot) return null;
    const { game, turnDeadline } = this.snapshot;
    if (!game || game.status !== 'playing' || !game.config.turnLimitSeconds) return null;
    if (!turnDeadline || turnDeadline.turnNumber !== game.turn.number) return null;
    return Math.max(0, turnDeadline.atMs - this.now());
  }

  private maybeScheduleAlarm(): void {
    if (!this.snapshot) return;
    const { game, room } = this.snapshot;
    if (!game || game.status !== 'playing' || !game.config.turnLimitSeconds) {
      this.clearTurnDeadline();
      this.transport.clearAlarm?.();
      return;
    }
    const currentId = game.players[game.turn.seat].id;
    const seat = room.seats.find((s) => s.id === currentId);
    if (seat && !seat.connected && seat.bot === null) {
      if (this.snapshot.turnDeadline && this.snapshot.turnDeadline.turnNumber === game.turn.number) {
        this.snapshot.pausedTurnRemainingMs = {
          turnNumber: game.turn.number,
          remainingMs: Math.max(0, this.snapshot.turnDeadline.atMs - this.now()),
        };
        this.snapshot.turnDeadline = null;
        this.persist();
      }
      this.transport.clearAlarm?.();
      return;
    }
    let deadline = this.snapshot.turnDeadline;
    if (!deadline || deadline.turnNumber !== game.turn.number) {
      const paused = this.snapshot.pausedTurnRemainingMs;
      const limitMs =
        paused && paused.turnNumber === game.turn.number
          ? Math.max(paused.remainingMs, MIN_RESUME_TURN_MS)
          : game.config.turnLimitSeconds * 1000;
      deadline = { turnNumber: game.turn.number, atMs: this.now() + limitMs };
      this.snapshot.turnDeadline = deadline;
      this.snapshot.pausedTurnRemainingMs = null;
      this.persist();
    }
    this.transport.scheduleAlarm?.(deadline.atMs);
  }

  private clearTurnDeadline(): void {
    if (!this.snapshot || (!this.snapshot.turnDeadline && !this.snapshot.pausedTurnRemainingMs)) return;
    this.snapshot.turnDeadline = null;
    this.snapshot.pausedTurnRemainingMs = null;
    this.persist();
  }

  private sendError(playerId: PlayerId, code: ServerErrorCode): void {
    this.transport.send(playerId, { type: 'error', code });
  }

  private broadcastRoom(excludeId?: PlayerId): void {
    if (!this.snapshot) return;
    for (const seat of this.snapshot.room.seats) {
      if (seat.bot === null && seat.connected && seat.id !== excludeId) {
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
    this.transport.send(playerId, {
      type: 'view',
      view,
      events,
      turnRemainingMs: this.turnRemainingMs(),
      lastRound: this.snapshot.lastRound ?? null,
    });
  }

  private ensureHost(): void {
    if (!this.snapshot) return;
    const { room } = this.snapshot;
    const current = room.seats.find((s) => s.id === room.hostId);
    if (!current || !current.connected || current.bot !== null) {
      const next = room.seats.find((s) => s.connected && s.bot === null);
      if (next) room.hostId = next.id;
    }
  }

  private async updateLobby(): Promise<void> {
    if (!this.snapshot) return;
    const { room, game } = this.snapshot;
    const hasConnectedHuman = room.seats.some((s) => s.bot === null && s.connected);
    const listed = hasConnectedHuman && game?.status !== 'gameOver';
    const joinable = listed && game === null && room.seats.length < MAX_PLAYERS;
    await this.transport.onLobbyUpdate?.(
      room.code,
      room.isPublic,
      listed ? room.seats.length : 0,
      joinable,
    );
  }

  private persist(): void {
    if (!this.snapshot) return;
    this.store.save(this.code, this.snapshot);
  }
}
