/**
 * Seeded corpus and ledger history for the original five screens: twelve documents (with extracted terms and a
 * per-step ingestion record), 40+ postings, decided and pending AI proposals, and five extraction anomalies.
 * Amounts come from `lib/calc` so the history agrees with what the calculators would say. Everything is synthetic.
 */
import type {
  DocumentDetail, DocumentEvent, ElementPreview, EntryDto, PostingDto, ReviewItemDto, TermFieldDto, TermsDto, TimelineItemDto, ToolInvocationDto,
} from '../../api';
import {
  cliffFeeCents, daysInQuarter, marginalFeeCents, prorateRefundCents, quarterlyFromAnnualCents, type Tier,
} from '../../lib/calc';
import { usd } from '../recompute';
import { contract as calloway, ortegaContract, vanceContract } from '../seed/core-min';
import type { Contract } from '../types';
import { NEW_CONTRACTS, SPECS, docId, type ContractSpec } from './synthetic';

// ---- helpers ---------------------------------------------------------------------------------------------------

function fakeSha(seed: string): string {
  let h = 0x811c9dc5;
  let out = '';
  for (let i = 0; i < 8; i += 1) {
    for (const ch of `${seed}:${i}`) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
    out += h.toString(16).padStart(8, '0');
  }
  return out;
}

const addSeconds = (iso: string, s: number): string => new Date(Date.parse(iso) + s * 1000).toISOString().replace('.000Z', 'Z');
const M = 100_000_000;

function annualFee(aum: number, tiers: Tier[], method: 'marginal' | 'cliff'): number {
  return method === 'cliff' ? cliffFeeCents(aum, tiers) : marginalFeeCents(aum, tiers);
}
const quarterlyFee = (aum: number, tiers: Tier[], method: 'marginal' | 'cliff'): number => quarterlyFromAnnualCents(annualFee(aum, tiers, method));

// ---- the three workflow contracts, described the way the generated ones are ----------------------------------

const STD_TIERS: Tier[] = [
  { floorCents: 0, capCents: 1 * M, rateBps: 100 },
  { floorCents: 1 * M, capCents: null, rateBps: 70 },
];

interface DocInfo {
  docId: string;
  contract: Contract;
  tiers: Tier[];
  method: 'marginal' | 'cliff';
  billing: 'arrears' | 'advance';
  feeParaId: string;
  feePage: number;
  termParaId: string;
  termPage: number;
  lawParaId?: string;
  uploadedAt: string;
  description: string;
  household?: { id: string; name: string };
  reviewField?: { path: string; reason: string };
  aumCents: number;
}

const BASE_UPLOAD = '2026-08-02T10:00:00Z';

