export interface SavedSession {
  code: string;
  nickname: string;
  token: string;
  playerId: string;
}

const STORAGE_KEY = 'carioca.session';

export function loadSession(): SavedSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<SavedSession>;
    if (
      typeof value.code !== 'string' ||
      value.code.length === 0 ||
      typeof value.nickname !== 'string' ||
      value.nickname.length === 0 ||
      typeof value.token !== 'string' ||
      value.token.length === 0 ||
      typeof value.playerId !== 'string' ||
      value.playerId.length === 0
    ) {
      return null;
    }
    return {
      code: value.code,
      nickname: value.nickname,
      token: value.token,
      playerId: value.playerId,
    };
  } catch {
    return null;
  }
}

export function saveSession(session: SavedSession): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage can be unavailable; the room still works for this tab.
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable.
  }
}
