import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  Action,
  BotLevel,
  Card,
  CardId,
  Combination,
  LastRound,
  NewCombo,
  PlayerView,
  RoomInfo,
} from '../shared/types.js';
import { CardBack, CardFace } from './Card.js';
import {
  addStraightEnds,
  botSeatNumber,
  buildGoDownCombos,
  getObjectiveForRound,
  jokerEndsForStraight,
  jokerPlacementEnds,
  sortHand,
  straightCardKey,
  type JokerEnd,
  type JokerEndChoices,
} from './game.js';
import { esCL } from './i18n/es-CL.js';

interface GameScreenProps {
  view: PlayerView;
  room: RoomInfo;
  turnRemainingMs: number | null;
  lastRound: LastRound | null;
  connected: boolean;
  onAction: (action: Action) => void;
  onContinue: () => void;
  onReplaceWithBot: (playerId: string, level: BotLevel) => void;
}

interface GoDownPrompt {
  key: string;
  cards: Card[];
}

type PendingEnd =
  | { kind: 'joker'; comboId: string; cardId: CardId }
  | { kind: 'add'; comboId: string; cardIds: CardId[] }
  | {
      kind: 'goDown';
      choices: JokerEndChoices;
      prompts: GoDownPrompt[];
      index: number;
    };

interface DragStart {
  pointerId: number;
  cardId: CardId;
  startX: number;
  startY: number;
  active: boolean;
}

const DRAG_THRESHOLD_PX = 8;

