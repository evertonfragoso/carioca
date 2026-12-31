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
  players: PlayerState[]; // seat order, clockwise, host first
  starter: number; // seat; round 1 = seat 1, then rotates
    turn: {
    seat: number;
    number: number;
    phase: 'draw' | 'play';
    takenCardId: CardId | null;
    drawnCardId: CardId | null;
  };
  drawPile: Card[];
  discardPile: Card[]; // last = top
  blockedCardIds: CardId[]; // jokers that cannot be picked up
  table: Combination[];
  version: number; // +1 per accepted action
}

export type NewCombo =
  | { kind: 'set'; cardIds: CardId[] }
  | { kind: 'straight'; cardIds: CardId[]; start: Rank }; // ordered low to high

export type Action =
  | { type: 'draw'; source: 'pile' | 'discard' }
  | { type: 'goDown'; combos: NewCombo[] }
  | { type: 'addCards'; comboId: string; cardIds: CardId[]; end: 'low' | 'high' }
  | { type: 'replaceJoker'; comboId: string; cardId: CardId; end: 'low' | 'high' }
  | { type: 'discard'; cardId: CardId };

export interface Rng {
  next(): number; // [0, 1), injected for repeatable tests
}

export type Result =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: ErrorCode };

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

export type ErrorCode =
  | 'notYourTurn'
  | 'wrongPhase'
  | 'roundNotActive'
  | 'cardNotInHand'
  | 'invalidCombination'
  | 'objectiveNotMet'
  | 'alreadyDown'
  | 'notDown'
  | 'tooSoonAfterGoingDown'
  | 'cannotDiscardTakenCard'
  | 'cardBlocked'
  | 'unknownCombination'
  | 'invalidAction';

export type BotLevel = 'easy' | 'medium' | 'hard';

export type ClientMessage =
  | { type: 'createRoom'; nickname: string; isPublic: boolean; config: GameConfig }
  | { type: 'joinRoom'; code: string; nickname: string; token?: string }
  | { type: 'continue' } // closed the round results
  | { type: 'leave' } // lobby only: frees the seat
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
export interface RoomList {
  rooms: { code: string; players: number; joinable: boolean }[];
}

export interface BotStrategy {
  // Sees only what a human sees. events: this round's public events (D-027).
  choose(view: PlayerView, events: readonly GameEvent[]): Action;
}
