import { useEffect, useState } from 'react';
import type { RoomList } from '../shared/types.js';
import { listPublicRooms } from './api.js';
import { esCL } from './i18n/es-CL.js';

interface HomeScreenProps {
  nickname: string;
  onNicknameChange: (nickname: string) => void;
  busy: boolean;
  onCreateRoom: (isPublic: boolean) => void;
  onJoinRoom: (code: string) => void;
}

export function HomeScreen({ nickname, onNicknameChange, busy, onCreateRoom, onJoinRoom }: HomeScreenProps) {
  const [isPublic, setIsPublic] = useState(false);
  const [code, setCode] = useState('');
  const [rooms, setRooms] = useState<RoomList['rooms'] | null>(null);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);

  async function refreshRooms(): Promise<void> {
    setRoomsLoading(true);
    setRoomsError(null);
    try {
      setRooms(await listPublicRooms());
    } catch {
      setRoomsError(esCL.errors.roomsLoad);
    } finally {
      setRoomsLoading(false);
    }
  }

  useEffect(() => {
    void refreshRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="screens">
      <section className="panel">
        <label htmlFor="nickname">{esCL.home.nicknameLabel}</label>
        <input
          id="nickname"
          name="nickname"
          type="text"
          value={nickname}
          maxLength={24}
          autoComplete="nickname"
          placeholder={esCL.home.nicknamePlaceholder}
          onChange={(event) => onNicknameChange(event.target.value)}
        />
      </section>

      <section className="panel">
        <h2>{esCL.home.createTitle}</h2>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(event) => setIsPublic(event.target.checked)}
          />
          <span>{esCL.home.publicRoom}</span>
        </label>
        <button type="button" className="primary" disabled={busy} onClick={() => onCreateRoom(isPublic)}>
          {esCL.actions.createRoom}
        </button>
      </section>

      <section className="panel">
        <h2>{esCL.home.joinTitle}</h2>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            onJoinRoom(code);
          }}
        >
          <label htmlFor="room-code">{esCL.home.codeLabel}</label>
          <input
            id="room-code"
            name="room-code"
            type="text"
            value={code}
            maxLength={16}
            autoCapitalize="characters"
            autoComplete="off"
            placeholder={esCL.home.codePlaceholder}
            onChange={(event) => setCode(event.target.value)}
          />
          <button type="submit" className="primary" disabled={busy}>
            {esCL.actions.join}
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>{esCL.home.publicRoomsTitle}</h2>
          <button type="button" className="secondary" disabled={roomsLoading} onClick={() => void refreshRooms()}>
            {esCL.actions.refresh}
          </button>
        </div>
        {roomsError && <p role="alert">{roomsError}</p>}
        {rooms === null && roomsError === null && <p>{esCL.status.loading}</p>}
        {rooms !== null && rooms.length === 0 && <p>{esCL.home.noRooms}</p>}
        {rooms !== null && rooms.length > 0 && (
          <ul className="room-list">
            {rooms.map((room) => (
              <li key={room.code} className="room-item">
                <div>
                  <strong>{room.code}</strong>
                  <span>{esCL.home.playersCount(room.players)}</span>
                </div>
                {room.joinable ? (
                  <button type="button" className="secondary" disabled={busy} onClick={() => onJoinRoom(room.code)}>
                    {esCL.actions.join}
                  </button>
                ) : (
                  <span className="tag">{esCL.home.notJoinable}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
