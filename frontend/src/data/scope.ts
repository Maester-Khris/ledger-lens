/**
 * One source of truth for "whose data is this" (client and household scoping, build brief S1-S6).
 * Every client record resolves to a household; firm-level items (templates, policies) belong to no household;
 * documents with no known owner are "unassigned" and feed no proposal or client-mode chat answer.
 * Households are the clients of the twelve seeded agreements. Each proposal's household is its CONTRACT's client
 * (six proposals used to carry other client names; the seed now matches the contract). Money is integer cents.
 */
import type { PostingDto } from '../api';
import type { Proposal, State } from './types';

export type RoleId = 'advisor' | 'billing' | 'compliance';
export interface Role { id: RoleId; label: string; firmWide: boolean; blurb: string }
export interface Account { id: string; name: string; aumCents: number }
export interface BillingUnit { id: string; name: string; type: 'household' | 'group' | 'entity'; note?: string }
export interface FeeScheduleRef { id: string; name: string }
export interface Household {
  id: string; name: string; shortName: string; contractId: string; docId: string;
  members: string[]; accounts: Account[]; billableAssetsCents: number;
  feeSchedule: FeeScheduleRef; billingUnit: BillingUnit; inAdvisorBook: boolean;
}

export const ROLES: Role[] = [
  { id: 'advisor', label: 'Advisor', firmWide: false, blurb: 'Sees the households assigned to them.' },
  { id: 'billing', label: 'Billing', firmWide: true, blurb: 'Firm-wide role for fee audits and refund batches.' },
  { id: 'compliance', label: 'Compliance', firmWide: true, blurb: 'Firm-wide role for reviews and exam requests.' },
];

/** Firm-level fee schedule templates: a template is assigned to a billing unit, it is not client data. */
const FS = {
  marginal: { id: 'fs-marginal', name: 'Marginal tiers (firm template)' },
  cliff: { id: 'fs-cliff', name: 'Cliff tiers (firm template)' },
  flat: { id: 'fs-flat', name: 'Flat rate (firm template)' },
};