const INFOS: DocInfo[] = [
  {
    docId: 'doc-calloway', contract: calloway, tiers: STD_TIERS, method: 'marginal', billing: 'arrears', feeParaId: 'p2-fees', feePage: 2, termParaId: 'p3-term', termPage: 3,
    uploadedAt: BASE_UPLOAD, description: 'Marginal brackets, 1.00% then 0.70%, billed in arrears', household: { id: 'hh-calloway', name: 'Calloway Household' },
    reviewField: { path: 'fee_schedule.method', reason: 'Confidence 82 is below the 90 threshold; the bracket wording is held for a person.' }, aumCents: 2.4 * M,
  },
  {
    docId: 'doc-vance', contract: vanceContract, tiers: [{ floorCents: 0, capCents: null, rateBps: 100 }], method: 'marginal', billing: 'advance', feeParaId: 'pv-fees', feePage: 1,
    termParaId: 'p-term-refund', termPage: 1, uploadedAt: '2026-08-03T09:30:00Z', description: 'Prepaid quarterly fee, pro rata refund on actual calendar days', aumCents: 4.8 * M,
  },
  {
    docId: 'doc-ortega-hh', contract: ortegaContract, tiers: STD_TIERS, method: 'marginal', billing: 'arrears', feeParaId: 'p-hh-tiers', feePage: 1, termParaId: 'p-hh-tiers', termPage: 1,
    uploadedAt: '2026-08-04T14:10:00Z', description: 'Household aggregation across three accounts, marginal brackets', household: { id: 'hh-ortega', name: 'Ortega Household' },
    reviewField: { path: 'fee_schedule.method', reason: 'Confidence 79 is below the 90 threshold; the aggregation wording is held for a person.' }, aumCents: 3 * M,
  },
  ...SPECS.map((s: ContractSpec, i): DocInfo => {
    const c = NEW_CONTRACTS[i];
    return {
      docId: docId(s.n), contract: c, tiers: s.tiers, method: s.method, billing: s.billing, feeParaId: 'p2-fees', feePage: 2, termParaId: 'p3-term', termPage: 3, lawParaId: 'p3-law',
      uploadedAt: addSeconds('2026-08-05T09:00:00Z', i * 86_400 * 3 + i * 1_700),
      description: `${s.method === 'cliff' ? 'Cliff rate' : s.tiers.length === 1 ? 'Flat rate' : 'Marginal brackets'}, ${s.tiers.map((t) => `${(t.rateBps / 100).toFixed(2)}%`).join(' / ')}, billed ${s.billing === 'advance' ? 'in advance' : 'in arrears'}${s.household ? ', householded' : ''}`,
      household: s.household ? { id: `hh-${s.n}`, name: s.client } : undefined,
      reviewField: s.n === 7 ? { path: 'fee_schedule.aggregation_start', reason: 'The link date for the second account is missing from the agreement; confirm against the CRM record.' } : undefined,
      aumCents: s.aumCents,
    };
  }),
];

export const CONTRACTS_ALL: Contract[] = INFOS.map((i) => i.contract);

// ---- documents, terms, timelines -------------------------------------------------------------------------------

function previewOf(c: Contract): ElementPreview[] {
  const out: ElementPreview[] = [];
  let ordinal = 0;
  for (const page of c.pages) {
    for (const p of page.paragraphs) {
      out.push({ ordinal: ordinal += 1, kind: 'clause', section_path: [p.heading ?? p.id], page_start: page.number, page_end: page.number, text: p.text });
    }
  }
  return out;
}

/** Per-step durations, back to back: each event follows the previous one by that stage's own running time. */
function eventsFor(index: number, uploadedAt: string): DocumentEvent[] {
  const parse = 6.2 + (index % 5) * 1.7;
  const extract = 11.4 + (index % 4) * 2.3;
  const verify = 2.1 + (index % 3) * 0.6;
  const idx = 1.4 + (index % 2) * 0.5;
  let t = uploadedAt;
  const step = (stage: string, seconds: number): DocumentEvent => {
    t = addSeconds(t, Math.round(seconds * 10) / 10);
    return { stage, at: t, detail: {} };
  };
  return [{ stage: 'stored', at: uploadedAt, detail: {} }, step('parsed', parse), step('extracted', extract), step('verified', verify), step('indexed', idx)];
}

function bandText(t: Tier, i: number, total: number): string {
  if (total === 1) return 'All assets';
  if (i === 0) return `First ${usd(t.capCents as number).replace('.00', '')}`;
  return t.capCents === null ? `Above ${usd(t.floorCents).replace('.00', '')}` : `${usd(t.floorCents).replace('.00', '')} to ${usd(t.capCents).replace('.00', '')}`;
}

