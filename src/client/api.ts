import type { RoomList } from '../shared/types.js';

export async function createRoomCode(): Promise<string> {
  const response = await fetch('/rooms', { method: 'POST' });
  if (response.status === 429) throw new Error('rateLimited');
  if (!response.ok) throw new Error('createRoomFailed');
  const body = (await response.json()) as { code?: unknown };
  if (typeof body.code !== 'string' || body.code.length === 0) throw new Error('createRoomFailed');
  return body.code;
}

export async function listPublicRooms(): Promise<RoomList['rooms']> {
  const response = await fetch('/rooms');
  if (!response.ok) throw new Error('listRoomsFailed');
  const body = (await response.json()) as Partial<RoomList>;
  if (!Array.isArray(body.rooms)) throw new Error('listRoomsFailed');
  return body.rooms;
}
