import type { GameConfig, GameEvent, GameState, PlayerId, RoomInfo } from '../shared/index.js';
import type { SqlStorage } from './cf-types.js';

export interface RoomSnapshot {
  room: RoomInfo;
  config: GameConfig;
  game: GameState | null;
  events: GameEvent[]; // current round's public events (D-027)
  tokens: Record<PlayerId, string>; // secret reconnect tokens, never broadcast
}

export interface RoomStore {
  load(code: string): RoomSnapshot | null;
  save(code: string, data: RoomSnapshot): void;
}

export class SqlRoomStore implements RoomStore {
  constructor(private readonly sql: SqlStorage) {
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        data TEXT NOT NULL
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
  }
}

export interface PublicRoomSummary {
  code: string;
  players: number;
}

export class SqlLobbyStore {
  constructor(private readonly sql: SqlStorage) {
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS lobby_rooms (
        code TEXT PRIMARY KEY,
        players INTEGER NOT NULL
      )`,
    );
  }

  upsert(code: string, players: number): void {
    this.sql.exec(
      'INSERT INTO lobby_rooms (code, players) VALUES (?, ?) ON CONFLICT(code) DO UPDATE SET players = excluded.players',
      code,
      players,
    );
  }

  remove(code: string): void {
    this.sql.exec('DELETE FROM lobby_rooms WHERE code = ?', code);
  }

  list(): PublicRoomSummary[] {
    return this.sql
      .exec<PublicRoomSummary>('SELECT code, players FROM lobby_rooms ORDER BY code ASC')
      .toArray();
  }
}
