import { useEffect, useState } from 'react';
import type { GameConfig, Preset, RoomList } from '../shared/types.js';
import { listPublicRooms } from './api.js';
import { esCL } from './i18n/es-CL.js';

interface HomeScreenProps {
  nickname: string;
  onNicknameChange: (nickname: string) => void;
  busy: boolean;
  onCreateRoom: (isPublic: boolean, config: GameConfig) => void;
  onJoinRoom: (code: string) => void;
}

export function HomeScreen({ nickname, onNicknameChange, busy, onCreateRoom, onJoinRoom }: HomeScreenProps) {
  const [isPublic, setIsPublic] = useState(false);
  const [preset, setPreset] = useState<Preset>('fast');
  const [wrap, setWrap] = useState(false);
  const [turnLimitOn, setTurnLimitOn] = useState(false);
  const [turnLimitSeconds, setTurnLimitSeconds] = useState('60');
  const [configError, setConfigError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [rooms, setRooms] = useState<RoomList['rooms'] | null>(null);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);

  function handleCreate(): void {
    let limit: number | null = null;
    if (turnLimitOn) {
      const parsed = Number(turnLimitSeconds);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        setConfigError(esCL.validation.turnLimitSeconds);
        return;
      }
      limit = parsed;
    }
    setConfigError(null);
    onCreateRoom(isPublic, { preset, wrap, turnLimitSeconds: limit });
  }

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

    let cancelled = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const liveUrl = `${protocol}//${window.location.host}/rooms/live`;

    const connectLive = () => {
      if (cancelled) return;
      const ws = new WebSocket(liveUrl);
      socket = ws;

      ws.onmessage = (event) => {
        if (cancelled || socket !== ws) return;
        try {
          const body = JSON.parse(String(event.data)) as Partial<RoomList>;
          if (Array.isArray(body.rooms)) {
            setRooms(body.rooms);
            setRoomsError(null);
          }
        } catch {
          // Ignore malformed live room list frames.
        }
      };

      ws.onerror = () => {
        // Reconnect is scheduled on close.
      };

      ws.onclose = () => {
        if (socket === ws) socket = null;
        if (cancelled) return;
        reconnectTimer = setTimeout(connectLive, 1500);
      };
    };

    connectLive();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      if (socket) {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        try {
          socket.close();
        } catch {
          // Socket already closed.
        }
        socket = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="screens home-screen">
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
        <div className="stack">
          <label htmlFor="room-preset">{esCL.home.presetLabel}</label>
          <select
            id="room-preset"
            value={preset}
            onChange={(event) => setPreset(event.target.value as Preset)}
          >
            <option value="fast">{esCL.presets.fast}</option>
            <option value="normal">{esCL.presets.normal}</option>
            <option value="long">{esCL.presets.long}</option>
          </select>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(event) => setIsPublic(event.target.checked)}
            />
            <span>{esCL.home.publicRoom}</span>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={wrap}
              onChange={(event) => setWrap(event.target.checked)}
            />
            <span>{esCL.home.wrapOption}</span>
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={turnLimitOn}
              onChange={(event) => setTurnLimitOn(event.target.checked)}
            />
            <span>{esCL.home.turnLimitOption}</span>
          </label>
          {turnLimitOn && (
            <>
              <label htmlFor="turn-limit-seconds">{esCL.home.turnLimitSecondsLabel}</label>
              <input
                id="turn-limit-seconds"
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={turnLimitSeconds}
                onChange={(event) => setTurnLimitSeconds(event.target.value)}
              />
            </>
          )}
          {configError && <p role="alert">{configError}</p>}
          <button type="button" className="primary" disabled={busy} onClick={handleCreate}>
            {esCL.actions.createRoom}
          </button>
        </div>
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