function fieldsFor(info: DocInfo): TermFieldDto[] {
  const c = info.contract;
  const find = (id: string) => c.pages.flatMap((p) => p.paragraphs.map((x) => ({ ...x, page: p.number }))).find((x) => x.id === id);
  const fee = find(info.feeParaId);
  const term = find(info.termParaId);
  const law = info.lawParaId ? find(info.lawParaId) : undefined;
  const services = c.pages[0].paragraphs[0];
  const f = (path: string, label: string, group: string, value: unknown, page: number | null, quote: string, status: TermFieldDto['status'] = 'accepted', reason: string | null = null): TermFieldDto => ({
    path, label, group, value, status, reason, page, quote,
  });
  const review = info.reviewField;
  const out: TermFieldDto[] = [
    f('parties.client', 'Client', 'parties', c.client, 1, services.text),
    f('parties.advisor', 'Advisor', 'parties', c.advisor, 1, services.text),
    f('fee_schedule.method', 'Bracket method', 'fee_schedule', info.method, info.feePage, fee?.text ?? '',
      review?.path === 'fee_schedule.method' ? 'needs_review' : 'accepted', review?.path === 'fee_schedule.method' ? review.reason : null),
    ...info.tiers.map((t, i) => f(`fee_schedule.tiers.${i}`, `Bracket ${i + 1}`, 'fee_schedule', { band_text: bandText(t, i, info.tiers.length), rate_text: `${(t.rateBps / 100).toFixed(2)}%` }, info.feePage, fee?.text ?? '')),
    f('billing_terms.timing', 'Billing timing', 'billing_terms', info.billing === 'advance' ? 'In advance, quarterly' : 'In arrears, quarterly', info.feePage, fee?.text ?? ''),
    f('term_and_law.termination', 'Termination', 'term_and_law', term?.text.split('. ')[0] ?? '', info.termPage, term?.text ?? ''),
  ];
  if (law) out.push(f('term_and_law.governing_law', 'Governing law', 'term_and_law', law.text.replace('This Agreement is governed by the laws of the ', '').replace(/\.$/, ''), 3, law.text));
  if (info.household) {
    out.push(f('other.household', 'Householding', 'other', info.household.name, info.feePage, find('p2-household')?.text ?? find('p-hh-tiers')?.text ?? fee?.text ?? '',
      review?.path === 'fee_schedule.aggregation_start' ? 'needs_review' : 'accepted', review?.path === 'fee_schedule.aggregation_start' ? review.reason : null));
  }
  return out;
}

function termsFor(info: DocInfo, title: string): TermsDto {
  return {
    document_id: info.docId, title, version: 1,
    extraction: { run_id: `run-${info.docId}`, extracted_at: addSeconds(info.uploadedAt, 20), fields: fieldsFor(info) },
    household: info.household ?? null,
    billing_schedule: {
      version: 1, method: info.method, valid_from: info.contract.effectiveDate,
      tiers: info.tiers.map((t) => ({ up_to_minor: t.capCents, rate_bps: String(t.rateBps) })),
    },
    coming_soon: ['fee_schedule_history', 'exceptions'],
  };
}

function timelineFor(info: DocInfo): TimelineItemDto[] {
  const base: TimelineItemDto[] = [
    { at: info.uploadedAt, kind: 'ingested', title: `Ingested ${info.contract.title}`, detail: {}, links: {} },
    { at: addSeconds(info.uploadedAt, 20), kind: 'extracted', title: `Extracted ${fieldsFor(info).length} fee terms`, detail: {}, links: {} },
  ];
  if (info.reviewField) {
    base.push({ at: addSeconds(info.uploadedAt, 3_400), kind: 'reviewed', title: 'One field held for a person', detail: {}, links: {} });
  }
  if (info.docId === 'doc-calloway') {
    base.push(
      { at: '2026-08-14T14:41:00Z', kind: 'ai_proposed', title: 'AI proposed a $420.00 correction to the Q2 fee', detail: {}, links: {} },
      { at: '2026-08-14T14:58:00Z', kind: 'decided', title: 'Approved by Ines Park', detail: { recorded: true }, links: {} },
      {
        at: '2026-08-14T15:00:00Z', kind: 'posted', title: 'Posted the Q2 correction to the ledger',
        detail: {
          recorded: true,
          entries: [
            { account: 'Advisory Fee Revenue', direction: 'debit', amount_minor: 42_000, currency: 'USD' },
            { account: 'Client Fees Receivable', direction: 'credit', amount_minor: 42_000, currency: 'USD' },
          ],
        },
        links: { ledger: '/ledger?posting=post-hist-0001' },
      },
      { at: '2026-11-18T09:12:00Z', kind: 'ai_proposed', title: 'AI proposed a $420.00 correction to the Q3 fee', detail: {}, links: {} },
    );
  }
  return base;
}

