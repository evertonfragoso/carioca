# Carioca — Game Rules

## 1. Authority and interpretation

This document records rules explicitly confirmed by the project owner.

The game engine must implement these rules consistently. The UI must not be the authority for whether a move is legal.

Do not fill gaps using assumptions, internet descriptions, regional variants, or rules from another card game. If a rule is missing or ambiguous, document the question and obtain the owner's decision before implementing behavior that depends on it.

## 2. Confirmed turn and discard rules

### 2.1 Discard is required at the end of every ordinary turn

A player must discard exactly one card at the end of every ordinary turn, regardless of the current round objective. This includes normal rounds, Crazy Straight, and Royal Straight.

Drawing a 13th card does not by itself waive the discard requirement. A player must still discard at the end of that turn unless they are making the completed 13-card straight play described below.

The player may draw from the draw pile or pick up from the previous player's discard, subject to section 5.2.

### 2.2 Completing a 13-card straight wins the round

Crazy Straight and Royal Straight require a 13-card straight. They do not provide a general exception to the end-of-turn discard rule.

A player keeps all 13 cards only when those cards form the required complete 13-card straight and the player lays down that straight. Laying down the completed 13-card straight wins the round. Until the player can make that winning play, the normal end-of-turn discard requirement continues to apply.

The engine must distinguish an ordinary turn from the winning action of laying down the completed 13-card straight. Do not implement a blanket no-discard mode for these rounds.

### 2.3 Rule summary

| Round type / situation | End-of-turn discard |
|---|---|
| Normal round, ordinary turn | Required: one card |
| Crazy Straight, ordinary turn (including after drawing a 13th card) | Required: one card |
| Royal Straight, ordinary turn (including after drawing a 13th card) | Required: one card |
| Crazy Straight or Royal Straight, laying down the completed 13-card straight | No separate discard; laying down the straight wins the round |

## 3. Cards and combinations

### 3.1 Deck and deal
Two 52-card decks plus 4 jokers (108 cards). Each player is dealt 12 cards, then one card is turned face up to start the discard pile. A joker on top of the discard pile can be picked up only when it is the opening discard on the first draw of the round; a joker discarded by a player can never be picked up.

### 3.2 Set ("trio")
Three or more cards of one rank, any suits, duplicates allowed. At most one joker. A set on the table can grow with cards of the same rank.

### 3.3 Straight ("escala")
Four or more consecutive cards of one suit. At most one joker.
- The ace is high or low. An ace at both ends (A-2-...-K-A) is valid.
- Wrap-around (e.g. K-A-2) is a host option, off by default. With it on, length is unlimited, and 13-card straights may start at any rank.

### 3.4 13-card straights
- Dirty straight ("escala sucia", Crazy Straight): 13 consecutive ranks, any suits, one joker allowed.
- Royal straight ("escala real"): 13 consecutive ranks, one suit, no joker.

### 3.5 Joker replacement
Allowed in straights only. The player supplies the real card and moves the joker to one end of that straight; the joker never enters their hand. Replacement is allowed only from the turn after the player goes down. If no end is free (A to A, wrap off), the joker goes to the discard pile and cannot be picked up.

## 4. Draw-pile exhaustion

When the draw pile is exhausted:
1. Preserve the top card of the discard pile.
2. Shuffle the remaining discard pile.
3. Use those shuffled cards to create a new draw pile.
4. Keep the preserved top discard card as the top of the discard pile.

The preserved top discard card must not be included in the reshuffled draw pile.

If there are not enough cards in the discard pile to perform the operation, redeal the round with no points (5.2).

## 5. Rounds, turns and scoring

### 5.1 Round presets (chosen by the host)
`fast`, in order (card count):
1. 2 sets (6)
2. 1 straight + 1 set (7)
3. 2 straights (8)
4. 3 sets (9)
5. 2 sets + 1 straight (10)
6. 2 straights + 1 set (11)
7. 4 sets (12)
8. 3 straights (12)

`normal`: `fast` plus the dirty straight (13).
`long`: `normal` plus the royal straight (13).

### 5.2 Turns
- The player to the left of the host starts the first round. The starting player rotates clockwise each round. Play goes clockwise by seat.
- If the draw pile and usable discards are both empty, the round is redealt and scores no points.
- Only the player on turn may take the top discard, including after going down.
- A card taken from the discard pile cannot be discarded on the same turn, unless it is the only card left in hand; discarding it then ends the round.
- Turn time limit is a host option, off by default. When it expires, the game draws from the draw pile and discards that card for the player. If the player has already taken from the discard pile, one random other card is discarded, never a joker unless only jokers remain.

### 5.3 Going down
- The whole round objective is laid down at once, allowed from the player's first turn. Each set has exactly 3 cards and each straight exactly 4 (13-card rounds: 13).
- One objective may use two sets of the same rank, or two straights of the same suit.
- After going down, a player may not lay down any new combination. They may only add cards to combinations already on the table, and replace jokers (D-050).
- Adding to table combinations starts on the turn after going down. Cards may be added, and jokers replaced, in any player's combinations.

### 5.4 Ending a round
A normal round ends when a player has no cards. The last card may be discarded or played. 13-card rounds end as described in 2.2.

After a round, the next one starts when every player has closed the results screen. Bots and disconnected players count as closed.

### 5.5 Scoring
Cards left in hand: 2-9 = 5 each; 10, J, Q, K = 10; A = 20; joker = 50.
Lowest total after the last round wins. No bonuses. Ties share the win.

### 5.6 Players and rooms
- 2 to 4 players. Join by room code or public room list, with a nickname. No accounts in the first release.
- A disconnect on the player's turn pauses the game. The host may replace the player with a bot (easy, medium or hard).
- A player who returns after that pause gets the turn time they had left, but at least 15 seconds (D-052).
- Before the game starts, the host may remove a bot they added.
- If the host leaves, the next player becomes host.
- A disconnect outside the player's turn does not stop play. The game pauses when their turn comes.
- A replaced player who reconnects may rejoin and take over from the bot.
- The host chooses whether a room is public or private. Default: private.
- A game in progress survives a server restart.
- The server generates room codes.
- The public list shows full and in-progress rooms; a started game cannot be joined. Rooms with no connected human are not listed.

### 5.7 Bot levels
- Easy: random legal moves, and goes down when it can.
- Medium: keeps the cards that help the current objective.
- Hard: Medium, plus tracks discards to avoid feeding opponents.

## 5A. Open rules (do not implement by guessing)
- None currently.

## 6. Rule-change procedure

When the owner confirms a new rule:
1. Update this document.
2. Record the decision and date in `DECISIONS.md`.
3. Update the relevant engine and protocol contracts.
4. Add or update tests covering the rule.
5. Update player-facing explanations if necessary.

Never implement a guessed rule and document it afterward as if it had been approved.
