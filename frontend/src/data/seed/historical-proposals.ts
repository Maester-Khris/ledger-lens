/**
 * The proposals behind the 12 historical receipts (11 proposals: rcpt-wf1-0004 and rcpt-wf1-0005 share one).
 * Each proposal's inputs are chosen so that `recompute` (src/lib/calc via src/data/recompute.ts) returns exactly
 * the expected, billed and owed amounts recorded in the receipt body, which makes every historical receipt replayable.
 * Working for each one is in the comment above it. All money is whole cents. Names and amounts are synthetic.
 *
 * Proposals the reviewer rejected carry status `rejected`, as the store does for a live rejection, so the
 * examiner export lists the true disposition. They carry `extra.historical = true` so a list can tell them apart.
 */
import type { Tier } from '../../lib/calc';
import { proposedEntries, recompute } from '../recompute';
import type { CalcInputs, ExtractedField, Proposal, ProposalStatus, SeedFragment, WorkflowId } from '../types';

const TIERS: Tier[] = [
  { floorCents: 0, capCents: 100_000_000, rateBps: 100 },
  { floorCents: 100_000_000, capCents: null, rateBps: 70 },
];

const APPROVER = 'Ines Park';

interface Spec {
  id: string;
  workflowId: WorkflowId;
  contractId: string;
  clientName: string;
  title: string;
  createdAt: string;
  decidedAt: string;
  confidence: number;
  clauseParaId: string;
  inputs: CalcInputs;
  fields: ExtractedField[];
  status: Extract<ProposalStatus, 'posted' | 'rejected'>;
  postingId?: string;
  receiptId: string;
  reason?: string;
}

function make(s: Spec): Proposal {
  const rc = recompute(s.inputs);
  return {
    id: s.id,
    workflowId: s.workflowId,
    contractId: s.contractId,
    clientName: s.clientName,
    title: s.title,
    status: s.status,
    createdAt: s.createdAt,
    slaHours: s.workflowId === 'wf2' ? 8 : s.workflowId === 'wf3' ? 48 : 24,
    confidence: s.confidence,
    isCanary: false,
    clauseParaId: s.clauseParaId,
    inputs: s.inputs,
    fields: s.fields,
    recompute: rc,
    proposedEntries: s.status === 'posted' ? proposedEntries(s.workflowId, s.inputs, rc) : [],
    decidedBy: APPROVER,
    decidedAt: s.decidedAt,
    reason: s.reason,
    postingId: s.postingId,
    receiptId: s.receiptId,
    extra: { historical: true },
  };
}

const field = (path: string, label: string, valueText: string, confidence: number, clauseParaId: string | null, contractPage: number | null, status: ExtractedField['status'] = 'accepted'): ExtractedField => (
  { path, label, valueText, confidence, status, clauseParaId, contractPage }
);

function wf1Fields(aumCents: number, corrected = false): ExtractedField[] {
  return [
    field('aumCents', 'Billable AUM (cents)', String(aumCents), 98, null, null),
    field('tiers.0.rateBps', 'Bracket 1 rate (bps)', '100', 97, 'p2-fees', 2),
    field('tiers.1.rateBps', 'Bracket 2 rate (bps)', '70', corrected ? 71 : 96, 'p2-fees', 2, corrected ? 'corrected' : 'accepted'),
    field('method', 'Bracket method', 'marginal', 93, 'p2-fees', 2),
  ];
}

const wf1 = (aumCents: number, billedQuarterCents: number): CalcInputs => ({ kind: 'wf1', aumCents, tiers: TIERS, method: 'marginal', billedQuarterCents });

/*
 * WF1, marginal brackets 1.00% to $1,000,000 and 0.70% above. Annual fee = $10,000.00 + 0.70% of the excess over $1,000,000,
 * rounded half-up to the cent once; quarterly = annual / 4, half-up.
 *  0001: AUM $2,760,000.00. Excess $1,760,000.00 x 0.70% = $12,320.00. Annual $22,320.00. Quarter $5,580.00 = 558,000. Billed 600,000. Owed 42,000.
 *  0002: AUM $1,357,140.00. Excess $357,140.00 x 0.70% = $2,499.98. Annual $12,499.98 = 1,249,998. /4 = 312,499.5, half-up 312,500. Billed 325,000. Owed 12,500.
 *  0003: AUM $2,092,854.00. Excess $1,092,854.00 x 0.70% = $7,649.978. Annual 1,764,998 cents. /4 = 441,249.5, half-up 441,250. Billed 441,250. Owed 0.
 *  0004: AUM $1,142,854.00. Excess $142,854.00 x 0.70% = $999.978. Annual 1,099,998 cents. /4 = 274,999.5, half-up 275,000. Billed 290,000. Owed 15,000.
 */
