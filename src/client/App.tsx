import { useEffect, useRef, useState } from 'react';
import type {
  Action,
  BotLevel,
  ClientMessage,
  GameConfig,
  RoomInfo,
  ServerMessage,
} from '../shared/types.js';
import { createRoomCode } from './api.js';
import { GameScreen } from './GameScreen.js';
import { HomeScreen } from './HomeScreen.js';
import { esCL, errorMessage } from './i18n/es-CL.js';
import { clearSession, loadSession, saveSession, type SavedSession } from './session.js';
import { WaitingRoomScreen } from './WaitingRoomScreen.js';

type ViewMessage = Extract<ServerMessage, { type: 'view' }>;
type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface PendingJoin {
  code: string;
  nickname: string;
  hasToken: boolean;
}

const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_DELAY_MS = 1500;

function wsUrl(code: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/rooms/${encodeURIComponent(code)}/ws`;
}

export function App() {
  const [session, setSession] = useState<SavedSession | null>(() => loadSession());
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [viewMessage, setViewMessage] = useState<ViewMessage | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [nickname, setNickname] = useState(() => session?.nickname ?? '');

  const sessionRef = useRef<SavedSession | null>(session);
  const wsRef = useRef<WebSocket | null>(null);
  const pendingRef = useRef<PendingJoin | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef(0);

  function updateSession(next: SavedSession | null): void {
    sessionRef.current = next;
    setSession(next);
  }

  function clearReconnectTimer(): void {
    if (reconnectTimerRef.current !== null) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }

  function closeSocket(): void {
    const ws = wsRef.current;
    wsRef.current = null;
    if (!ws) return;
    ws.onopen = null;
    ws.onmessage = null;
    ws.onclose = null;
    ws.onerror = null;
    try {
      ws.close();
    } catch {
      // Socket is already closed.
    }
  }

  function handleServerError(code: string): void {
    const message = errorMessage(code);
    if (pendingRef.current) {
      const hadToken = pendingRef.current.hasToken;
      pendingRef.current = null;
      closeSocket();
      clearReconnectTimer();
      reconnectAttemptsRef.current = 0;
      if (hadToken) {
        clearSession();
        updateSession(null);
        setRoom(null);
        setViewMessage(null);
      }
      setStatus('idle');
      setError(message);
      return;
    }
    setError(message);
  }

  function connect(code: string, nicknameValue: string, firstMessage: ClientMessage, reconnecting: boolean): void {
    closeSocket();
    clearReconnectTimer();
    setStatus(reconnecting ? 'reconnecting' : 'connecting');
    setError(null);
    pendingRef.current = {
      code,
      nickname: nicknameValue,
      hasToken: firstMessage.type === 'joinRoom' && typeof firstMessage.token === 'string',
    };

    const ws = new WebSocket(wsUrl(code));
    wsRef.current = ws;

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      ws.send(JSON.stringify(firstMessage));
    };

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return;
      try {
        handleServerMessage(JSON.parse(String(event.data)) as ServerMessage);
      } catch {
        setError(esCL.errors.generic);
      }
    };

    ws.onerror = () => {
      // The close handler reports the failure and starts reconnection.
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      handleSocketClosed();
    };
  }

  function connectSaved(saved: SavedSession, reconnecting: boolean): void {
    connect(
      saved.code,
      saved.nickname,
      { type: 'joinRoom', code: saved.code, nickname: saved.nickname, token: saved.token },
      reconnecting,
    );
  }

  function scheduleReconnect(): void {
    const saved = sessionRef.current;
    if (!saved) {
      pendingRef.current = null;
      setStatus('idle');
      setError(esCL.errors.connection);
      return;
    }
    if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
      setStatus('disconnected');
      return;
    }
    reconnectAttemptsRef.current += 1;
    setStatus('reconnecting');
    clearReconnectTimer();
    reconnectTimerRef.current = setTimeout(() => {
      reconnectTimerRef.current = null;
      const current = sessionRef.current;
      if (current) connectSaved(current, true);
    }, RECONNECT_DELAY_MS);
  }

  function handleSocketClosed(): void {
    if (pendingRef.current && !pendingRef.current.hasToken) {
      pendingRef.current = null;
      setStatus('idle');
      setError(esCL.errors.connection);
      return;
    }
    pendingRef.current = null;
    if (sessionRef.current) {
      scheduleReconnect();
    } else {
      setStatus('idle');
      setError(esCL.errors.connection);
    }
  }

  function handleServerMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'joined': {
        const pending = pendingRef.current;
        const current = sessionRef.current;
        const code = pending?.code ?? current?.code;
        const nicknameValue = pending?.nickname ?? current?.nickname;
        if (!code || !nicknameValue) return;
        const next: SavedSession = {
          code,
          nickname: nicknameValue,
          token: message.token,
          playerId: message.playerId,
        };
        pendingRef.current = null;
        clearReconnectTimer();
        reconnectAttemptsRef.current = 0;
        saveSession(next);
        updateSession(next);
        setStatus('connected');
        setError(null);
        break;
      }
      case 'room':
        setRoom(message.room);
        setStatus('connected');
        setError(null);
        break;
      case 'view':
        setViewMessage(message);
        setStatus('connected');
        setError(null);
        break;
      case 'error':
        handleServerError(message.code);
        break;
    }
  }

  useEffect(() => {
    const saved = sessionRef.current;
    if (saved) connectSaved(saved, true);

    function reconnectOnActivity(): void {
      if (document.visibilityState === 'hidden') return;
      const current = sessionRef.current;
      if (!current) return;
      const ws = wsRef.current;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
      clearReconnectTimer();
      reconnectAttemptsRef.current = 0;
      setError(null);
      connectSaved(current, true);
    }

    window.addEventListener('online', reconnectOnActivity);
    document.addEventListener('visibilitychange', reconnectOnActivity);
    return () => {
      window.removeEventListener('online', reconnectOnActivity);
      document.removeEventListener('visibilitychange', reconnectOnActivity);
      clearReconnectTimer();
      closeSocket();
      pendingRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreateRoom(isPublic: boolean, config: GameConfig): Promise<void> {
    const clean = nickname.trim();
    if (!clean) {
      setError(esCL.validation.nicknameRequired);
      return;
    }
    setError(null);
    setStatus('connecting');
    try {
      const code = await createRoomCode();
      connect(code, clean, { type: 'createRoom', nickname: clean, isPublic, config }, false);
    } catch (error) {
      setStatus('idle');
      setError(
        error instanceof Error && error.message === 'rateLimited'
          ? esCL.errors.rateLimited
          : esCL.errors.connection,
      );
    }
  }

  function handleJoinRoom(codeInput: string): void {
    const cleanName = nickname.trim();
    const cleanCode = codeInput.trim().toUpperCase();
    if (!cleanName) {
      setError(esCL.validation.nicknameRequired);
      return;
    }
    if (!cleanCode) {
      setError(esCL.validation.codeRequired);
      return;
    }
    setError(null);
    connect(cleanCode, cleanName, { type: 'joinRoom', code: cleanCode, nickname: cleanName }, false);
  }

  function sendMessage(message: ClientMessage): void {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError(esCL.errors.connection);
      return;
    }
    ws.send(JSON.stringify(message));
  }

  function handleAddBot(level: BotLevel): void {
    setError(null);
    sendMessage({ type: 'addBot', level });
  }

  function handleRemoveBot(playerId: string): void {
    setError(null);
    sendMessage({ type: 'removeBot', playerId });
  }

  function handleStartGame(): void {
    setError(null);
    sendMessage({ type: 'startGame' });
  }

  function handleAction(action: Action): void {
    if (!viewMessage) return;
    setError(null);
    sendMessage({ type: 'action', action, version: viewMessage.view.version });
  }

  function handleContinue(): void {
    setError(null);
    sendMessage({ type: 'continue' });
  }

  function handleReplaceWithBot(playerId: string, level: BotLevel): void {
    setError(null);
    sendMessage({ type: 'addBot', level, replaces: playerId });
  }

  function retryConnection(): void {
    const saved = sessionRef.current;
    if (!saved) return;
    clearReconnectTimer();
    reconnectAttemptsRef.current = 0;
    setError(null);
    connectSaved(saved, true);
  }

  function leaveRoom(): void {
    if (viewMessage?.view.status === 'playing' && !window.confirm(esCL.game.leaveConfirm)) {
      return;
    }
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'leave' } satisfies ClientMessage));
      } catch {
        // Socket closed during leave.
      }
    }
    clearReconnectTimer();
    closeSocket();
    pendingRef.current = null;
    reconnectAttemptsRef.current = 0;
    clearSession();
    updateSession(null);
    setRoom(null);
    setViewMessage(null);
    setStatus('idle');
    setError(null);
  }

  const showConnectionBanner = session !== null && (status === 'reconnecting' || status === 'disconnected');

  return (
    <div className="app">
      <header className="app-header">
        <h1>{esCL.appTitle}</h1>
        {session && (
          <button type="button" className="secondary" onClick={leaveRoom}>
            {esCL.actions.leave}
          </button>
        )}
      </header>

      {showConnectionBanner && (
        <div className="banner banner-info" role="status">
          <span>{status === 'reconnecting' ? esCL.status.reconnecting : esCL.status.disconnected}</span>
          {status === 'disconnected' && (
            <button type="button" className="secondary" onClick={retryConnection}>
              {esCL.actions.retry}
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="banner banner-error" role="alert">
          {error}
        </div>
      )}

      {!session && (
        <HomeScreen
          nickname={nickname}
          onNicknameChange={setNickname}
          busy={status === 'connecting'}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
        />
      )}

      {session && room === null && status !== 'disconnected' && status !== 'reconnecting' && (
        <section className="panel">
          <p role="status">{esCL.status.connecting}</p>
        </section>
      )}

      {session && room !== null && viewMessage === null && (
        <WaitingRoomScreen
          room={room}
          playerId={session.playerId}
          connected={status === 'connected'}
          onAddBot={handleAddBot}
          onRemoveBot={handleRemoveBot}
          onStartGame={handleStartGame}
        />
      )}

      {session && room !== null && viewMessage !== null && (
        <GameScreen
          view={viewMessage.view}
          room={room}
          turnRemainingMs={viewMessage.turnRemainingMs}
          lastRound={viewMessage.lastRound}
          connected={status === 'connected'}
          onAction={handleAction}
          onContinue={handleContinue}
          onReplaceWithBot={handleReplaceWithBot}
        />
      )}
    </div>
  );
}
