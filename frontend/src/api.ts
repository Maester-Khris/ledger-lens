import { authHeaders, clearSession, saveSession, type UserSession } from './lib/session';
// VITE_API_BASE is the deployed API origin (set in Vercel, baked in at build time); unset means the local Vite /api proxy.
export function normalizeApiBase(raw: string | undefined): string {
  return (raw ?? '/api').replace(/\/+$/, '');
}
export const API_BASE: string = normalizeApiBase(import.meta.env.VITE_API_BASE);
export const LANGFUSE_URL: string | undefined = import.meta.env.VITE_LANGFUSE_URL;

export type DocumentStatus = 'processing' | 'ready' | 'failed';

export interface DocumentEvent {
  stage: string;
  at: string;
  detail: Record<string, unknown>;
}

export interface DocumentSummary {
  id: string;
  document_key: string;
  title: string;
  source_url: string | null;
  version: number;
  version_id: string;
  page_count: number;
  byte_size: number;
  file_sha256: string;
  uploaded_at: string;
  element_count: number;
  status: DocumentStatus;
  status_note: string | null;
  description: string | null;
  events: DocumentEvent[];
}

export interface ElementPreview {
  ordinal: number;
  kind: string;
  section_path: string[];
  page_start: number;
  page_end: number;
  text: string;
}

export interface DocumentDetail extends DocumentSummary {
  preview: ElementPreview[];
}

export interface Citation {
  id: string;
  kind: 'element' | 'tool' | 'system';
  document_id?: string;
  document_title?: string;
  version?: number;
  page?: number;
  section?: string;
  quote?: string;
  file_url?: string;
  tool?: string;
  source?: string;
  detail?: string;
}

export interface UnvalidatedDto {
  document_id: string;
  title: string;
  fields: { path: string; label: string; reason: string | null }[];
}

export type ChatEvent =
  | { type: 'progress'; data: { step: string } }
  | { type: 'answer' | 'refused' | 'clarify'; data: { text: string; citations: Citation[]; turn_id: string; scope?: TurnScope } }
  | { type: 'error'; data: { text: string } }
  | { type: 'unvalidated'; data: UnvalidatedDto };

const GUEST_KEY = 'ledgerlens.guest';
let guestPromise: Promise<string> | null = null;

function storedGuest(): string | null {
  try { return localStorage.getItem(GUEST_KEY); } catch { return null; }
}

function storeGuest(id: string): void {
  try { localStorage.setItem(GUEST_KEY, id); } catch { /* storage blocked: the id lives for this tab only */ }
}

/** Registers once per page load; the server replaces an id it no longer knows (e.g. after a DB reset). */
export function guestId(): Promise<string> {
  guestPromise ??= (async () => {
    const known = storedGuest();
    const response = await fetch(`${API_BASE}/guests`, { method: 'POST', headers: known ? { 'X-Guest-Id': known } : {} });
    const { id } = await json<{ id: string }>(response);
    storeGuest(id);
    return id;
  })();
  return guestPromise;
}

export async function guestHeaders(): Promise<Record<string, string>> {
  try { return { 'X-Guest-Id': await guestId(), ...authHeaders() }; } catch { return { ...authHeaders() }; }
}

/** GET with the guest header: in the public demo the API merges this guest's own decisions into the answer. */
async function getWithGuest<T>(url: string): Promise<T> {
  return fetch(url, { headers: await guestHeaders() }).then((r) => json<T>(r));
}

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) {
    if (response.status === 401) clearSession();
    const problem = (await response.json().catch(() => ({}))) as { detail?: string };
    throw new Error(problem.detail ?? `Request failed (${response.status})`);
  }
  return (await response.json()) as T;
}

export function listDocuments(): Promise<DocumentSummary[]> {
  return fetch(`${API_BASE}/documents`, { headers: authHeaders() }).then((r) => json<DocumentSummary[]>(r));
}

export function getDocument(id: string): Promise<DocumentDetail> {
  return fetch(`${API_BASE}/documents/${id}`, { headers: authHeaders() }).then((r) => json<DocumentDetail>(r));
}