export const DOCUMENTS: DocumentDetail[] = INFOS.map((info, i) => ({
  id: info.docId, document_key: info.contract.id, title: info.contract.title, source_url: null, version: 1, version_id: `docv-${info.docId}-1`,
  page_count: info.contract.pages.length, byte_size: 150_000 + (i * 37_113) % 90_000, file_sha256: fakeSha(info.docId),
  uploaded_at: info.uploadedAt, element_count: previewOf(info.contract).length, status: 'ready', status_note: null, description: info.description,
  events: eventsFor(i, info.uploadedAt), preview: previewOf(info.contract),
}));

export const TERMS: Record<string, TermsDto> = Object.fromEntries(INFOS.map((info) => [info.docId, termsFor(info, info.contract.title)]));
export const TIMELINES: Record<string, TimelineItemDto[]> = Object.fromEntries(INFOS.map((info) => [info.docId, timelineFor(info)]));
export const docIdForContract = (cid: string): string => INFOS.find((i) => i.contract.id === cid)?.docId ?? cid;

// ---- ledger history --------------------------------------------------------------------------------------------

const entry = (id: string, accountId: string, name: string, direction: 'debit' | 'credit', amount: number): EntryDto => ({
  id, account_id: accountId, account_name: name, currency: 'USD', direction, amount,
});
const REVENUE = ['acct-fee-revenue', 'Advisory Fee Revenue'] as const;
const RECEIVABLE = ['acct-fees-receivable', 'Client Fees Receivable'] as const;
const REFUNDS = ['acct-refunds-payable', 'Client Refunds Payable'] as const;
const CASH = ['acct-operating-cash', 'Operating Cash'] as const;

function posting(id: string, key: string, description: string, at: string, source: PostingDto['source'], debit: readonly [string, string], credit: readonly [string, string], cents: number): PostingDto {
  return {
    id, idempotency_key: key, description, effective_at: at, created_at: at, source, reverses_posting_id: null, reversed_by_posting_id: null,
    entries: [entry(`${id}-d`, debit[0], debit[1], 'debit', cents), entry(`${id}-c`, credit[0], credit[1], 'credit', cents)],
  };
}

const RUNS: { q: string; label: string; at: string; factor: number }[] = [
  { q: '2026q1', label: 'Q1 2026', at: '2026-04-06T13:00:00Z', factor: 0.96 },
  { q: '2026q2', label: 'Q2 2026', at: '2026-07-07T13:00:00Z', factor: 0.99 },
  { q: '2026q3', label: 'Q3 2026', at: '2026-10-06T13:00:00Z', factor: 1 },
];

function feeRunCents(info: DocInfo, q: string, factor: number): number {
  if (info.docId === 'doc-calloway') return q === '2026q1' ? quarterlyFee(Math.round(info.aumCents * factor), info.tiers, info.method) : 600_000; // billed flat 1.00%
  if (info.docId === 'doc-ortega-hh') return 712_500; // each account billed on its own
  if (info.docId === 'doc-vance') return 1_200_000; // prepaid
  return quarterlyFee(Math.round(info.aumCents * factor), info.tiers, info.method);
}

const clientOf = (info: DocInfo): string => info.contract.client;

function feeRunPostings(): PostingDto[] {
  const out: PostingDto[] = [];
  for (const run of RUNS) {
    INFOS.forEach((info, i) => {
      const cents = feeRunCents(info, run.q, run.factor);
      const id = `post-run-${run.q}-${String(i + 1).padStart(2, '0')}`;
      out.push(posting(id, `fee-run:${run.q}:${info.contract.id}`, `${run.label} advisory fee run - ${clientOf(info)}`, addSeconds(run.at, i * 41), 'fee_run', RECEIVABLE, REVENUE, cents));
    });
  }
  return out;
}