const M = 100_000_000; // $1,000,000 in cents
type Seed = Omit<Household, 'billableAssetsCents' | 'billingUnit' | 'shortName'> & { billingUnit?: Omit<BillingUnit, 'id'> };
const SEEDS: Seed[] = [
  { id: 'calloway', name: 'Calloway Household', contractId: 'ctr-calloway', docId: 'doc-calloway', members: ['Alan Calloway', 'Rosa Calloway'],
    accounts: [{ id: 'calloway-joint', name: 'Calloway Joint', aumCents: 1.5 * M }, { id: 'calloway-ira', name: 'Calloway IRA', aumCents: 0.9 * M }], feeSchedule: FS.marginal, inAdvisorBook: true },
  { id: 'vance', name: 'Vance Family Trust', contractId: 'ctr-vance', docId: 'doc-vance', members: ['Eleanor Vance (grantor)', 'Vance Family Trust (trustee)'],
    accounts: [{ id: 'vance-trust', name: 'Vance Family Trust', aumCents: 4.8 * M }], feeSchedule: FS.flat, inAdvisorBook: false,
    billingUnit: { name: 'Vance Trust billing group', type: 'group', note: 'Billed as its own group, separate from the Vance household brokerage accounts.' } },
  { id: 'ortega', name: 'Ortega Household', contractId: 'ctr-ortega-hh', docId: 'doc-ortega-hh', members: ['Marta Ortega', 'Luis Ortega'],
    accounts: [{ id: 'ortega-joint', name: 'Ortega Joint', aumCents: 1.5 * M }, { id: 'ortega-ira', name: 'Ortega IRA', aumCents: 0.9 * M }, { id: 'ortega-trust', name: 'Ortega Trust', aumCents: 0.6 * M }], feeSchedule: FS.marginal, inAdvisorBook: true },
  { id: 'hartwell', name: 'Hartwell Family Trust', contractId: 'ctr-doc-01', docId: 'doc-01', members: ['Hartwell Family Trust (trustee)'],
    accounts: [{ id: 'hartwell-trust', name: 'Hartwell Family Trust', aumCents: 1.8 * M }], feeSchedule: FS.marginal, inAdvisorBook: true },
  { id: 'delgado', name: 'Delgado Household', contractId: 'ctr-doc-02', docId: 'doc-02', members: ['Inés Delgado'],
    accounts: [{ id: 'delgado-brokerage', name: 'Delgado Brokerage', aumCents: 2.0 * M }], feeSchedule: FS.flat, inAdvisorBook: false },
  { id: 'okafor', name: 'Okafor Retirement Plan', contractId: 'ctr-doc-03', docId: 'doc-03', members: ['Okafor Retirement Plan (plan sponsor)'],
    accounts: [{ id: 'okafor-plan', name: 'Okafor Retirement Plan', aumCents: 0.64 * M }], feeSchedule: FS.cliff, inAdvisorBook: false,
    billingUnit: { name: 'Okafor plan (legal entity)', type: 'entity' } },
  { id: 'lindqvist', name: 'Lindqvist Household', contractId: 'ctr-doc-04', docId: 'doc-04', members: ['Anders Lindqvist', 'Sofia Lindqvist'],
    accounts: [{ id: 'lindqvist-joint', name: 'Lindqvist Joint', aumCents: 1.1 * M }, { id: 'lindqvist-ira', name: 'Lindqvist IRA', aumCents: 0.8 * M }], feeSchedule: FS.marginal, inAdvisorBook: true },
  { id: 'pemberton', name: 'Pemberton Foundation', contractId: 'ctr-doc-05', docId: 'doc-05', members: ['Pemberton Foundation (board treasurer)'],
    accounts: [{ id: 'pemberton-operating', name: 'Pemberton Operating', aumCents: 2.2 * M }, { id: 'pemberton-reserve', name: 'Pemberton Reserve', aumCents: 1.0 * M }, { id: 'pemberton-endowment', name: 'Pemberton Endowment', aumCents: 0.4 * M }], feeSchedule: FS.marginal, inAdvisorBook: false,
    billingUnit: { name: 'Pemberton Foundation (legal entity)', type: 'entity' } },
  { id: 'reyes', name: 'Reyes Household', contractId: 'ctr-doc-06', docId: 'doc-06', members: ['Camila Reyes', 'Diego Reyes'],
    accounts: [{ id: 'reyes-joint', name: 'Reyes Joint', aumCents: 1.3 * M }, { id: 'reyes-roth', name: 'Reyes Roth IRA', aumCents: 0.7 * M }], feeSchedule: FS.marginal, inAdvisorBook: false },
  { id: 'whitfield', name: 'Whitfield Household', contractId: 'ctr-doc-07', docId: 'doc-07', members: ['Grace Whitfield', 'Owen Whitfield'],
    accounts: [{ id: 'whitfield-joint', name: 'Whitfield Joint', aumCents: 0.53 * M }, { id: 'whitfield-ira', name: 'Whitfield IRA', aumCents: 0.4 * M }], feeSchedule: FS.marginal, inAdvisorBook: false },
  { id: 'nakamura', name: 'Nakamura Family LP', contractId: 'ctr-doc-08', docId: 'doc-08', members: ['Nakamura Family LP (general partner)'],
    accounts: [{ id: 'nakamura-lp', name: 'Nakamura Family LP', aumCents: 4.4 * M }], feeSchedule: FS.flat, inAdvisorBook: false,
    billingUnit: { name: 'Nakamura Family LP (legal entity)', type: 'entity' } },
  { id: 'abernathy', name: 'Abernathy Estate', contractId: 'ctr-doc-09', docId: 'doc-09', members: ['Abernathy Estate (executor)'],
    accounts: [{ id: 'abernathy-estate', name: 'Abernathy Estate', aumCents: 2.6 * M }], feeSchedule: FS.cliff, inAdvisorBook: false,
    billingUnit: { name: 'Abernathy Estate (legal entity)', type: 'entity' } },
];

export const HOUSEHOLDS: Household[] = SEEDS.map((s) => ({
  ...s,
  shortName: s.name.split(' ')[0],
  accounts: s.accounts.map((a) => ({ ...a, aumCents: Math.round(a.aumCents) })),
  billableAssetsCents: s.accounts.reduce((n, a) => n + Math.round(a.aumCents), 0),
  billingUnit: { id: `bu-${s.id}`, ...(s.billingUnit ?? { name: `${s.name} billing`, type: 'household' as const }) },
}));
export const householdById = (id: string | null | undefined): Household | undefined => HOUSEHOLDS.find((h) => h.id === id);

