# Carioca - Engine Contracts

**Status:** Approved (D-022), amended by D-023, D-027, D-030 to D-034, D-038, D-049, D-050, D-052, D-054 and D-055. `RULES.md` wins over this file.

## 1. Modules and ownership

| Path | Contents | May import |
|---|---|---|
| `src/shared/` | Types and protocol messages | nothing |
| `src/engine/` | Pure rules | `shared` |
| `src/bots/` | Bot strategies | `shared`, `engine` |
| `src/server/` | Rooms, timers, persistence (Cloudflare Workers, Durable Objects) | all but `client` |
| `src/client/` | React UI, `i18n/es-CL.ts` | `shared` |

One agent owns one folder at a time. Changes to `src/shared/` need owner approval.

## 2. Domain types

```ts
export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13; // 1 = ace
export type CardId = string;
export type PlayerId = string;

export type Card =
  | { id: CardId; joker: false; rank: Rank; suit: Suit }
  | { id: CardId; joker: true };

// Straight cards are ordered. cards[i] stands for rank ((start - 1 + i) % 13) + 1,
// so a joker's value comes from its position.
export type Combination = { id: string } & (
  | { kind: 'set'; rank: Rank; cards: Card[] }
  | { kind: 'straight'; suit: Suit | null; start: Rank; cards: Card[] } // null = dirty straight
);

export type Preset = 'fast' | 'normal' | 'long';
export type Objective =
  | { kind: 'combos'; sets: number; straights: number }
  | { kind: 'dirtyStraight' }
  | { kind: 'royalStraight' };

export interface GameConfig {
  preset: Preset;
  wrap: boolean;
  turnLimitSeconds: number | null;
}
```

Deck order, hands and scores are plain JSON. No class instances inside state.

## 3. State and lifecycle

`lobby` (server) -> `playing` -> `roundOver` -> `playing` ... -> `gameOver`

```ts
export interface PlayerState {
  id: PlayerId;
  hand: Card[];
  wentDownOnTurn: number | null;
  score: number;
}

export interface GameState {
  config: GameConfig;
  status: 'playing' | 'roundOver' | 'gameOver';
  roundIndex: number;
  players: PlayerState[];       // seat order, clockwise, host first
  starter: number;              // seat; round 1 = seat 1, then rotates
  turn: { seat: number; number: number; phase: 'draw' | 'play'; takenCardId: CardId | null; drawnCardId: CardId | null };
  drawPile: Card[];
  discardPile: Card[];          // last = top
  blockedCardIds: CardId[];     // jokers that cannot be picked up
  table: Combination[];
  version: number;              // +1 per accepted action
}
```

## 4. Actions

```ts
export type NewCombo =
  | { kind: 'set'; cardIds: CardId[] }
  | { kind: 'straight'; cardIds: CardId[]; start: Rank }; // ordered low to high

export type Action =
  | { type: 'draw'; source: 'pile' | 'discard' }
  | { type: 'goDown'; combos: NewCombo[] }
  | { type: 'addCards'; comboId: string; cardIds: CardId[]; end: 'low' | 'high' }
  | { type: 'replaceJoker'; comboId: string; cardId: CardId; end: 'low' | 'high' }
  | { type: 'discard'; cardId: CardId };
```

`goDown` accepts only 3-card sets and 4-card straights. `addCards` and `replaceJoker` accept any player's `comboId`. `create` and `nextRound` turn up one card.
`end` in `addCards` is ignored for sets. For 13-card rounds, `goDown` with the one straight wins at once.
A straight's suit comes from its cards. The dirty straight is stored with `suit: null`.

## 5. Engine interface

```ts
export interface Rng { next(): number } // [0, 1), injected for repeatable tests

export type Result =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: ErrorCode };

export declare class GameEngine {
  constructor(rng: Rng);
  create(config: GameConfig, playerIds: PlayerId[]): GameState;
  apply(state: GameState, playerId: PlayerId, action: Action): Result;
  timeout(state: GameState): Result;
  nextRound(state: GameState): Result;
  view(state: GameState, playerId: PlayerId): PlayerView;
}
```

The engine never mutates the input state and never reads a clock.

## 6. Views and events

```ts
export interface PlayerView {
  you: PlayerId;
  hand: Card[];
  players: { id: PlayerId; handCount: number; wentDown: boolean; score: number }[];
  status: GameState['status'];
  config: GameConfig;
  roundIndex: number;
  turn: { playerId: PlayerId; number: number; phase: 'draw' | 'play'; takenCardId: CardId | null };
  discardTop: Card | null;
  drawCount: number;
  table: Combination[];
  version: number;
}

// Events are public: never put a card drawn from the pile in one.
export type GameEvent =
  | { type: 'drew'; playerId: PlayerId; source: 'pile' | 'discard' }
  | { type: 'tableChanged'; playerId: PlayerId; comboIds: string[] }
  | { type: 'discarded'; playerId: PlayerId; card: Card }
  | { type: 'reshuffled' }
  | { type: 'redealt' }
  | { type: 'roundOver'; winnerId: PlayerId; points: Record<PlayerId, number> }
  | { type: 'gameOver'; winnerIds: PlayerId[] };
```

