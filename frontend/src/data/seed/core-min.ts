/**
 * Phase 0 seed: just enough for the headline loop (one WF1 overcharge, its contract, one historical posting with
 * a genesis receipt). Owned by the orchestrator and kept as-is; lane fragments add to it, they never replace it.
 * Names, firms and amounts are synthetic.
 */
import { buildChain } from '../../lib/hash';
import { proposedEntries, recompute } from '../recompute';
import type { CalcInputs, Contract, Proposal, SeedFragment } from '../types';

const tiers = [
  { floorCents: 0, capCents: 100_000_000, rateBps: 100 },
  { floorCents: 100_000_000, capCents: null, rateBps: 70 },
];

export const contract: Contract = {
  id: 'ctr-calloway',
  title: 'Investment Advisory Agreement - Calloway Household',
  client: 'Calloway Household',
  advisor: 'Northgate Advisors LLC',
  effectiveDate: '2024-01-15',
  pages: [
    {
      number: 1,
      paragraphs: [
        { id: 'p1-services', heading: '1. Services', text: 'Advisor shall provide discretionary investment management services for the accounts listed in Schedule A.' },
        { id: 'p1-term', heading: '2. Term', text: 'This Agreement begins on the Effective Date and continues until terminated by either party under Section 9.' },
      ],
    },
    {
      number: 2,
      paragraphs: [
        {
          id: 'p2-fees',
          heading: '4. Fee Schedule',
          text: 'Client shall pay Advisor a quarterly fee, billed in arrears, equal to one quarter of the annual fee computed on assets under management at the following annual rates, applied to the portion of assets within each bracket: 1.00% on the first $1,000,000; 0.70% on assets above $1,000,000.',
        },
        { id: 'p2-excl', heading: '4.2 Excluded Assets', text: 'Cash sweep balances and assets held away from the custodian are excluded from billable assets.' },
      ],
    },
    {
      number: 3,
      paragraphs: [
        { id: 'p3-term', heading: '9. Termination', text: 'Either party may terminate on thirty days written notice. Prepaid fees are refunded pro rata based on actual calendar days remaining in the billing quarter.' },
      ],
    },
  ],
};

const inputs: CalcInputs = {
  kind: 'wf1',
  aumCents: 240_000_000,
  tiers,
  method: 'marginal',
  billedQuarterCents: 600_000, // flat 1.00% on all assets, a quarter of $24,000: the seeded overcharge
};
const rc = recompute(inputs);