export function GameScreen({
  view,
  room,
  turnRemainingMs,
  lastRound,
  connected,
  onAction,
  onContinue,
  onReplaceWithBot,
}: GameScreenProps) {
  const [handOrder, setHandOrder] = useState<CardId[]>(() => view.hand.map((card) => card.id));
  const [selectedIds, setSelectedIds] = useState<CardId[]>([]);
  const [selectionHint, setSelectionHint] = useState<string | null>(null);
  const [pendingEnd, setPendingEnd] = useState<PendingEnd | null>(null);
  const [continueSent, setContinueSent] = useState(false);
  const [dragGhost, setDragGhost] = useState<{ card: Card; x: number; y: number } | null>(null);
  const [remainingMs, setRemainingMs] = useState<number | null>(turnRemainingMs);
  const [replaceBotLevels, setReplaceBotLevels] = useState<Record<string, BotLevel>>({});
  const dragRef = useRef<DragStart | null>(null);
  const suppressClickRef = useRef(false);

  const handById = new Map(view.hand.map((card) => [card.id, card]));
  const orderedHand: Card[] = [];
  const seenIds = new Set<CardId>();
  for (const id of handOrder) {
    const card = handById.get(id);
    if (card) {
      orderedHand.push(card);
      seenIds.add(id);
    }
  }
  for (const card of view.hand) {
    if (!seenIds.has(card.id)) orderedHand.push(card);
  }

  const selectedSet = new Set(selectedIds);
  const selectedCards = orderedHand.filter((card) => selectedSet.has(card.id));
  const me = view.players.find((player) => player.id === view.you);
  const youDown = me?.wentDown ?? false;
  const isMyTurn = view.status === 'playing' && view.turn.playerId === view.you;
  const canAct = isMyTurn && connected;
  const canDrawPile = canAct && view.turn.phase === 'draw';
  const canDrawDiscard = canDrawPile && view.discardTop !== null;
  const canPlay = canAct && view.turn.phase === 'play';
  const objective = getObjectiveForRound(view.config.preset, view.roundIndex);

  function playerName(playerId: string): string {
    const seat = room.seats.find((item) => item.id === playerId);
    if (!seat) return playerId;
    return seat.bot
      ? esCL.waiting.botSeat(seat.bot, botSeatNumber(room.seats, seat.id))
      : seat.nickname;
  }

  function canReplacePlayer(playerId: string): boolean {
    if (room.hostId !== view.you) return false;
    const seat = room.seats.find((item) => item.id === playerId);
    return Boolean(seat && seat.bot === null && !seat.connected);
  }

  useEffect(() => {
    setHandOrder((previous) => {
      const currentIds = view.hand.map((card) => card.id);
      const currentSet = new Set(currentIds);
      const kept = previous.filter((id) => currentSet.has(id));
      const keptSet = new Set(kept);
      const added = currentIds.filter((id) => !keptSet.has(id));
      const next = [...kept, ...added];
      const unchanged =
        next.length === previous.length && next.every((id, index) => id === previous[index]);
      return unchanged ? previous : next;
    });
    const currentSet = new Set(view.hand.map((card) => card.id));
    setSelectedIds((previous) => {
      const kept = previous.filter((id) => currentSet.has(id));
      return kept.length === previous.length ? previous : kept;
    });
  }, [view.hand]);

  useEffect(() => {
    setSelectionHint(null);
    setPendingEnd(null);
  }, [view.version]);

  useEffect(() => {
    setContinueSent(false);
  }, [view.status, view.roundIndex]);

  useEffect(() => {
    setRemainingMs(turnRemainingMs);
    if (turnRemainingMs === null) return;
    const deadline = Date.now() + turnRemainingMs;
    const timer = setInterval(() => {
      setRemainingMs(Math.max(0, deadline - Date.now()));
    }, 250);
    return () => clearInterval(timer);
  }, [turnRemainingMs, view.version, view.turn.number, view.status]);

  useEffect(() => {
    return () => {
      dragRef.current = null;
    };
  }, []);

  function toggleSelection(cardId: CardId): void {
    setSelectionHint(null);
    setPendingEnd(null);
    setSelectedIds((previous) =>
      previous.includes(cardId)
        ? previous.filter((id) => id !== cardId)
        : [...previous, cardId],
    );
  }

  function handleSort(mode: 'suit' | 'rank'): void {
    setHandOrder(sortHand(orderedHand, mode).map((card) => card.id));
    setSelectionHint(null);
  }

  function goDownJokerPrompts(combos: NewCombo[]): GoDownPrompt[] {
    if (!objective) return [];
    const anySuit = objective.kind === 'dirtyStraight';
    const exactLength =
      objective.kind === 'combos' ? 4 : objective.kind === 'dirtyStraight' ? 13 : undefined;
    const byId = new Map(selectedCards.map((card) => [card.id, card]));
    const prompts: GoDownPrompt[] = [];
    for (const combo of combos) {
      if (combo.kind !== 'straight') continue;
      const cards = combo.cardIds
        .map((id) => byId.get(id))
        .filter((card): card is Card => card !== undefined);
      if (jokerEndsForStraight(cards, view.config.wrap, anySuit, exactLength).length !== 2) {
        continue;
      }
      prompts.push({ key: straightCardKey(cards), cards });
    }
    return prompts;
  }

  function handleGoDown(): void {
    if (!objective) return;
    const combos = buildGoDownCombos(selectedCards, objective, view.config.wrap);
    if (!combos) {
      setPendingEnd(null);
      setSelectionHint(esCL.game.invalidSelectionGoDown);
      return;
    }
    const prompts = goDownJokerPrompts(combos);
    if (prompts.length > 0) {
      setPendingEnd({ kind: 'goDown', choices: {}, prompts, index: 0 });
      setSelectionHint(null);
      return;
    }
    setPendingEnd(null);
    setSelectionHint(null);
    onAction({ type: 'goDown', combos });
  }

  function resolveEnd(end: JokerEnd): void {
    const pending = pendingEnd;
    if (!pending) return;
    if (pending.kind === 'joker') {
      setPendingEnd(null);
      onAction({
        type: 'replaceJoker',
        comboId: pending.comboId,
        cardId: pending.cardId,
        end,
      });
      return;
    }
    if (pending.kind === 'add') {
      setPendingEnd(null);
      onAction({
        type: 'addCards',
        comboId: pending.comboId,
        cardIds: pending.cardIds,
        end,
      });
      return;
    }
    const prompt = pending.prompts[pending.index];
    const choices: JokerEndChoices = { ...pending.choices, [prompt.key]: end };
    const nextIndex = pending.index + 1;
    if (nextIndex < pending.prompts.length) {
      setPendingEnd({ ...pending, choices, index: nextIndex });
      return;
    }
    setPendingEnd(null);
    if (!objective) return;
    const combos = buildGoDownCombos(selectedCards, objective, view.config.wrap, choices);
    if (!combos) {
      setSelectionHint(esCL.game.invalidSelectionGoDown);
      return;
    }
    setSelectionHint(null);
    onAction({ type: 'goDown', combos });
  }

  function handleAddToCombo(combo: Combination, cardIds: CardId[]): void {
    if (cardIds.length === 0) return;
    if (combo.kind === 'straight') {
      const cards = cardIds
        .map((id) => handById.get(id))
        .filter((card): card is Card => card !== undefined);
      const ends = addStraightEnds(combo, cards, view.config.wrap);
      if (ends.length === 2) {
        setSelectionHint(null);
        setPendingEnd({ kind: 'add', comboId: combo.id, cardIds });
        return;
      }
      setSelectionHint(null);
      onAction({ type: 'addCards', comboId: combo.id, cardIds, end: ends[0] ?? 'high' });
      return;
    }
    setSelectionHint(null);
    onAction({ type: 'addCards', comboId: combo.id, cardIds, end: 'high' });
  }

  function handleComboTap(combo: Combination): void {
    if (!canPlay || selectedCards.length === 0) return;
    handleAddToCombo(combo, selectedCards.map((card) => card.id));
  }

  function handleCardClick(cardId: CardId): void {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    toggleSelection(cardId);
  }

  function handleCardPointerDown(event: ReactPointerEvent<HTMLButtonElement>, card: Card): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    suppressClickRef.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      cardId: card.id,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
  }

  function handleCardPointerMove(event: ReactPointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (
      !drag.active &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD_PX
    ) {
      return;
    }
    drag.active = true;
    event.preventDefault();
    const card = handById.get(drag.cardId);
    if (card) setDragGhost({ card, x: event.clientX, y: event.clientY });
  }

  function handleCardPointerUp(event: ReactPointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragGhost(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (!drag.active) return;
    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
    handleDrop(drag.cardId, event.clientX, event.clientY);
  }

  function handleCardPointerCancel(event: ReactPointerEvent<HTMLButtonElement>): void {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragGhost(null);
  }

  function handleCardKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, cardId: CardId): void {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      toggleSelection(cardId);
    }
  }

  function handleDrop(cardId: CardId, x: number, y: number): void {
    const element = document.elementFromPoint(x, y) as HTMLElement | null;
    if (!element) return;
    const draggedCard = handById.get(cardId);
    if (!draggedCard) return;

    const handTarget = element.closest<HTMLElement>('[data-hand-card]');
    if (handTarget) {
      const targetId = handTarget.dataset.handCard;
      if (!targetId || targetId === cardId) return;
      const ids = orderedHand.map((card) => card.id);
      const from = ids.indexOf(cardId);
      if (from === -1) return;
      const rect = handTarget.getBoundingClientRect();
      const insertAfter = x > rect.left + rect.width / 2;
      ids.splice(from, 1);
      let insertAt = ids.indexOf(targetId);
      if (insertAt === -1) return;
      if (insertAfter) insertAt += 1;
      ids.splice(insertAt, 0, cardId);
      setHandOrder(ids);
      setSelectionHint(null);
      return;
    }

    const jokerTarget = element.closest<HTMLElement>('[data-drop="joker"]');
    if (jokerTarget) {
      const comboId = jokerTarget.dataset.comboId;
      const combo = view.table.find((item) => item.id === comboId);
      if (!combo || combo.kind !== 'straight' || draggedCard.joker) return;
      const ends = jokerPlacementEnds(combo, view.config.wrap);
      if (ends.length === 2) {
        setPendingEnd({ kind: 'joker', comboId: combo.id, cardId: draggedCard.id });
      } else {
        onAction({
          type: 'replaceJoker',
          comboId: combo.id,
          cardId: draggedCard.id,
          end: ends[0] ?? 'high',
        });
      }
      setSelectionHint(null);
      return;
    }

    const comboDrop = element.closest<HTMLElement>('[data-drop="combo"]');
    if (comboDrop) {
      const combo = view.table.find((item) => item.id === comboDrop.dataset.comboId);
      if (!combo) return;
      const cardIds = selectedSet.has(cardId)
        ? orderedHand.filter((card) => selectedSet.has(card.id)).map((card) => card.id)
        : [cardId];
      handleAddToCombo(combo, cardIds);
      return;
    }

    const discardDrop = element.closest<HTMLElement>('[data-drop="discard"]');
    if (discardDrop) {
      setSelectionHint(null);
      onAction({ type: 'discard', cardId: draggedCard.id });
    }
  }

  function renderCombo(combo: Combination) {
    const label =
      combo.kind === 'set'
        ? esCL.game.comboSet
        : combo.suit === null
          ? esCL.game.comboDirtyStraight
          : esCL.game.comboStraight;
    const targetable = canPlay && selectedCards.length > 0;
    return (
      <div
        key={combo.id}
        className={`combo${targetable ? ' combo-target' : ''}`}
        data-drop="combo"
        data-combo-id={combo.id}
        role={targetable ? 'button' : undefined}
        tabIndex={targetable ? 0 : undefined}
        aria-label={targetable ? esCL.game.addToComboLabel(label) : undefined}
        onClick={() => handleComboTap(combo)}
        onKeyDown={(event) => {
          if (!targetable) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleComboTap(combo);
          }
        }}
      >
        <div className="combo-label">{label}</div>
        <div className="combo-cards">
          {combo.cards.map((card) => (
            <div
              key={card.id}
              className="playing-card table-card"
              role="img"
              aria-label={esCL.cards.cardName(card)}
              data-drop={combo.kind === 'straight' && card.joker ? 'joker' : undefined}
              data-combo-id={card.joker ? combo.id : undefined}
            >
              <CardFace card={card} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view.status === 'roundOver' || view.status === 'gameOver') {
    const isGameOver = view.status === 'gameOver';
    const winnerIds = lastRound?.gameWinnerIds ?? [];
    return (
      <main className="screens game-screen">
        <section className="panel results-panel">
          <h2>{isGameOver ? esCL.game.finalResultsTitle : esCL.game.roundResultsTitle}</h2>
          <p className="game-round">{esCL.game.round(view.roundIndex + 1)}</p>
          {lastRound === null ? (
            <p>{esCL.game.noResults}</p>
          ) : (
            <>
              <p className="results-headline">
                {isGameOver
                  ? esCL.game.finalWinners(winnerIds.map((id) => playerName(id)))
                  : esCL.game.roundWinner(playerName(lastRound.winnerId))}
              </p>
              <table className="results-table">
                <thead>
                  <tr>
                    <th scope="col">{esCL.game.playerColumn}</th>
                    <th scope="col">{esCL.game.roundPointsColumn}</th>
                    <th scope="col">{esCL.game.totalPointsColumn}</th>
                  </tr>
                </thead>
                <tbody>
                  {view.players.map((player) => (
                    <tr key={player.id}>
                      <th scope="row">
                        {playerName(player.id)}
                        {player.id === view.you ? ` (${esCL.game.youTag})` : ''}
                      </th>
                      <td>{lastRound.points[player.id] ?? 0}</td>
                      <td>{player.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {!isGameOver && (
            <button
              type="button"
              className="primary"
              disabled={!connected || continueSent}
              onClick={() => {
                setContinueSent(true);
                onContinue();
              }}
            >
              {continueSent ? esCL.game.waitingOthers : esCL.actions.continue}
            </button>
          )}
        </section>
      </main>
    );
  }

  const countdownSeconds = remainingMs === null ? null : Math.max(0, Math.ceil(remainingMs / 1000));
  const goDownPrompt =
    pendingEnd?.kind === 'goDown' ? pendingEnd.prompts[pendingEnd.index] : null;
  const endPromptLabel =
    pendingEnd?.kind === 'add'
      ? esCL.game.addCardsEndPrompt
      : pendingEnd?.kind === 'goDown'
        ? esCL.game.jokerStraightPrompt
        : esCL.game.jokerSwapPrompt;

  return (
    <main className="screens game-screen game-screen-playing">
      <section className="panel game-status">
        <div className="game-status-top">
          <div>
            <h2>{esCL.game.title}</h2>
            <p className="game-round">{esCL.game.round(view.roundIndex + 1)}</p>
          </div>
          <div className="game-objective">
            <span className="label">{esCL.game.objectiveLabel}</span>
            <strong>{objective ? esCL.game.objective(objective) : ''}</strong>
          </div>
        </div>
        <div className="turn-row">
          <span className={`turn-indicator${isMyTurn ? ' active' : ''}`}>
            {isMyTurn ? esCL.game.yourTurn : esCL.game.turnOf(playerName(view.turn.playerId))}
          </span>
          {countdownSeconds !== null && (
            <span className="countdown">{esCL.game.countdown(countdownSeconds)}</span>
          )}
        </div>
        {isMyTurn && (
          <p className="turn-phase">
            {view.turn.phase === 'draw' ? esCL.game.phaseDraw : esCL.game.phasePlay}
          </p>
        )}
      </section>

      <section className="panel players-panel">
        <h2>{esCL.game.playersTitle}</h2>
        <ul className="players-list">
          {view.players.map((player) => (
            <li
              key={player.id}
              className={`player-item${player.id === view.turn.playerId ? ' current' : ''}${
                player.id === view.you ? ' me' : ''
              }`}
            >
              <span className="player-name">
                {playerName(player.id)}
                {player.id === view.you && <span className="tag">{esCL.game.youTag}</span>}
              </span>
              <span className="player-meta">
                <span>{esCL.game.cardsCount(player.handCount)}</span>
                <span>{esCL.game.score(player.score)}</span>
                {player.wentDown && <span className="tag">{esCL.game.downTag}</span>}
                {canReplacePlayer(player.id) && (
                  <>
                    <select
                      className="replace-bot-level"
                      aria-label={esCL.waiting.botLevelLabel}
                      value={replaceBotLevels[player.id] ?? 'medium'}
                      onChange={(event) =>
                        setReplaceBotLevels((previous) => ({
                          ...previous,
                          [player.id]: event.target.value as BotLevel,
                        }))
                      }
                    >
                      <option value="easy">{esCL.botLevels.easy}</option>
                      <option value="medium">{esCL.botLevels.medium}</option>
                      <option value="hard">{esCL.botLevels.hard}</option>
                    </select>
                    <button
                      type="button"
                      className="secondary replace-bot"
                      onClick={() =>
                        onReplaceWithBot(player.id, replaceBotLevels[player.id] ?? 'medium')
                      }
                    >
                      {esCL.actions.replaceWithBot}
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel table-panel">
        <div className="piles">
          <div className="pile">
            <span className="pile-title">{esCL.game.drawPileTitle}</span>
            <button
              type="button"
              className="pile-button"
              aria-label={esCL.game.drawPileLabel(view.drawCount)}
              disabled={!canDrawPile}
              onClick={() => onAction({ type: 'draw', source: 'pile' })}
            >
              <span className="playing-card pile-card">
                <CardBack />
              </span>
              <span className="pile-count">{view.drawCount}</span>
            </button>
          </div>
          <div className="pile" data-drop="discard">
            <span className="pile-title">{esCL.game.discardPileTitle}</span>
            <button
              type="button"
              className="pile-button"
              aria-label={esCL.game.discardPileLabel(
                view.discardTop ? esCL.cards.cardName(view.discardTop) : null,
              )}
              disabled={!canDrawDiscard}
              onClick={() => onAction({ type: 'draw', source: 'discard' })}
            >
              {view.discardTop ? (
                <span className="playing-card pile-card">
                  <CardFace card={view.discardTop} />
                </span>
              ) : (
                <span className="empty-pile">{esCL.game.emptyDiscard}</span>
              )}
            </button>
          </div>
        </div>

        <h2>{esCL.game.tableTitle}</h2>
        {view.table.length === 0 ? (
          <p>{esCL.game.emptyTable}</p>
        ) : (
          <div className="table-combos">{view.table.map(renderCombo)}</div>
        )}

        {pendingEnd && (
          <div className="end-prompt" role="dialog" aria-label={endPromptLabel}>
            <p>{endPromptLabel}</p>
            {goDownPrompt && (
              <div
                className="joker-prompt-cards"
                role="group"
                aria-label={esCL.game.straightCards(
                  goDownPrompt.cards.map((card) => esCL.cards.cardName(card)),
                )}
              >
                {goDownPrompt.cards.map((card) => (
                  <div
                    key={card.id}
                    className="playing-card table-card"
                    role="img"
                    aria-label={esCL.cards.cardName(card)}
                  >
                    <CardFace card={card} />
                  </div>
                ))}
              </div>
            )}
            <div className="button-row">
              <button type="button" className="primary" onClick={() => resolveEnd('low')}>
                {esCL.actions.lowEnd}
              </button>
              <button type="button" className="primary" onClick={() => resolveEnd('high')}>
                {esCL.actions.highEnd}
              </button>
              <button type="button" className="secondary" onClick={() => setPendingEnd(null)}>
                {esCL.actions.cancel}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="panel hand-panel">
        <div className="panel-heading">
          <h2>{esCL.game.handTitle}</h2>
          {selectedCards.length > 0 && (
            <span className="selection-summary">
              {esCL.game.selectionCount(selectedCards.length)}
            </span>
          )}
        </div>
        <p className="hint">{esCL.game.selectHint}</p>
        <div className="hand-controls">
          <button type="button" className="secondary" onClick={() => handleSort('suit')}>
            {esCL.actions.sortBySuit}
          </button>
          <button type="button" className="secondary" onClick={() => handleSort('rank')}>
            {esCL.actions.sortByRank}
          </button>
        </div>
        <div className="hand-cards">
          {orderedHand.map((card) => {
            const selected = selectedSet.has(card.id);
            return (
              <button
                key={card.id}
                type="button"
                className={`playing-card hand-card${selected ? ' selected' : ''}`}
                data-hand-card={card.id}
                data-joker={card.joker ? 'true' : 'false'}
                aria-label={esCL.cards.cardName(card)}
                aria-pressed={selected}
                onPointerDown={(event) => handleCardPointerDown(event, card)}
                onPointerMove={handleCardPointerMove}
                onPointerUp={handleCardPointerUp}
                onPointerCancel={handleCardPointerCancel}
                onClick={() => handleCardClick(card.id)}
                onKeyDown={(event) => handleCardKeyDown(event, card.id)}
              >
                <CardFace card={card} />
              </button>
            );
          })}
        </div>
        <div className="hand-actions">
          {!youDown && (
            <button
              type="button"
              className="primary"
              disabled={!canPlay || selectedCards.length === 0}
              onClick={() => handleGoDown()}
            >
              {esCL.actions.goDown}
            </button>
          )}
          <button
            type="button"
            className="primary"
            disabled={!canPlay || selectedCards.length !== 1}
            onClick={() => selectedCards[0] && onAction({ type: 'discard', cardId: selectedCards[0].id })}
          >
            {esCL.actions.discard}
          </button>
        </div>
        {selectionHint && (
          <p className="selection-hint" role="status">
            {selectionHint}
          </p>
        )}
      </section>

      {dragGhost && (
        <div
          className="playing-card drag-ghost"
          aria-hidden="true"
          style={{ left: dragGhost.x, top: dragGhost.y }}
        >
          <CardFace card={dragGhost.card} />
        </div>
      )}
    </main>
  );
}
