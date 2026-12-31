import { useState } from 'react';
import type { BotLevel, RoomInfo } from '../shared/types.js';
import { botSeatNumber } from './game.js';
import { esCL } from './i18n/es-CL.js';

interface WaitingRoomScreenProps {
  room: RoomInfo;
  playerId: string;
  connected: boolean;
  onAddBot: (level: BotLevel) => void;
  onRemoveBot: (playerId: string) => void;
  onStartGame: () => void;
}

export function WaitingRoomScreen({
  room,
  playerId,
  connected,
  onAddBot,
  onRemoveBot,
  onStartGame,
}: WaitingRoomScreenProps) {
  const [botLevel, setBotLevel] = useState<BotLevel>('easy');
  const isHost = room.hostId === playerId;
  const roomFull = room.seats.length >= 4;

  return (
    <main className="screens waiting-screen">
      <section className="panel room-header">
        <div className="panel-heading">
          <h2>{esCL.waiting.title}</h2>
          <span className="tag">{room.isPublic ? esCL.waiting.publicTag : esCL.waiting.privateTag}</span>
        </div>
        <p className="label">{esCL.waiting.codeLabel}</p>
        <p className="room-code">{room.code}</p>
      </section>

      <section className="panel">
        <h2>{esCL.waiting.seatsTitle}</h2>
        <ol className="seat-list">
          {room.seats.map((seat, index) => (
            <li key={seat.id} className="seat-item">
              <span className="seat-number">{esCL.waiting.seatNumber(index + 1)}</span>
              <span className="seat-name">
                {seat.bot
                  ? esCL.waiting.botSeat(seat.bot, botSeatNumber(room.seats, seat.id))
                  : seat.nickname}
              </span>
              <span className="seat-tags">
                {seat.id === room.hostId && <span className="tag">{esCL.waiting.host}</span>}
                {!seat.connected && <span className="tag">{esCL.waiting.disconnected}</span>}
                {isHost && seat.bot !== null && (
                  <button
                    type="button"
                    className="secondary"
                    disabled={!connected}
                    onClick={() => onRemoveBot(seat.id)}
                  >
                    {esCL.actions.removeBot}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {isHost ? (
        <section className="panel">
          <label htmlFor="bot-level">{esCL.waiting.botLevelLabel}</label>
          <select
            id="bot-level"
            value={botLevel}
            disabled={!connected || roomFull}
            onChange={(event) => setBotLevel(event.target.value as BotLevel)}
          >
            <option value="easy">{esCL.botLevels.easy}</option>
            <option value="medium">{esCL.botLevels.medium}</option>
            <option value="hard">{esCL.botLevels.hard}</option>
          </select>
          <button
            type="button"
            className="secondary"
            disabled={!connected || roomFull}
            onClick={() => onAddBot(botLevel)}
          >
            {esCL.actions.addBot}
          </button>
          {room.seats.length < 2 && <p>{esCL.waiting.needPlayers}</p>}
          <button
            type="button"
            className="primary"
            disabled={!connected || room.seats.length < 2}
            onClick={onStartGame}
          >
            {esCL.actions.startGame}
          </button>
        </section>
      ) : (
        <section className="panel">
          <p>{esCL.waiting.waitingHost}</p>
        </section>
      )}
    </main>
  );
}
