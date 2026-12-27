import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { API_BASE, ChatScopeError, getDocument, getTerms, getTimeline, listDocuments, listPostings, signIn, streamChat, uploadDocument, decidePostingProposal, listPostingProposals } from './api';
import { loadSession, saveSession } from './lib/session';

type Call = { url: string; init?: RequestInit };
const store = new Map<string, string>();
const session = { token: 't0k', expires_at: '2999-01-01T00:00:00Z', role: 'advisor', display_name: 'Claire', households: [] };

function respondWith(body: unknown, status = 200): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url === `${API_BASE}/guests`) return Promise.resolve(new Response(JSON.stringify({ id: 'g1' }), { status: 200 }));
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
  return calls;
}
const headersOf = (calls: Call[], path: string) => new Headers(calls.find((c) => c.url === `${API_BASE}${path}`)?.init?.headers);

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('sends no auth header on document reads when signed out', async () => {
  const calls = respondWith([]);
  await listDocuments();
  expect([...headersOf(calls, '/documents').keys()]).toEqual([]);
});
it('sends the bearer on the document list and detail when signed in', async () => {
  saveSession(session);
  const calls = respondWith({});
  await listDocuments();
  await getDocument('d1');
  expect(headersOf(calls, '/documents').get('Authorization')).toBe('Bearer t0k');
  expect(headersOf(calls, '/documents/d1').get('Authorization')).toBe('Bearer t0k');
});
it('sends bearer and guest id together on terms and timeline', async () => {
  saveSession(session);
  const calls = respondWith({});
  await getTerms('d1');
  await getTimeline('d1');
  for (const path of ['/documents/d1/terms', '/documents/d1/timeline']) {
    expect(headersOf(calls, path).get('Authorization')).toBe('Bearer t0k');
    expect(headersOf(calls, path).get('X-Guest-Id')).toBe('g1');
  }
});
it('signs in with a handle and stores the returned session', async () => {
  const calls = respondWith(session, 201);
  await signIn('advisor_a');
  const call = calls.find((c) => c.url === `${API_BASE}/session`);
  expect(call?.init?.method).toBe('POST');
  expect(JSON.parse(String(call?.init?.body))).toEqual({ handle: 'advisor_a' });
  expect(loadSession()).toEqual(session);
});
it('drops the stored session on a 401 from a read', async () => {
  saveSession(session);
  respondWith({ detail: 'Sign-in required or invalid.' }, 401);
  await expect(listDocuments()).rejects.toThrow('Sign-in required');
  expect(loadSession()).toBeNull();
});
it('drops the stored session on a 401 from chat', async () => {
  saveSession(session);
  respondWith({ detail: 'Sign-in required or invalid.' }, 401);
  await expect(streamChat('s1', 'hi', () => undefined)).rejects.toThrow('Sign-in required');
  expect(loadSession()).toBeNull();
});
it('sends household_id only when one is selected', async () => {
  const calls = respondWith({ detail: 'stop' }, 500);
  await streamChat('s1', 'hi', () => undefined, { householdId: 'h1' }).catch(() => undefined);
  await streamChat('s1', 'hi', () => undefined).catch(() => undefined);
  const bodies = calls.filter((c) => c.url === `${API_BASE}/chat`).map((c) => JSON.parse(String(c.init?.body)));
  expect(bodies).toEqual([{ session_id: 's1', message: 'hi', household_id: 'h1' }, { session_id: 's1', message: 'hi' }]);
});
it('types a 409 binding mismatch as rebind', async () => {
  respondWith({ type: '/problems/session-binding-mismatch', detail: 'bound elsewhere' }, 409);
  const error = await streamChat('s1', 'hi', () => undefined).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ChatScopeError);
  expect((error as ChatScopeError).kind).toBe('rebind');
});
it('types a 404 with a household selected as household-gone', async () => {
  respondWith({ detail: 'not found' }, 404);
  const error = await streamChat('s1', 'hi', () => undefined, { householdId: 'h1' }).catch((e: unknown) => e);
  expect((error as ChatScopeError).kind).toBe('household-gone');
});
it('leaves a 404 without a household as a plain error', async () => {
  respondWith({ detail: 'not found' }, 404);
  const error = await streamChat('s1', 'hi', () => undefined).catch((e: unknown) => e);
  expect(error).not.toBeInstanceOf(ChatScopeError);
});
it('sends the bearer on the postings list and on document upload when signed in (N27)', async () => {
  saveSession(session);
  const calls = respondWith({ items: [], next_cursor: null, document_id: 'd1' });
  await listPostings();
  await uploadDocument(new File(['x'], 'a.pdf', { type: 'application/pdf' }));
  const postings = calls.find((c) => c.url.startsWith(`${API_BASE}/postings`));
  expect(new Headers(postings?.init?.headers).get('Authorization')).toBe('Bearer t0k');
  expect(headersOf(calls, '/documents').get('Authorization')).toBe('Bearer t0k');
  expect(headersOf(calls, '/documents').has('Content-Type')).toBe(false); // the browser sets the multipart boundary
});
it('reads a 202 from the reversal route as a held proposal (N29)', async () => {
  saveSession(session);
  respondWith({ proposal_id: 'p1', proposed_by: 'Claire' }, 202);
  const { reversePosting } = await import('./api');
  expect(await reversePosting('x1')).toEqual({ proposal_id: 'p1', proposed_by: 'Claire' });
});
it('lists and decides posting proposals with the bearer (N29)', async () => {
  saveSession(session);
  const calls = respondWith([]);
  await listPostingProposals();
  await decidePostingProposal('p1', 'approved');
  expect(headersOf(calls, '/posting-proposals').get('Authorization')).toBe('Bearer t0k');
  const decision = calls.find((c) => c.url === `${API_BASE}/posting-proposals/p1/decision`);
  expect(new Headers(decision?.init?.headers).get('Authorization')).toBe('Bearer t0k');
  expect(JSON.parse(String(decision?.init?.body))).toEqual({ decision: 'approved', reason: null });
});
