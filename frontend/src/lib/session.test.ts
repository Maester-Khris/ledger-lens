import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { authHeaders, clearSession, loadSession, saveSession, type UserSession } from './session';

const store = new Map<string, string>();
const session: UserSession = {
  token: 't0k', expires_at: '2030-01-01T00:00:00Z', role: 'advisor', display_name: 'Claire Moreau',
  households: [{ id: 'h1', name: 'Tremblay' }],
};
const before = new Date('2029-12-31T00:00:00Z').getTime();
const after = new Date('2030-01-02T00:00:00Z').getTime();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('has no session and no auth header until one is saved', () => {
  expect(loadSession(before)).toBeNull();
  expect(authHeaders(before)).toEqual({});
});
it('round-trips a saved session and builds the bearer header', () => {
  saveSession(session);
  expect(loadSession(before)).toEqual(session);
  expect(authHeaders(before)).toEqual({ Authorization: 'Bearer t0k' });
});
it('drops an expired session from storage', () => {
  saveSession(session);
  expect(loadSession(after)).toBeNull();
  expect(store.size).toBe(0);
});
it('drops malformed or wrongly shaped data', () => {
  for (const raw of ['{oops', 'null', '{"token":1}', JSON.stringify({ ...session, expires_at: 'not a date' }), JSON.stringify({ ...session, households: 'x' })]) {
    store.set('ledgerlens.session', raw);
    expect(loadSession(before)).toBeNull();
    expect(store.size).toBe(0);
  }
});
it('clears on demand', () => {
  saveSession(session);
  clearSession();
  expect(loadSession(before)).toBeNull();
});
it('behaves as signed out when storage is blocked', () => {
  const blocked = () => { throw new Error('blocked'); };
  vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
  expect(() => saveSession(session)).not.toThrow();
  expect(() => clearSession()).not.toThrow();
  expect(loadSession(before)).toBeNull();
});
