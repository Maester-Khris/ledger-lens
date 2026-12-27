import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openDocumentFile } from './documentFile';
import { saveSession } from './session';

const store = new Map<string, string>();
const session = { token: 't0k', expires_at: '2999-01-01T00:00:00Z', role: 'advisor', display_name: 'Claire', households: [] };
const tab = { location: { href: '' }, close: vi.fn() };
const event = { preventDefault: vi.fn() };
let calls: { url: string; init?: RequestInit }[] = [];
let status = 200;

beforeEach(() => {
  store.clear(); calls = []; status = 200; tab.location.href = ''; tab.close.mockClear(); event.preventDefault.mockClear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal('window', { open: vi.fn(() => tab) });
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(new Response('%PDF', { status }));
  });
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:abc');
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('leaves the link alone for guests', async () => {
  await openDocumentFile('/api/documents/d1/versions/1/file#page=3', event);
  expect(event.preventDefault).not.toHaveBeenCalled();
  expect(calls).toEqual([]);
});
it('opens the tab synchronously, fetches with the bearer and keeps the page anchor', async () => {
  saveSession(session);
  const pending = openDocumentFile('/api/documents/d1/versions/1/file#page=3', event);
  expect(event.preventDefault).toHaveBeenCalled();
  expect(window.open).toHaveBeenCalledTimes(1); // before any await, or popup blockers eat it
  await pending;
  expect(calls[0].url).toBe('/api/documents/d1/versions/1/file');
  expect(new Headers(calls[0].init?.headers).get('Authorization')).toBe('Bearer t0k');
  expect(tab.location.href).toBe('blob:abc#page=3');
});
it('works without a page anchor', async () => {
  saveSession(session);
  await openDocumentFile('/api/documents/d1/versions/1/file', event);
  expect(tab.location.href).toBe('blob:abc');
});
it('closes the tab when the file cannot be loaded', async () => {
  saveSession(session);
  status = 404;
  await openDocumentFile('/api/documents/d1/versions/1/file', event);
  expect(tab.close).toHaveBeenCalled();
  expect(tab.location.href).toBe('');
});