interface Correction {
  n: number; // spec number
  label: string;
  cents: number;
  at: string; // proposed
  decidedAfterS: number;
  reversed: boolean;
  kind: 'wf1' | 'wf2' | 'wf3';
}

function specOf(n: number): ContractSpec {
  return SPECS.find((s) => s.n === n) as ContractSpec;
}

/** Quarterly overbilling when the wrong method was applied, using the calculators for both sides. */
function methodGap(n: number, billedMethod: 'marginal' | 'cliff'): number {
  const s = specOf(n);
  return quarterlyFee(s.aumCents, s.tiers, billedMethod) - quarterlyFee(s.aumCents, s.tiers, s.method);
}
function flatGap(n: number, flatBps: number): number {
  const s = specOf(n);
  return quarterlyFromAnnualCents(marginalFeeCents(s.aumCents, [{ floorCents: 0, capCents: null, rateBps: flatBps }])) - quarterlyFee(s.aumCents, s.tiers, s.method);
}
function householdRebate(parts: number[], tiers: Tier[]): number {
  const total = parts.reduce((a, b) => a + b, 0);
  const separate = parts.reduce((a, p) => a + quarterlyFee(p, tiers, 'marginal'), 0);
  return separate - quarterlyFee(total, tiers, 'marginal');
}
const REYES_PARTS = [1.3 * M, 0.6 * M, 0.3 * M].map(Math.round);

const CORRECTIONS: Correction[] = [
  { n: 3, label: 'Q2 fee correction - Okafor Retirement Plan (cliff rate, not marginal)', cents: methodGap(3, 'marginal'), at: '2026-08-21T10:12:00Z', decidedAfterS: 140, reversed: false, kind: 'wf1' },
  { n: 9, label: 'Q2 fee correction - Abernathy Estate (cliff rate, not marginal)', cents: methodGap(9, 'marginal'), at: '2026-08-28T15:03:00Z', decidedAfterS: 95, reversed: false, kind: 'wf1' },
  { n: 1, label: 'Q2 fee correction - Hartwell Family Trust (flat 1.00% billed)', cents: flatGap(1, 100), at: '2026-09-09T09:40:00Z', decidedAfterS: 210, reversed: true, kind: 'wf1' },
  { n: 5, label: 'Q2 fee correction - Pemberton Foundation (flat 0.80% billed)', cents: flatGap(5, 80), at: '2026-09-17T13:25:00Z', decidedAfterS: 380, reversed: false, kind: 'wf1' },
  {
    n: 2, label: 'Termination refund - Delgado Household (actual days, not 30/360)',
    cents: prorateRefundCents(quarterlyFee(specOf(2).aumCents, specOf(2).tiers, 'marginal'), 52, daysInQuarter(2026, 3)) - prorateRefundCents(quarterlyFee(specOf(2).aumCents, specOf(2).tiers, 'marginal'), 51, daysInQuarter(2026, 3)),
    at: '2026-10-02T11:50:00Z', decidedAfterS: 64, reversed: false, kind: 'wf2',
  },
  { n: 6, label: 'Q3 household rebate - Reyes Household (three accounts)', cents: householdRebate(REYES_PARTS, STD_TIERS), at: '2026-10-19T16:30:00Z', decidedAfterS: 175, reversed: true, kind: 'wf3' },
  { n: 8, label: 'Q3 fee correction - Nakamura Family LP (rate keyed as 0.95%)', cents: flatGap(8, 95), at: '2026-11-06T10:05:00Z', decidedAfterS: 118, reversed: false, kind: 'wf1' },
];

const TOOL = { tool_name: 'compare_contract_to_billing', tool_version: '1.4.0', model_provider: 'simulated', model_id: 'chat-sim-1', prompt_version: 'p-2026-08', temperature: '0' };

