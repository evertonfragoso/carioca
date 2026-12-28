import { describe, expect, it } from 'vitest';
import { errorMessage, esCL } from '../../../src/client/i18n/es-CL.js';

describe('es-CL', () => {
  it('has a non-empty player-facing message for every error', () => {
    for (const message of Object.values(esCL.errors)) {
      expect(message.trim().length).toBeGreaterThan(0);
    }
  });

  it('falls back to the generic message for unknown error codes', () => {
    expect(errorMessage('somethingNew')).toBe(esCL.errors.generic);
  });
});