const wf1Proposals: Proposal[] = [
  make({
    id: 'prop-hist-0001', workflowId: 'wf1', contractId: 'ctr-calloway', clientName: 'Calloway Household',
    title: 'Q2 fee billed at a flat 1.00%; contract specifies marginal brackets',
    createdAt: '2026-08-14T14:20:00Z', decidedAt: '2026-08-14T15:00:00Z', confidence: 95, clauseParaId: 'p2-fees',
    inputs: wf1(276_000_000, 600_000), fields: wf1Fields(276_000_000), status: 'posted', postingId: 'post-hist-0001', receiptId: 'rcpt-wf1-0001',
  }),
  make({
    id: 'prop-hist-0002', workflowId: 'wf1', contractId: 'ctr-calloway', clientName: 'Calloway Household',
    title: 'Q2 fee on a second account billed above the marginal schedule',
    createdAt: '2026-08-21T09:50:00Z', decidedAt: '2026-08-21T10:20:00Z', confidence: 92, clauseParaId: 'p2-fees',
    inputs: wf1(135_714_000, 325_000), fields: wf1Fields(135_714_000), status: 'posted', postingId: 'post-hist-0002', receiptId: 'rcpt-wf1-0002',
  }),
  make({
    id: 'prop-hist-0003', workflowId: 'wf1', contractId: 'ctr-calloway', clientName: 'Calloway Household',
    title: 'Q2 fee flagged, but the bill already matches the schedule',
    createdAt: '2026-09-03T13:30:00Z', decidedAt: '2026-09-03T14:05:00Z', confidence: 71, clauseParaId: 'p2-fees',
    inputs: wf1(209_285_400, 441_250), fields: wf1Fields(209_285_400), status: 'rejected', receiptId: 'rcpt-wf1-0003',
    reason: 'Bill already matches the schedule',
  }),
  make({
    id: 'prop-hist-0004', workflowId: 'wf1', contractId: 'ctr-calloway', clientName: 'Calloway Household',
    title: 'Q3 fee billed above the marginal schedule; bracket 2 rate corrected to 70 bps',
    createdAt: '2026-09-24T10:55:00Z', decidedAt: '2026-09-24T11:42:00Z', confidence: 84, clauseParaId: 'p2-fees',
    inputs: wf1(114_285_400, 290_000), fields: wf1Fields(114_285_400, true), status: 'posted', postingId: 'post-hist-0004', receiptId: 'rcpt-wf1-0005',
    reason: 'Rate corrected to 70 bps',
  }),
];

/*
 * WF2, refund = prepaid x days remaining / calendar days in the quarter, half-up. Q3 2026 has 92 calendar days (Jul 31 + Aug 31 + Sep 30 = 92).
 *  0001: 1,104,000 x 51 = 56,304,000; / 92 = 612,000 exactly. Billed 600,000. Owed 12,000.
 *  0002: 920,000 x 48 = 44,160,000; / 92 = 480,000 exactly. Billed 480,000. Owed 0.
 *  0003: 1,811,000 x 46 = 83,306,000; / 92 = 905,500 exactly. Billed 900,000. Owed 5,500.
 */
const wf2 = (prepaidCents: number, daysRemaining: number, billedRefundCents: number): CalcInputs => (
  { kind: 'wf2', prepaidCents, year: 2026, quarter: 3, daysRemaining, billedRefundCents }
);
const wf2Fields = (prepaidCents: number, days: number): ExtractedField[] => [
  field('prepaidCents', 'Prepaid Q3 fee (cents)', String(prepaidCents), 99, 'pv-fees', 1),
  field('daysRemaining', 'Days remaining after effective date', String(days), 94, 'p-term-refund', 1),
];
const wf2Proposals: Proposal[] = [
  make({
    id: 'prop-hist-w2-0001', workflowId: 'wf2', contractId: 'ctr-vance', clientName: 'Vance Family Trust',
    title: 'Termination refund computed short; contract requires actual days (account 1)',
    createdAt: '2026-08-18T09:10:00Z', decidedAt: '2026-08-18T09:42:00Z', confidence: 93, clauseParaId: 'p-term-refund',
    inputs: wf2(1_104_000, 51, 600_000), fields: wf2Fields(1_104_000, 51), status: 'posted', postingId: 'post-hist-w2-0001', receiptId: 'rcpt-wf2-0001',
  }),
  make({
    id: 'prop-hist-w2-0002', workflowId: 'wf2', contractId: 'ctr-vance', clientName: 'Vance Family Trust',
    title: 'Termination refund flagged, but already issued in full (account 2)',
    createdAt: '2026-08-21T11:00:00Z', decidedAt: '2026-08-21T11:25:00Z', confidence: 68, clauseParaId: 'p-term-refund',
    inputs: wf2(920_000, 48, 480_000), fields: wf2Fields(920_000, 48), status: 'rejected', receiptId: 'rcpt-wf2-0002',
    reason: 'Refund already issued in full',
  }),
  make({
    id: 'prop-hist-w2-0003', workflowId: 'wf2', contractId: 'ctr-vance', clientName: 'Vance Family Trust',
    title: 'Termination refund computed short; contract requires actual days (account 3)',
    createdAt: '2026-08-25T14:15:00Z', decidedAt: '2026-08-25T14:48:00Z', confidence: 90, clauseParaId: 'p-term-refund',
    inputs: wf2(1_811_000, 46, 900_000), fields: wf2Fields(1_811_000, 46), status: 'posted', postingId: 'post-hist-w2-0003', receiptId: 'rcpt-wf2-0003',
  }),
];