export function documentKeyFromName(name: string): string {
  const slug = name.toLowerCase().replace(/\.pdf$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return (slug || 'document').slice(0, 64);
}

export function uploadDocument(file: File): Promise<{ document_id: string }> {
  const form = new FormData();
  form.append('file', file);
  form.append('document_key', documentKeyFromName(file.name));
  form.append('title', file.name);
  return fetch(`${API_BASE}/documents`, { method: 'POST', headers: authHeaders(), body: form }).then((r) => json<{ document_id: string }>(r));
}

export interface StreamChatOptions { documentId?: string; householdId?: string }

export interface TurnScope { mode: 'household' | 'wide'; household_id: string | null; household_name: string | null }

// Busy is the server shedding load, so the caller may retry; every other failure is final.
export class BusyError extends Error {
  readonly retryAfterSeconds: number;
  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.name = 'BusyError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ChatScopeError extends Error {
  readonly kind: 'rebind' | 'household-gone';
  constructor(message: string, kind: 'rebind' | 'household-gone') {
    super(message);
    this.name = 'ChatScopeError';
    this.kind = kind;
  }
}

export async function streamChat(
  sessionId: string, message: string, onEvent: (event: ChatEvent) => void, options: StreamChatOptions = {},
): Promise<void> {
  const t0 = performance.now();
  const response = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await guestHeaders()) },
    body: JSON.stringify({ session_id: sessionId, message, document_id: options.documentId, ...(options.householdId ? { household_id: options.householdId } : {}) }),
  });
  if (!response.ok || !response.body) {
    // problem+json detail when the API sends one (e.g. the public demo's 429 "try again in N seconds")
    const problem = (await response.json().catch(() => null)) as { type?: string; detail?: string; retry_after?: unknown } | null;
    const detail = problem?.detail ?? `Chat failed (${response.status})`;
    if (response.status === 401) clearSession();
    if (response.status === 409 && problem?.type === '/problems/session-binding-mismatch') {
      throw new ChatScopeError(detail, 'rebind');
    }
    if (response.status === 404 && options.householdId) {
      throw new ChatScopeError(detail, 'household-gone');
    }
    if (response.status === 503 && problem?.type === '/problems/busy') {
      const header = Number(response.headers.get('Retry-After'));
      const retryAfterSeconds = Number.isFinite(header) && header > 0
        ? header
        : typeof problem.retry_after === 'number' ? problem.retry_after : 3;
      throw new BusyError(detail, retryAfterSeconds);
    }
    throw new Error(detail);
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let t1: number | undefined;
  let turnId: string | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (value && t1 === undefined) t1 = performance.now();
    if (done) break;
    buffer += value;
    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      const fields = Object.fromEntries(block.split('\n').map((line) => [line.slice(0, line.indexOf(': ')), line.slice(line.indexOf(': ') + 2)]));
      if (fields.event && fields.data) {
        const parsedData = JSON.parse(fields.data);
        if ('turn_id' in parsedData) turnId = parsedData.turn_id;
        onEvent({ type: fields.event, data: parsedData } as ChatEvent);
      }
      boundary = buffer.indexOf('\n\n');
    }
  }
  if (turnId && t1 !== undefined) void sendTiming(turnId, Math.round(t1 - t0));
}

export type FeedbackRating = 'up' | 'down';

/** One row per call: a thumb, then optionally the same thumb with a comment. The latest row is the guest's feedback. */
export async function sendFeedback(turnId: string, rating: FeedbackRating, comment?: string): Promise<{ id: string }> {
  const response = await fetch(`${API_BASE}/chat/turns/${turnId}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await guestHeaders()) },
    body: JSON.stringify(comment ? { rating, comment } : { rating }),
  });
  return json<{ id: string }>(response);
}

/** Fire-and-forget: a lost timing row is acceptable, a visible error for the guest is not. */
export async function sendTiming(turnId: string, ttfbMs: number): Promise<void> {
  try {
    await fetch(`${API_BASE}/chat/turns/${turnId}/timing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await guestHeaders()) },
      body: JSON.stringify({ ttfb_ms: ttfbMs }),
    });
  } catch {
    // ignored on purpose: see the comment above
  }
}

export function fileUrl(citation: Citation): string | undefined {
  return citation.file_url ? `${API_BASE}${citation.file_url}` : undefined;
}

export type PostingSourceDto = 'api' | 'fee_run' | 'ai_tool' | 'stress_test';

export interface EntryDto {
  id: string;
  account_id: string;
  account_name: string;
  currency: string;
  direction: 'debit' | 'credit';
  amount: number;
}

export interface PostingDto {
  id: string;
  idempotency_key: string;
  description: string | null;
  effective_at: string;
  created_at: string;
  source: PostingSourceDto;
  reverses_posting_id: string | null;
  reversed_by_posting_id: string | null;
  entries: EntryDto[];
}

export interface PostingPage {
  items: PostingDto[];
  next_cursor: string | null;
}

export interface ProposedEntryDto {
  account_id: string;
  account_name: string;
  currency: string;
  direction: 'debit' | 'credit';
  amount: number;
}