/** Households a role may see. Retrieval and lists are filtered by this BEFORE anything is ranked or counted. */
export function visibleHouseholdIds(role: RoleId): string[] {
  return ROLES.find((r) => r.id === role)!.firmWide ? HOUSEHOLDS.map((h) => h.id) : HOUSEHOLDS.filter((h) => h.inAdvisorBook).map((h) => h.id);
}
export function entitlementLine(role: RoleId): string {
  const r = ROLES.find((x) => x.id === role)!;
  return r.firmWide ? `${r.label} · all ${HOUSEHOLDS.length} households (firm-wide)` : `${r.label} · ${visibleHouseholdIds(role).length} of ${HOUSEHOLDS.length} households`;
}

/** Firm-level documents: they belong to the firm, not to a client. */
export interface FirmDocument { id: string; title: string; kind: string; pages: number }
export const FIRM_DOCUMENTS: FirmDocument[] = [
  { id: 'firm-fee-templates', title: 'Fee schedule templates', kind: 'Fee schedule template', pages: 6 },
  { id: 'firm-brochure', title: 'Firm brochure', kind: 'Firm disclosure', pages: 24 },
  { id: 'firm-billing-policy', title: 'Billing and fee calculation policy', kind: 'Policy', pages: 9 },
  { id: 'firm-privacy-policy', title: 'Client privacy policy', kind: 'Policy', pages: 5 },
];

/** Documents with no known household. They feed no proposal and no client-mode chat answer until a person assigns them. */
export interface UnassignedDocument { id: string; title: string; source: string; uploadedAt: string; pages: number; suggestions: { householdId: string; reason: string }[] }
export const UNASSIGNED_DOCUMENTS: UnassignedDocument[] = [
  { id: 'un-001', title: 'Scanned fee addendum (no client name)', source: 'Upload', uploadedAt: '2026-11-19T14:20:00Z', pages: 2,
    suggestions: [{ householdId: 'lindqvist', reason: 'Account number matches Lindqvist Joint' }, { householdId: 'whitfield', reason: 'Same custodian and fee wording' }] },
  { id: 'un-002', title: 'Custodian statement export, Q3', source: 'Custodian feed (Sandbox)', uploadedAt: '2026-11-18T09:05:00Z', pages: 11,
    suggestions: [{ householdId: 'reyes', reason: 'Three account numbers match Reyes Joint and Reyes Roth IRA' }] },
  { id: 'un-003', title: 'Amendment to advisory agreement (name unreadable)', source: 'Upload', uploadedAt: '2026-11-20T08:40:00Z', pages: 3,
    suggestions: [{ householdId: 'okafor', reason: 'Effective date matches the Okafor agreement' }, { householdId: 'abernathy', reason: 'Signature block resembles the Abernathy executor' }] },
];

// ---- resolving a record to its household -------------------------------------------------------------------------
export const householdForContract = (contractId: string): Household | undefined => HOUSEHOLDS.find((h) => h.contractId === contractId);
export const householdForDocument = (docId: string): Household | undefined => HOUSEHOLDS.find((h) => h.docId === docId);
export const householdForProposal = (p: Pick<Proposal, 'contractId'>): Household | undefined => householdForContract(p.contractId);

/** A posting belongs to the household named in its proposal key or its description; anything else is firm-level (null). */
export function householdForPosting(p: Pick<PostingDto, 'description' | 'idempotency_key'>, state: Pick<State, 'proposals'>): Household | undefined {
  const m = /^proposal:(.+)$/.exec(p.idempotency_key ?? '');
  const prop = m ? state.proposals.find((x) => x.id === m[1]) : undefined;
  if (prop) return householdForProposal(prop);
  const text = p.description ?? '';
  return HOUSEHOLDS.find((h) => text.includes(h.name) || text.includes(h.shortName));
}
export function householdForReceipt(r: { body?: Record<string, unknown> }, state: Pick<State, 'proposals'>): Household | undefined {
  const id = r.body?.proposalId;
  const prop = typeof id === 'string' ? state.proposals.find((x) => x.id === id) : undefined;
  return prop ? householdForProposal(prop) : undefined;
}