export const headlineProposal: Proposal = {
  id: 'prop-wf1-001',
  workflowId: 'wf1',
  contractId: contract.id,
  clientName: 'Calloway Household',
  title: 'Q3 fee billed at a flat 1.00%; contract specifies marginal brackets',
  status: 'pending',
  createdAt: '2026-11-18T09:12:00Z',
  slaHours: 24,
  confidence: 94,
  isCanary: false,
  clauseParaId: 'p2-fees',
  inputs,
  fields: [
    { path: 'aumCents', label: 'Billable AUM (cents)', valueText: '240000000', confidence: 98, status: 'accepted', clauseParaId: null, contractPage: null },
    { path: 'tiers.0.rateBps', label: 'Bracket 1 rate (bps)', valueText: '100', confidence: 97, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
    { path: 'tiers.1.rateBps', label: 'Bracket 2 rate (bps)', valueText: '70', confidence: 96, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
    { path: 'method', label: 'Bracket method', valueText: 'marginal', confidence: 82, status: 'needs_review', clauseParaId: 'p2-fees', contractPage: 2 },
  ],
  recompute: rc,
  proposedEntries: proposedEntries('wf1', inputs, rc),
};


// ---- WF2 demo: prepaid refund on termination (actual calendar days, not 30/360) --------------------------------
export const vanceContract: Contract = {
  id: 'ctr-vance',
  title: 'Investment Advisory Agreement - Vance Family Trust',
  client: 'Vance Family Trust',
  advisor: 'Northgate Advisors LLC',
  effectiveDate: '2023-04-01',
  pages: [
    {
      number: 1,
      paragraphs: [
        { id: 'pv-fees', heading: '3. Fees', text: 'Client prepays the quarterly advisory fee at the start of each calendar quarter.' },
        {
          id: 'p-term-refund',
          heading: '9. Termination and Refund',
          text: 'Either party may terminate this Agreement by written notice. On termination, Advisor shall refund the unearned portion of any prepaid fee, calculated pro rata on the actual number of calendar days remaining in the billing quarter after the effective date of termination. A 30/360 day-count convention shall not be used.',
        },
      ],
    },
  ],
};
const wf2Inputs: CalcInputs = { kind: 'wf2', prepaidCents: 1_200_000, year: 2026, quarter: 2, daysRemaining: 43, billedRefundCents: 560_000 };
const wf2Rc = recompute(wf2Inputs);
export const wf2Proposal: Proposal = {
  id: 'prop-wf2-001',
  workflowId: 'wf2',
  contractId: vanceContract.id,
  clientName: 'Vance Family Trust',
  title: 'Termination refund computed on 30/360; contract requires actual days',
  status: 'pending',
  createdAt: '2026-11-19T14:40:00Z',
  slaHours: 8,
  confidence: 91,
  isCanary: false,
  clauseParaId: 'p-term-refund',
  inputs: wf2Inputs,
  fields: [
    { path: 'prepaidCents', label: 'Prepaid Q2 fee (cents)', valueText: '1200000', confidence: 99, status: 'accepted', clauseParaId: 'pv-fees', contractPage: 1 },
    { path: 'daysRemaining', label: 'Days remaining after effective date', valueText: '43', confidence: 88, status: 'needs_review', clauseParaId: 'p-term-refund', contractPage: 1 },
  ],
  recompute: wf2Rc,
  proposedEntries: proposedEntries('wf2', wf2Inputs, wf2Rc),
};

// ---- WF3 demo: household tier-breakpoint rebate ----------------------------------------------------------------
export const ortegaContract: Contract = {
  id: 'ctr-ortega-hh',
  title: 'Investment Advisory Agreement - Ortega Household',
  client: 'Ortega Household',
  advisor: 'Northgate Advisors LLC',
  effectiveDate: '2025-01-02',
  pages: [
    {
      number: 1,
      paragraphs: [
        {
          id: 'p-hh-tiers',
          heading: '4.3 Householding',
          text: 'Assets of all accounts in the same household are aggregated when applying the fee schedule: 1.00% on the first $1,000,000 and 0.70% on assets above $1,000,000, applied to the portion within each bracket. Any fee billed above the aggregated amount is rebated to the accounts pro rata by assets under management.',
        },
      ],
    },
  ],
};
const wf3Inputs: CalcInputs = {
  kind: 'wf3',
  tiers,
  method: 'marginal',
  billedTotalQuarterCents: 712_500, // each account billed on its own: $28,500 a year, a quarter of that
  accounts: [
    { id: 'ortega-joint', name: 'Ortega Joint', aumCents: 150_000_000 },
    { id: 'ortega-ira', name: 'Ortega IRA', aumCents: 90_000_000 },
    { id: 'ortega-trust', name: 'Ortega Trust', aumCents: 60_000_000 },
  ],
};
const wf3Rc = recompute(wf3Inputs);
export const wf3Proposal: Proposal = {
  id: 'prop-wf3-001',
  workflowId: 'wf3',
  contractId: ortegaContract.id,
  clientName: 'Ortega Household',
  title: 'Three accounts billed separately; household tier breakpoint not applied',
  status: 'pending',
  createdAt: '2026-11-19T16:05:00Z',
  slaHours: 48,
  confidence: 89,
  isCanary: false,
  clauseParaId: 'p-hh-tiers',
  inputs: wf3Inputs,
  fields: [
    { path: 'tiers.0.rateBps', label: 'Bracket 1 rate (bps)', valueText: '100', confidence: 97, status: 'accepted', clauseParaId: 'p-hh-tiers', contractPage: 1 },
    { path: 'tiers.1.rateBps', label: 'Bracket 2 rate (bps)', valueText: '70', confidence: 95, status: 'accepted', clauseParaId: 'p-hh-tiers', contractPage: 1 },
    { path: 'method', label: 'Aggregation method', valueText: 'marginal', confidence: 79, status: 'needs_review', clauseParaId: 'p-hh-tiers', contractPage: 1 },
  ],
  recompute: wf3Rc,
  proposedEntries: proposedEntries('wf3', wf3Inputs, wf3Rc),
};

export const coreMin: SeedFragment = {
  contracts: [contract, vanceContract, ortegaContract],
  proposals: [headlineProposal, wf2Proposal, wf3Proposal],
  postings: [
    {
      id: 'post-hist-0001',
      idempotency_key: 'proposal:prop-hist-0001',
      description: 'Q2 fee correction - Calloway Household (approved)',
      effective_at: '2026-08-14T15:00:00Z',
      created_at: '2026-08-14T15:00:00Z',
      source: 'ai_tool',
      reverses_posting_id: null,
      reversed_by_posting_id: null,
      entries: [
        { id: 'ent-h1', account_id: 'acct-fee-revenue', account_name: 'Advisory Fee Revenue', currency: 'USD', direction: 'debit', amount: 42_000 },
        { id: 'ent-h2', account_id: 'acct-fees-receivable', account_name: 'Client Fees Receivable', currency: 'USD', direction: 'credit', amount: 42_000 },
      ],
    },
  ],
  receipts: {
    wf1: buildChain('wf1', [
      {
        id: 'rcpt-wf1-0001',
        body: {
          proposalId: 'prop-hist-0001', workflowId: 'wf1', contractId: 'ctr-calloway', expectedCents: 558_000, billedCents: 600_000,
          varianceCents: 42_000, calculatorVersion: 'calc-1.0.0', promptVersion: 'p-2026-08', modelId: 'extractor-sim-1',
          approverId: 'rev-ines', postingId: 'post-hist-0001',
        },
      },
    ]),
  },
  workflows: [
    {
      id: 'wf1',
      name: 'Fee schedule correction',
      trigger: 'Quarterly pre-bill audit, or a new contract upload',
      rule: 'Recompute the fee from the extracted rate and billable AUM; flag any variance against the schedule in effect.',
      approverRole: 'Billing Controller',
      states: ['Contract uploaded', 'Terms extracted', 'Recompute complete', 'Variance flagged', 'Pending approval', 'Committed to ledger'],
      owner: 'Billing Operations',
      killSwitch: false,
      versions: [
        { id: 'wf1-v1.0', label: 'v1.0', calculatorVersion: 'calc-1.0.0', promptVersion: 'p-2026-08', modelId: 'extractor-sim-1', releasedAt: '2026-08-01', state: 'live' },
      ],
    },
  ],
  reviewers: [{ id: 'rev-ines', name: 'Ines Park', role: 'Billing Controller', decisions: [] }],
  canaries: [{ workflowId: 'wf1', ratePct: 5, minCatchRatePct: 80, throttled: false }],
};