export interface ToolDecisionDto {
  invocation_id: string;
  decision: 'approved' | 'rejected';
  decided_by: string;
  reason: string | null;
  decided_at: string;
  posting_id: string | null;
  recorded: boolean;
}

/** 202 from the decision route: the first of two approvals is recorded and nothing is posted yet. */
export interface AwaitingSecondApprovalDto {
  invocation_id: string;
  awaiting_second_approval: true;
  first_approved_by: string;
}

export interface ToolInvocationDto {
  first_approved_by?: string | null;
  id: string;
  session_id: string;
  trace_id: string | null;
  created_at: string;
  tool_name: string;
  tool_version: string;
  model_provider: string;
  model_id: string;
  prompt_version: string;
  temperature: string;
  input: Record<string, unknown>;
  result_amount_minor: number | null;
  result_currency: string | null;
  citation: Record<string, unknown> | null;
  proposed_entries: ProposedEntryDto[] | null;
  approval_required: boolean;
  decision: ToolDecisionDto | null;
  /** Proposals only: the contract and the clauses behind the amount (empty / null otherwise). */
  document_title: string | null;
  document_version: number | null;
  sources: ApprovalSourceDto[];
}

export interface ApprovalSourceDto {
  element_id: string;
  page: number;
  section: string;
  quote: string;
}

export type ReviewDecision = 'confirmed' | 'corrected' | 'rejected';

export interface VerificationDto {
  layer: 'ocr_local' | 'vision' | string;
  verifier: string;
  read_value: unknown;      // the second reading; a fee table is a list of { band_text, rate_text }
  outcome: 'disagree' | 'unreadable' | 'error' | string;
  detail: string | null;    // e.g. "band 2: rate 85 vs 80 bps", or a provider error
  crop_url: string;         // relative, e.g. "/reviews/<run>/crops/fee_tiers"; prefix API_BASE to load it
}

export interface ReviewItemDto {
  run_id: string;
  field_path: string;
  value: unknown;
  quote: string;
  grounded: boolean;
  validator_errors: string[];
  page_grade: string;
  document_id: string;
  document_title: string;
  version: number;
  page: number | null;
  field_class: 'A' | 'B' | 'C' | string;
  verification: VerificationDto | null;
}

export interface ReviewSubmission {
  run_id: string;
  field_path: string;
  decision: ReviewDecision;
  corrected_value: unknown;
  reason: string | null;
}

export interface ListPostingsOptions {
  source?: PostingSourceDto;
  includeStress?: boolean;
  limit?: number;
  cursor?: string;
}

export interface ListInvocationsOptions {
  pending?: boolean;
  postingId?: string;
  limit?: number;
  sessionId?: string;
}

function withQuery(path: string, params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) search.set(key, String(value));
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

async function postJson(url: string, body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await guestHeaders()), ...headers },
    body: JSON.stringify(body),
  });
}

export function listPostings(options: ListPostingsOptions = {}): Promise<PostingPage> {
  const url = withQuery(`${API_BASE}/postings`, {
    source: options.source,
    include_stress: options.includeStress,
    limit: options.limit,
    cursor: options.cursor,
  });
  return fetch(url, { headers: authHeaders() }).then((r) => json<PostingPage>(r));
}

// The key is derived from the posting, so a double click or a retry replays the same reversal.
// Over the maker-checker threshold the API answers 202 and holds the reversal for a second billing_ops user (N29).
export interface PostingHeldDto { proposal_id: string; proposed_by: string }

export function reversePosting(postingId: string): Promise<PostingDto | PostingHeldDto> {
  return postJson(`${API_BASE}/postings/${postingId}/reversal`, {}, { 'Idempotency-Key': `reverse:${postingId}` }).then((r) =>
    json<PostingHeldDto | PostingDto>(r), // 202 carries a PostingHeldDto
  );
}

export interface PostingProposalDto {
  id: string; kind: 'posting' | 'reversal'; amount_minor: number; proposed_by: string; created_at: string;
  status: 'pending' | 'approved' | 'rejected'; decided_by: string | null; decided_at: string | null;
  reason: string | null; posting_id: string | null;
}

export function listPostingProposals(): Promise<PostingProposalDto[]> {
  return fetch(`${API_BASE}/posting-proposals`, { headers: authHeaders() }).then((r) => json<PostingProposalDto[]>(r));
}

export function decidePostingProposal(proposalId: string, decision: 'approved' | 'rejected', reason?: string): Promise<{ proposal_id: string; decision: string; decided_by: string; posting_id: string | null }> {
  return postJson(`${API_BASE}/posting-proposals/${proposalId}/decision`, { decision, reason: reason ?? null }).then((r) =>
    json<{ proposal_id: string; decision: string; decided_by: string; posting_id: string | null }>(r),
  );
}