// ---- totals: the firm figure is computed independently, then a test proves it equals the sum of the households --------
export interface Totals { households: number; billableAssetsCents: number; openProposals: number; openVarianceCents: number; receipts: number; postedProposals: number }
const isOpen = (p: Proposal) => !p.extra?.historical && !p.isCanary && (p.status === 'pending' || p.status === 'escalated');

export function householdTotals(state: State, id: string): Totals {
  const h = householdById(id)!;
  const open = state.proposals.filter((p) => householdForProposal(p)?.id === id && isOpen(p));
  const receipts = Object.values(state.receipts).flat().filter((r) => householdForReceipt(r as { body?: Record<string, unknown> }, state)?.id === id).length;
  return {
    households: 1, billableAssetsCents: h.billableAssetsCents, openProposals: open.length,
    openVarianceCents: open.reduce((n, p) => n + p.recompute.varianceCents, 0), receipts,
    postedProposals: state.proposals.filter((p) => householdForProposal(p)?.id === id && p.status === 'posted').length,
  };
}
export function firmTotals(state: State): Totals {
  const open = state.proposals.filter(isOpen);
  return {
    households: HOUSEHOLDS.length, billableAssetsCents: HOUSEHOLDS.reduce((n, h) => n + h.accounts.reduce((m, a) => m + a.aumCents, 0), 0),
    openProposals: open.length, openVarianceCents: open.reduce((n, p) => n + p.recompute.varianceCents, 0),
    receipts: Object.values(state.receipts).flat().length, postedProposals: state.proposals.filter((p) => p.status === 'posted').length,
  };
}
/** Households with an open proposal whose variance is above a threshold (billing view and the wide chat answer). */
export function householdsWithVarianceAbove(state: State, cents: number): Household[] {
  const ids = new Set(state.proposals.filter((p) => isOpen(p) && p.recompute.varianceCents > cents).map((p) => householdForProposal(p)?.id));
  return HOUSEHOLDS.filter((h) => ids.has(h.id));
}

/** The five seeded chat behaviours, shared by Chat and the Access log so both tell the same story. */
export type ChatBehaviour = 'household' | 'wide' | 'ambiguous' | 'denied' | 'unassigned';
export interface ScopedChatExample { id: string; behaviour: ChatBehaviour; role: RoleId; householdId: string | null; question: string; at: string; answerId: string; touched: string[] }
export const SCOPED_CHAT_EXAMPLES: ScopedChatExample[] = [
  { id: 'ex-household', behaviour: 'household', role: 'advisor', householdId: 'calloway', question: 'What is the blended rate for this household at $2.4M AUM?', at: '2026-11-20T09:12:00Z', answerId: 'ans-0412', touched: ['calloway'] },
  { id: 'ex-wide', behaviour: 'wide', role: 'billing', householdId: null, question: 'Which households have a fee variance above $500 this quarter?', at: '2026-11-20T09:31:00Z', answerId: 'ans-0413', touched: [] /* computed with householdsWithVarianceAbove(state, 50_000) */ },
  { id: 'ex-ambiguous', behaviour: 'ambiguous', role: 'compliance', householdId: null, question: 'What law governs the family trust agreement?', at: '2026-11-20T10:02:00Z', answerId: 'ans-0414', touched: ['hartwell', 'vance'] },
  { id: 'ex-denied', behaviour: 'denied', role: 'advisor', householdId: null, question: 'What is the Pemberton Foundation fee at $12M?', at: '2026-11-20T10:18:00Z', answerId: 'ans-0415', touched: [] },
  { id: 'ex-unassigned', behaviour: 'unassigned', role: 'billing', householdId: null, question: 'What does the scanned fee addendum say?', at: '2026-11-20T10:44:00Z', answerId: 'ans-0416', touched: [] },
];

/** The footer every chat answer carries: what was searched. */
export function searchedLine(scope: { householdId: string | null; role: RoleId }): string {
  const firm = FIRM_DOCUMENTS.length;
  if (scope.householdId) return `Searched: ${householdById(scope.householdId)!.name}, 1 document (+ ${firm} firm documents)`;
  const n = visibleHouseholdIds(scope.role).length;
  return `Searched: ${n} households you can access, ${n} documents (+ ${firm} firm documents)`;
}
