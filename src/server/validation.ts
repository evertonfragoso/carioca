import type { Action, ClientMessage, GameConfig, NewCombo } from '../shared/index.js';

export const MAX_CLIENT_MESSAGE_BYTES = 4096;

const MAX_TOKEN_LENGTH = 128;
const MAX_CODE_LENGTH = 32;
const MAX_NICKNAME_LENGTH = 64;
const MAX_ID_LENGTH = 64;
const MAX_CARDS = 13;
const MAX_COMBOS = 4;

type ObjectValue = Record<string, unknown>;

function isObject(value: unknown): value is ObjectValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: ObjectValue, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isBoundedString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.length <= maxLength;
}

function isRole(value: unknown): value is 'low' | 'high' {
  return value === 'low' || value === 'high';
}

function isRank(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 13;
}

function isCardIds(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_CARDS &&
    value.every((id) => isBoundedString(id, MAX_ID_LENGTH))
  );
}

function isNewCombo(value: unknown): value is NewCombo {
  if (!isObject(value) || !isCardIds(value.cardIds)) return false;
  if (value.kind === 'set') return hasOnlyKeys(value, ['kind', 'cardIds']);
  if (value.kind === 'straight') {
    return hasOnlyKeys(value, ['kind', 'cardIds', 'start']) && isRank(value.start);
  }
  return false;
}

function isAction(value: unknown): value is Action {
  if (!isObject(value)) return false;
  switch (value.type) {
    case 'draw':
      return (
        hasOnlyKeys(value, ['type', 'source']) &&
        (value.source === 'pile' || value.source === 'discard')
      );
    case 'goDown':
      return (
        hasOnlyKeys(value, ['type', 'combos']) &&
        Array.isArray(value.combos) &&
        value.combos.length <= MAX_COMBOS &&
        value.combos.every(isNewCombo)
      );
    case 'addCards':
      return (
        hasOnlyKeys(value, ['type', 'comboId', 'cardIds', 'end']) &&
        isBoundedString(value.comboId, MAX_ID_LENGTH) &&
        isCardIds(value.cardIds) &&
        isRole(value.end)
      );
    case 'replaceJoker':
      return (
        hasOnlyKeys(value, ['type', 'comboId', 'cardId', 'end']) &&
        isBoundedString(value.comboId, MAX_ID_LENGTH) &&
        isBoundedString(value.cardId, MAX_ID_LENGTH) &&
        isRole(value.end)
      );
    case 'discard':
      return (
        hasOnlyKeys(value, ['type', 'cardId']) && isBoundedString(value.cardId, MAX_ID_LENGTH)
      );
    default:
      return false;
  }
}

function isConfig(value: unknown): value is GameConfig {
  if (!isObject(value) || !hasOnlyKeys(value, ['preset', 'wrap', 'turnLimitSeconds'])) {
    return false;
  }
  if (value.preset !== 'fast' && value.preset !== 'normal' && value.preset !== 'long') return false;
  if (typeof value.wrap !== 'boolean') return false;
  return (
    value.turnLimitSeconds === null ||
    (typeof value.turnLimitSeconds === 'number' &&
      Number.isFinite(value.turnLimitSeconds) &&
      value.turnLimitSeconds > 0)
  );
}

export function isClientMessage(value: unknown): value is ClientMessage {
  if (!isObject(value) || typeof value.type !== 'string') return false;
  switch (value.type) {
    case 'createRoom':
      return (
        hasOnlyKeys(value, ['type', 'nickname', 'isPublic', 'config']) &&
        isBoundedString(value.nickname, MAX_NICKNAME_LENGTH) &&
        typeof value.isPublic === 'boolean' &&
        isConfig(value.config)
      );
    case 'joinRoom':
      return (
        hasOnlyKeys(value, ['type', 'code', 'nickname', 'token']) &&
        isBoundedString(value.code, MAX_CODE_LENGTH) &&
        isBoundedString(value.nickname, MAX_NICKNAME_LENGTH) &&
        (value.token === undefined || isBoundedString(value.token, MAX_TOKEN_LENGTH))
      );
    case 'continue':
    case 'leave':
    case 'startGame':
      return hasOnlyKeys(value, ['type']);
    case 'removeBot':
      return (
        hasOnlyKeys(value, ['type', 'playerId']) &&
        isBoundedString(value.playerId, MAX_ID_LENGTH)
      );
    case 'addBot':
      return (
        hasOnlyKeys(value, ['type', 'level', 'replaces']) &&
        (value.level === 'easy' || value.level === 'medium' || value.level === 'hard') &&
        (value.replaces === undefined || isBoundedString(value.replaces, MAX_ID_LENGTH))
      );
    case 'action':
      return (
        hasOnlyKeys(value, ['type', 'action', 'version']) &&
        isAction(value.action) &&
        typeof value.version === 'number' &&
        Number.isSafeInteger(value.version) &&
        value.version >= 0
      );
    default:
      return false;
  }
}

export function parseClientMessage(raw: string): ClientMessage | null {
  if (new TextEncoder().encode(raw).byteLength > MAX_CLIENT_MESSAGE_BYTES) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return isClientMessage(value) ? value : null;
  } catch {
    return null;
  }
}