function invocation(over: Partial<ToolInvocationDto> & Pick<ToolInvocationDto, 'id' | 'created_at'>): ToolInvocationDto {
  return {
    session_id: 'ses_seed01', trace_id: null, ...TOOL, input: {}, result_amount_minor: null, result_currency: 'USD', citation: null, proposed_entries: null,
    approval_required: true, decision: null, document_title: null, document_version: 1, sources: [], ...over,
  };
}

function sourcesOf(info: DocInfo): ToolInvocationDto['sources'] {
  const p = info.contract.pages.flatMap((pg) => pg.paragraphs.map((x) => ({ ...x, page: pg.number }))).find((x) => x.id === info.feeParaId);
  return p ? [{ element_id: `${info.docId}:${p.id}`, page: p.page, section: p.heading ?? '', quote: p.text }] : [];
}

const infoOfSpec = (n: number): DocInfo => INFOS.find((i) => i.docId === docId(n)) as DocInfo;

function proposedEntriesFor(kind: Correction['kind'], cents: number): ToolInvocationDto['proposed_entries'] {
  const credit = kind === 'wf2' ? REFUNDS : RECEIVABLE;
  return [
    { account_id: REVENUE[0], account_name: REVENUE[1], currency: 'USD', direction: 'debit', amount: cents },
    { account_id: credit[0], account_name: credit[1], currency: 'USD', direction: 'credit', amount: cents },
  ];
}

function correctionPostings(): { postings: PostingDto[]; invocations: ToolInvocationDto[] } {
  const postings: PostingDto[] = [];
  const invocations: ToolInvocationDto[] = [];
  CORRECTIONS.forEach((c, i) => {
    const info = infoOfSpec(c.n);
    const invId = `inv-hist-${String(i + 1).padStart(2, '0')}`;
    const postId = `post-hist-${String(i + 2).padStart(4, '0')}`;
    const decidedAt = addSeconds(c.at, c.decidedAfterS);
    const credit = c.kind === 'wf2' ? REFUNDS : RECEIVABLE;
    const p = posting(postId, `invocation:${invId}`, `${c.label} (approved)`, decidedAt, 'ai_tool', REVENUE, credit, c.cents);
    const revId = `rev-${postId}`;
    if (c.reversed) p.reversed_by_posting_id = revId;
    postings.push(p);
    if (c.reversed) {
      const at = addSeconds(decidedAt, 86_400 * 2 + 3_600);
      postings.push({
        ...p, id: revId, idempotency_key: `reverse:${postId}`, description: `Reversal of ${p.description}`, created_at: at, effective_at: at,
        reverses_posting_id: postId, reversed_by_posting_id: null,
        entries: p.entries.map((e) => ({ ...e, id: `rev-${e.id}`, direction: e.direction === 'debit' ? 'credit' : 'debit' })),
      });
    }
    invocations.push(invocation({
      id: invId, created_at: c.at, input: { document_id: info.docId, as_of: '2026-Q3' }, result_amount_minor: c.cents, proposed_entries: proposedEntriesFor(c.kind, c.cents),
      document_title: info.contract.title, sources: sourcesOf(info),
      decision: { invocation_id: invId, decision: 'approved', decided_by: 'Ines Park', reason: null, decided_at: decidedAt, posting_id: postId, recorded: true },
    }));
  });
  return { postings, invocations };
}

function apiPostings(): PostingDto[] {
  return [
    posting('post-api-0001', 'api:opening-2026q1', 'Opening receivable balance load - Q1 2026', '2026-04-01T08:00:00Z', 'api', RECEIVABLE, REVENUE, 4_218_300),
    posting('post-api-0002', 'api:custodian-recon-2026-07', 'Custodian valuation reconciliation, July 2026', '2026-07-31T17:20:00Z', 'api', RECEIVABLE, REVENUE, 18_450),
    posting('post-api-0003', 'api:writeoff-2026-09', 'Small balance write-off - Delgado Household', '2026-09-30T16:00:00Z', 'api', REVENUE, RECEIVABLE, 1_275),
    posting('post-api-0004', 'api:payment-2026-10', 'Client payments applied, October batch', '2026-10-28T12:30:00Z', 'api', CASH, RECEIVABLE, 3_864_500),
  ];
}