`takenCardId` is public because the top discard was visible when taken.

## 7. Errors

The server sends codes. The client maps them to Chilean Spanish.

```ts
export type ErrorCode =
  | 'notYourTurn' | 'wrongPhase' | 'roundNotActive' | 'cardNotInHand'
  | 'invalidCombination' | 'objectiveNotMet' | 'alreadyDown' | 'notDown'
  | 'tooSoonAfterGoingDown' | 'cannotDiscardTakenCard' | 'cardBlocked'
  | 'unknownCombination' | 'invalidAction';
```

## 8. Server boundary (WebSockets, D-024)

```ts
export type BotLevel = 'easy' | 'medium' | 'hard';

export type ClientMessage =
  | { type: 'createRoom'; nickname: string; isPublic: boolean; config: GameConfig }
  | { type: 'joinRoom'; code: string; nickname: string; token?: string }
  | { type: 'continue' } // closed the round results
  | { type: 'leave' } // lobby only: frees the seat (D-043)
  | { type: 'removeBot'; playerId: PlayerId } // host, lobby only (D-054)
  | { type: 'startGame' }
  | { type: 'addBot'; level: BotLevel; replaces?: PlayerId }
  | { type: 'action'; action: Action; version: number };

export interface RoomInfo {
  code: string;
  isPublic: boolean;
  hostId: PlayerId;
  seats: { id: PlayerId; nickname: string; bot: BotLevel | null; connected: boolean }[];
}

export interface LastRound {
  winnerId: PlayerId;
  points: Record<PlayerId, number>;
  gameWinnerIds: PlayerId[] | null;
}

export type ServerMessage =
  | { type: 'joined'; playerId: PlayerId; token: string }
  | { type: 'room'; room: RoomInfo }
  | {
      type: 'view';
      view: PlayerView;
      events: GameEvent[];
      turnRemainingMs: number | null;
      lastRound: LastRound | null;
    }
  | { type: 'error'; code: ErrorCode | 'roomNotFound' | 'roomFull' | 'notHost' | 'staleVersion' };

// HTTP (D-031): POST /rooms -> { code }, GET /rooms -> RoomList.
// A room socket is /rooms/:code/ws; createRoom is valid once, on a freshly issued code.
// Rate limit (D-049): POST /rooms -> 429, header Retry-After: 60, body { "error": "rateLimited" }.
// Live list (D-055): WebSocket /rooms/live sends RoomList as JSON on connect and on every change.
export interface RoomList {
  rooms: { code: string; players: number; joinable: boolean }[];
}

export interface BotStrategy {
  choose(view: PlayerView, events: readonly GameEvent[]): Action; // events: this round's public events (D-027)
}
```

- The server takes the player identity from the connection, never from a message.
- A stale `version` is rejected. This handles double clicks and races.
- The server owns timers, pause, host migration and bot takeover.
- Persistence: the server saves `GameState`, `RoomInfo` and the round's public events behind `load(code)` / `save(code, data)`. The engine stores nothing.
- `token` is secret and used only to reclaim a seat.
- The turn deadline is saved with its turn number (D-033). A disconnect pause saves the time left; resume gives `max(left, 15 s)` (D-052).
- Every `view` message carries `turnRemainingMs` and `lastRound` (D-038). `turnRemainingMs` is `null` without a turn limit, without an active timer (including non-playing states and paused turns), and otherwise `max(0, deadline - now)`.
- `lastRound` is set when a round ends, carries `gameWinnerIds` only on `gameOver`, is cleared when the next round starts, and is persisted across reconnects and restarts.
- Save after every accepted change (D-025). Turn timers use Durable Object alarms, not in-memory timers.

## 9. Test strategy (Vitest)

Tests live in `tests/`, mirroring source paths (D-029). The owner of a `src/` folder also owns its `tests/src/` folder.

- Table tests for every combination rule: valid, invalid, boundary.
- Invariant after every action: exactly 108 unique card ids across hands, piles and table.
- Seeded `Rng` for full-game simulations with bots.
- `view` tests: no other hand and no draw-pile card ever appears.

## 10. Behaviour notes

- With wrap on, any 13 distinct ranks form a dirty straight.
- A player draws before doing anything else on a turn, including going down.
- A redeal keeps the same round and starter, and happens only when a pile draw is impossible.