/*
 * WF3, household AUM is the sum of the three accounts; same marginal brackets; expected quarter = annual / 4, half-up.
 * Owed = billed - expected, split pro rata by account AUM with largest remainder so the parts sum exactly.
 *  0001: total $5,571,430.00. Excess $4,571,430.00 x 0.70% = $32,000.01. Annual $42,000.01 = 4,200,001 cents. /4 = 1,050,000.25 -> 1,050,000. Billed 1,080,000. Owed 30,000.
 *  0002: same household total, billed 1,050,000. Owed 0.
 *  0003: total $5,642,854.00. Excess $4,642,854.00 x 0.70% = $32,499.978. Annual 4,249,998 cents. /4 = 1,062,499.5 -> 1,062,500. Billed 1,100,000. Owed 37,500.
 *  0004: total $5,714,283.00. Excess $4,714,283.00 x 0.70% = $32,999.981. Annual 4,299,998 cents. /4 = 1,074,999.5 -> 1,075,000. Billed 1,090,000. Owed 15,000.
 */
const accountsOf = (totalCents: number): { id: string; name: string; aumCents: number }[] => [
  { id: 'ortega-joint', name: 'Ortega Joint', aumCents: totalCents - 300_000_000 },
  { id: 'ortega-ira', name: 'Ortega IRA', aumCents: 180_000_000 },
  { id: 'ortega-trust', name: 'Ortega Trust', aumCents: 120_000_000 },
];
const wf3 = (totalCents: number, billedTotalQuarterCents: number): CalcInputs => (
  { kind: 'wf3', tiers: TIERS, method: 'marginal', billedTotalQuarterCents, accounts: accountsOf(totalCents) }
);
const wf3Fields = [
  field('tiers.0.rateBps', 'Bracket 1 rate (bps)', '100', 97, 'p-hh-tiers', 1),
  field('tiers.1.rateBps', 'Bracket 2 rate (bps)', '70', 95, 'p-hh-tiers', 1),
  field('method', 'Aggregation method', 'marginal', 90, 'p-hh-tiers', 1),
];
const wf3Proposals: Proposal[] = [
  make({
    id: 'prop-hist-w3-0001', workflowId: 'wf3', contractId: 'ctr-ortega-hh', clientName: 'Ortega Household',
    title: 'Three accounts billed separately; household breakpoint not applied (Q2)',
    createdAt: '2026-08-20T10:00:00Z', decidedAt: '2026-08-20T10:41:00Z', confidence: 91, clauseParaId: 'p-hh-tiers',
    inputs: wf3(557_143_000, 1_080_000), fields: wf3Fields, status: 'posted', postingId: 'post-hist-w3-0001', receiptId: 'rcpt-wf3-0001',
  }),
  make({
    id: 'prop-hist-w3-0002', workflowId: 'wf3', contractId: 'ctr-ortega-hh', clientName: 'Ortega Household',
    title: 'Household overlap flagged, but no overlap this quarter',
    createdAt: '2026-09-02T09:30:00Z', decidedAt: '2026-09-02T09:58:00Z', confidence: 66, clauseParaId: 'p-hh-tiers',
    inputs: wf3(557_143_000, 1_050_000), fields: wf3Fields, status: 'rejected', receiptId: 'rcpt-wf3-0002',
    reason: 'No household overlap this quarter',
  }),
  make({
    id: 'prop-hist-w3-0003', workflowId: 'wf3', contractId: 'ctr-ortega-hh', clientName: 'Ortega Household',
    title: 'Three accounts billed separately; household breakpoint not applied (Q3 cut-off)',
    createdAt: '2026-09-16T13:00:00Z', decidedAt: '2026-09-16T13:36:00Z', confidence: 90, clauseParaId: 'p-hh-tiers',
    inputs: wf3(564_285_400, 1_100_000), fields: wf3Fields, status: 'posted', postingId: 'post-hist-w3-0003', receiptId: 'rcpt-wf3-0003',
  }),
  make({
    id: 'prop-hist-w3-0004', workflowId: 'wf3', contractId: 'ctr-ortega-hh', clientName: 'Ortega Household',
    title: 'One account billed above the household schedule after a new link',
    createdAt: '2026-10-08T11:10:00Z', decidedAt: '2026-10-08T11:44:00Z', confidence: 88, clauseParaId: 'p-hh-tiers',
    inputs: wf3(571_428_300, 1_090_000), fields: wf3Fields, status: 'posted', postingId: 'post-hist-w3-0004', receiptId: 'rcpt-wf3-0004',
  }),
];

export const historicalProposals: Proposal[] = [...wf1Proposals, ...wf2Proposals, ...wf3Proposals];

export const historicalProposalsFragment: SeedFragment = { proposals: historicalProposals };