export function buildLedgerHistory(): { postings: PostingDto[]; invocations: ToolInvocationDto[] } {
  const { postings, invocations } = correctionPostings();
  const all = [...feeRunPostings(), ...postings, ...apiPostings()];
  all.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { postings: all, invocations };
}

// ---- pending AI proposals (the chat screen shows these for approval) -----------------------------------------

export function pendingInvocations(): ToolInvocationDto[] {
  const nak = infoOfSpec(8);
  const lind = infoOfSpec(4);
  const oka = infoOfSpec(3);
  const lindRebate = householdRebate([1.2 * M, 0.7 * M].map(Math.round), STD_TIERS);
  const rows: { id: string; info: DocInfo; cents: number; at: string; kind: Correction['kind']; as: string }[] = [
    { id: 'inv-pend-01', info: nak, cents: flatGap(8, 95), at: '2026-11-19T10:20:00Z', kind: 'wf1', as: '2026-Q3' },
    { id: 'inv-pend-02', info: lind, cents: lindRebate, at: '2026-11-19T15:45:00Z', kind: 'wf3', as: '2026-Q3' },
    { id: 'inv-pend-03', info: oka, cents: methodGap(3, 'marginal'), at: '2026-11-20T08:55:00Z', kind: 'wf1', as: '2026-Q3' },
  ];
  return rows.map((r) => invocation({
    id: r.id, created_at: r.at, input: { document_id: r.info.docId, as_of: r.as }, result_amount_minor: r.cents, proposed_entries: proposedEntriesFor(r.kind, r.cents),
    document_title: r.info.contract.title, sources: sourcesOf(r.info),
  }));
}

// ---- five extraction anomalies (no crop images in the static build) ------------------------------------------

export function anomalies(): ReviewItemDto[] {
  const mk = (n: number, field: string, value: unknown, quote: string, errs: string[], grade: string, detail: string, read: unknown, outcome: string): ReviewItemDto => {
    const info = infoOfSpec(n);
    return {
      run_id: `run-${info.docId}`, field_path: field, value, quote, grounded: errs.length === 0, validator_errors: errs, page_grade: grade,
      document_id: info.docId, document_title: info.contract.title, version: 1, page: 2, field_class: 'A',
      verification: { layer: 'ocr_local', verifier: 'ocr-reread-sim', read_value: read, outcome, detail, crop_url: '' },
    };
  };
  const band = (b: string, r: string) => ({ band_text: b, rate_text: r });
  return [
    mk(1, 'fee_schedule.tiers.1', band('Above $1,500,000', '0.75%'), 'applied to the portion of assets within each bracket', [], 'B', 'band 2: rate 75 vs 70 bps', [band('Above $1,500,000', '0.70%')], 'disagree'),
    mk(3, 'fee_schedule.method', 'cliff', 'applies to all assets, not only the portion in that bracket', ['method not stated in a single sentence'], 'A', 'second reading unavailable', null, 'unreadable'),
    mk(5, 'fee_schedule.tiers.2', band('Above $15,000,000', '0.45%'), '0.45% on assets above $15,000,000', [], 'C', 'band 3: rate 45 vs 48 bps', [band('Above $15,000,000', '0.48%')], 'disagree'),
    mk(7, 'fee_schedule.aggregation_start', 'next quarter', 'Effective Date of Aggregation', ['no date in the quoted span'], 'B', 'second reading agrees, no date present', null, 'error'),
    mk(8, 'billing_terms.timing', 'in advance', 'billed quarterly in advance', [], 'B', 'timing: advance vs arrears', 'arrears', 'disagree'),
  ];
}