export function listToolInvocations(options: ListInvocationsOptions = {}): Promise<ToolInvocationDto[]> {
  const url = withQuery(`${API_BASE}/tool-invocations`, {
    pending: options.pending,
    posting_id: options.postingId,
    limit: options.limit,
    session_id: options.sessionId,
  });
  return getWithGuest<ToolInvocationDto[]>(url);
}

export function decideToolInvocation(
  invocationId: string,
  decision: 'approved' | 'rejected',
  reason?: string,
): Promise<ToolDecisionDto | AwaitingSecondApprovalDto> {
  return postJson(`${API_BASE}/tool-invocations/${invocationId}/decision`, { decision, reason: reason ?? null }).then((r) =>
    json<ToolDecisionDto | AwaitingSecondApprovalDto>(r),
  );
}

export function listReviews(): Promise<ReviewItemDto[]> {
  return getWithGuest<ReviewItemDto[]>(`${API_BASE}/reviews`);
}

export function submitReview(input: ReviewSubmission): Promise<void> {
  return postJson(`${API_BASE}/reviews`, input).then((r) => json<unknown>(r)).then(() => undefined);
}

export function checkHealth(): Promise<boolean> {
  return fetch(`${API_BASE}/health`)
    .then((r) => r.ok)
    .catch(() => false);
}

export function documentPageUrl(documentId: string, version: number, page: number | null): string {
  const url = `${API_BASE}/documents/${documentId}/versions/${version}/file`;
  return page === null ? url : `${url}#page=${page}`;
}

export function cropUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export type EvalDto = {
  config_hash: string;
  chat_model: string;
  cases: number;
  numbers_ok: number;
  refusal_ok: number;
  citation_hit: number;
};
export type ConfigDto = {
  chat_model: string;
  extraction_model: string;
  embedding_model: string;
  embedding_dimensions: number;
  parser: string;
  pii: string;
  vector_store: string;
  retrieval: { search_candidates: number; min_dense_similarity: number };
  eval_config_hash: string;
  demo_mode: boolean;
};
export type StatsDto = {
  documents: { total: number; indexed: number; processing: number; failed: number; indexed_chunks: number };
  reviews_pending: number;
  approvals_pending: number;
  last_ingestion_at: string | null;
  chat: { turns_7d: number; latency_p50_ms: number | null; latency_p95_ms: number | null };
  eval: EvalDto | null;
  confidence_drop_rate: number | null;
  generated_at: string;
};

export async function getStats(): Promise<StatsDto> {
  return getWithGuest<StatsDto>(`${API_BASE}/stats`);
}

let cachedConfig: Promise<ConfigDto> | null = null;
export function getConfig(): Promise<ConfigDto> {
  if (cachedConfig === null) {
    cachedConfig = fetch(`${API_BASE}/config`).then((r) => json<ConfigDto>(r)).catch((err) => {
      cachedConfig = null;
      throw err;
    });
  }
  return cachedConfig;
}

export type FieldStatus = 'accepted' | 'confirmed' | 'corrected' | 'rejected' | 'needs_review';

export interface TermFieldDto {
  path: string; label: string; group: string; value: unknown;
  status: FieldStatus; reason: string | null; page: number | null; quote: string;
}

export interface TermsDto {
  document_id: string; title: string; version: number;
  extraction: { run_id: string; extracted_at: string; fields: TermFieldDto[] } | null;
  household: { id: string; name: string } | null;
  billing_schedule: { version: number; method: string; tiers: { up_to_minor: number | null; rate_bps: string }[]; valid_from: string | null } | null;
  coming_soon: string[];
}

export function getTerms(documentId: string): Promise<TermsDto> {
  return getWithGuest<TermsDto>(`${API_BASE}/documents/${documentId}/terms`);
}

export interface TimelineItemDto {
  at: string;
  kind: 'ingested' | 'extracted' | 'reviewed' | 'ai_proposed' | 'decided' | 'posted';
  title: string;
  detail: { entries?: { account: string; direction: 'debit' | 'credit'; amount_minor: number; currency: string }[]; recorded?: boolean } & Record<string, unknown>;
  links: { ledger?: string };
}

export function getTimeline(documentId: string): Promise<TimelineItemDto[]> {
  return getWithGuest<TimelineItemDto[]>(`${API_BASE}/documents/${documentId}/timeline`);
}

export async function signIn(handle: string): Promise<void> {
  const response = await fetch(`${API_BASE}/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ handle }),
  });
  const sessionData = await json<UserSession>(response);
  saveSession(sessionData);
}
