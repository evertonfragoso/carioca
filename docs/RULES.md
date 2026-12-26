# Carioca — Game Rules

## 1. Authority and interpretation

This document records rules explicitly confirmed by the project owner.

The game engine must implement these rules consistently. The UI must not be the authority for whether a move is legal.

Do not fill gaps using assumptions, internet descriptions, regional variants, or rules from another card game. If a rule is missing or ambiguous, document the question and obtain the owner's decision before implementing behavior that depends on it.

## 2. Confirmed turn and discard rules

### 2.1 Discard is required at the end of every ordinary turn

A player must discard exactly one card at the end of every ordinary turn, regardless of the current round objective. This includes normal rounds, Crazy Straight, and Royal Straight.

Drawing a 13th card does not by itself waive the discard requirement. A player must still discard at the end of that turn unless they are making the completed 13-card straight play described below.

The player may draw from the draw pile or pick up from the previous player's discard, subject to the approved rules governing those actions. The precise eligibility and quantity rules for picking up discards must be confirmed separately; do not invent them.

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

## 3. Jokers

- A set may contain no more than one joker.
- A straight may contain no more than one joker.

The detailed definition of a set, straight, joker substitution, rank ordering, and ace behavior must be specified before implementing edge cases.

## 4. Draw-pile exhaustion

When the draw pile is exhausted:
1. Preserve the top card of the discard pile.
2. Shuffle the remaining discard pile.
3. Use those shuffled cards to create a new draw pile.
4. Keep the preserved top discard card as the top of the discard pile.

The preserved top discard card must not be included in the reshuffled draw pile.

If there are not enough cards in the discard pile to perform the operation, the resulting behavior needs an owner-approved rule before implementation.

## 5. Known but not yet fully specified rules

The following areas require explicit owner decisions. Agents must not invent their behavior.

### 5.1 Round schedule and objectives
- Full sequence of rounds.
- Exact objective for every round.
- Whether rounds repeat or have alternate variants.
- Whether Crazy Straight and Royal Straight are the only 13-card objectives.

### 5.2 Cards and deck
- Number of decks.
- Number of jokers per deck.
- Suit and rank definitions.
- Ace high/low behavior.
- Whether any cards have special effects.

### 5.3 Sets and straights
- Minimum and maximum set size.
- Whether duplicate ranks are allowed across suits only.
- Straight length and suit requirements.
- Whether straights must be same-suit or may mix suits.
- Joker placement and substitution restrictions beyond the one-joker limit.
- Whether combinations can be rearranged after being played.

### 5.4 Drawing and discarding
- Exact rules for picking up the previous player's discard.
- Whether taking a discard requires taking additional cards.
- Whether a player may take a discard when it is not their immediate predecessor's card.
- Whether the player may discard the card just drawn.
- What happens when the draw pile and usable discard cards are exhausted.

### 5.5 Going down and completing a round
- When a player may lay down their objective.
- Whether all required combinations must be laid down together.
- Whether and when players may add cards to other players' combinations.
- What ends a round.
- Whether a player must finish with no cards.
- Whether the final card may be discarded or must be played into a combination.
- Whether the Crazy Straight and Royal Straight rounds have any special completion condition beyond the 13-card objective.

### 5.6 Scoring and game completion
- Point values for cards remaining in hand.
- Treatment of jokers.
- Bonuses or penalties.
- Tie handling.
- Overall game end condition.
- Winner determination.

### 5.7 Multiplayer and table rules
- Minimum and maximum player count.
- Turn order and starting-player selection.
- What happens when a player leaves or disconnects.
- Whether a game can be resumed after a server restart.

## 6. Rule-change procedure

When the owner confirms a new rule:
1. Update this document.
2. Record the decision and date in `DECISIONS.md`.
3. Update the relevant engine and protocol contracts.
4. Add or update tests covering the rule.
5. Update player-facing explanations if necessary.

Never implement a guessed rule and document it afterward as if it had been approved.
