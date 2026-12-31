import type { GameConfig, GameEvent, GameState, LastRound, PlayerId, RoomInfo } from '../shared/index.js';
import type { SqlStorage } from './cf-types.js';

export interface RoomSnapshot {
  room: RoomInfo;
  config: GameConfig;
  game: GameState | null;
  events: GameEvent[]; // current round's public events (D-027)
  tokens: Record<PlayerId, string>; // secret reconnect tokens, never broadcast
  readyForNextRound?: PlayerId[]; // D-030
  turnDeadline?: { turnNumber: number; atMs: number } | null; // persisted active turn timer
  pausedTurnRemainingMs?: { turnNumber: number; remainingMs: number } | null; // D-052
  lastRound?: LastRound | null; // D-038
}

export interface RoomStore {
  load(code: string): RoomSnapshot | null;
  save(code: string, data: RoomSnapshot): void;
  isIssued(): boolean;
  markIssued(): void;
}

export class SqlRoomStore implements RoomStore {
  constructor(private readonly sql: SqlStorage) {
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        data TEXT NOT NULL
      )`,
    );
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
    );
  }

  load(code: string): RoomSnapshot | null {
    const rows = this.sql
      .exec<{ data: string }>('SELECT data FROM rooms WHERE code = ?', code)
      .toArray();
    if (rows.length === 0) return null;
    return JSON.parse(rows[0].data) as RoomSnapshot;
  }

  save(code: string, data: RoomSnapshot): void {
    this.sql.exec(
      'INSERT INTO rooms (code, data) VALUES (?, ?) ON CONFLICT(code) DO UPDATE SET data = excluded.data',
      code,
      JSON.stringify(data),
    );
    this.setRoomCode(code);
  }

  setRoomCode(code: string): void {
    this.sql.exec(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      'roomCode',
      code,
    );
  }

  getRoomCode(): string | null {
    const rows = this.sql
      .exec<{ value: string }>("SELECT value FROM meta WHERE key = 'roomCode'")
      .toArray();
    return rows.length > 0 ? rows[0].value : null;
  }

  markIssued(): void {
    this.sql.exec(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      'issued',
      '1',
    );
  }

  isIssued(): boolean {
    const rows = this.sql
      .exec<{ value: string }>("SELECT value FROM meta WHERE key = 'issued'")
      .toArray();
    return rows.length > 0 && rows[0].value === '1';
  }
}

export interface PublicRoomSummary {
  code: string;
  players: number;
  joinable: boolean;
}

export class SqlLobbyStore {
  constructor(private readonly sql: SqlStorage) {
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS lobby_rooms (
        code TEXT PRIMARY KEY,
        players INTEGER NOT NULL,
        joinable INTEGER NOT NULL DEFAULT 1
      )`,
    );
  }

  upsert(code: string, players: number, joinable: boolean): void {
    this.sql.exec(
      `INSERT INTO lobby_rooms (code, players, joinable) VALUES (?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET players = excluded.players, joinable = excluded.joinable`,
      code,
      players,
      joinable ? 1 : 0,
    );
  }

  remove(code: string): void {
    this.sql.exec('DELETE FROM lobby_rooms WHERE code = ?', code);
  }

  list(): PublicRoomSummary[] {
    return this.sql
      .exec<{ code: string; players: number; joinable: number }>(
        'SELECT code, players, joinable FROM lobby_rooms ORDER BY code ASC',
      )
      .toArray()
      .map((r) => ({ code: r.code, players: r.players, joinable: r.joinable === 1 }));
  }
}
