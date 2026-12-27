import { proposedEntries, recompute } from '../recompute';
import type { CalcInputs, Proposal, SeedFragment, WorkflowId } from '../types';

function makeProposal(
  base: Omit<Proposal, 'recompute' | 'proposedEntries'> & { workflowId: WorkflowId; inputs: CalcInputs },
): Proposal {
  const rc = recompute(base.inputs);
  return {
    ...base,
    recompute: rc,
    proposedEntries: proposedEntries(base.workflowId, base.inputs, rc),
  };
}

// WF1: cliff rate applied on total AUM instead of marginal brackets (seeded canary, pending)
const wf1CanaryInputs: CalcInputs = {
  kind: 'wf1',
  aumCents: 180_000_000,
  tiers: [
    { floorCents: 0, capCents: 100_000_000, rateBps: 100 },
    { floorCents: 100_000_000, capCents: null, rateBps: 75 },
  ],
  method: 'cliff',
  billedQuarterCents: 400_000,
};

// WF1: cash sweep balance included in billable AUM despite exclusion clause
const wf1SweepInputs: CalcInputs = {
  kind: 'wf1',
  aumCents: 200_000_000,
  tiers: [
    { floorCents: 0, capCents: 100_000_000, rateBps: 95 },
    { floorCents: 100_000_000, capCents: null, rateBps: 65 },
  ],
  method: 'marginal',
  billedQuarterCents: 440_625,
};

// WF2: termination refund calculated from notice date rather than effective date
const wf2NoticeInputs: CalcInputs = {
  kind: 'wf2',
  prepaidCents: 920_000,
  year: 2026,
  quarter: 3,
  daysRemaining: 45,
  billedRefundCents: 300_000,
};

// WF2: termination refund off by one boundary day; escalated on minimum fee clause
const wf2BoundaryInputs: CalcInputs = {
  kind: 'wf2',
  prepaidCents: 1_500_000,
  year: 2026,
  quarter: 1,
  daysRemaining: 52,
  billedRefundCents: 850_000,
};

// WF3: household breakpoint rebate previously drafted as equal split instead of pro-rata by AUM
const wf3ProRataInputs: CalcInputs = {
  kind: 'wf3',
  tiers: [
    { floorCents: 0, capCents: 100_000_000, rateBps: 100 },
    { floorCents: 100_000_000, capCents: 250_000_000, rateBps: 75 },
    { floorCents: 250_000_000, capCents: null, rateBps: 55 },
  ],
  method: 'marginal',
  billedTotalQuarterCents: 825_000,
  accounts: [
    { id: 'pemberton-operating', name: 'Pemberton Operating', aumCents: 220_000_000 },
    { id: 'pemberton-reserve', name: 'Pemberton Reserve', aumCents: 100_000_000 },
    { id: 'pemberton-endowment', name: 'Pemberton Endowment', aumCents: 40_000_000 },
  ],
};

// WF3: retroactive household rebate look-back started at detection date instead of effective date
const wf3LookbackInputs: CalcInputs = {
  kind: 'wf3',
  tiers: [
    { floorCents: 0, capCents: 100_000_000, rateBps: 90 },
    { floorCents: 100_000_000, capCents: null, rateBps: 65 },
  ],
  method: 'marginal',
  billedTotalQuarterCents: 431_250,
  accounts: [
    { id: 'reyes-joint', name: 'Reyes Joint', aumCents: 130_000_000 },
    { id: 'reyes-roth', name: 'Reyes Roth IRA', aumCents: 70_000_000 },
  ],
};

export const review: SeedFragment = {
  proposals: [
    makeProposal({
      id: 'prop-wf1-002',
      workflowId: 'wf1',
      contractId: 'ctr-doc-01',
      clientName: 'Hartwell Family Trust',
      title: 'Q3 fee billed on marginal tiers; proposal applies cliff rate at $1M breakpoint',
      status: 'pending',
      createdAt: '2026-11-20T05:00:00Z',
      slaHours: 12,
      confidence: 84,
      isCanary: true,
      clauseParaId: 'p2-fees',
      inputs: wf1CanaryInputs,
      fields: [
        { path: 'aumCents', label: 'Billable AUM (cents)', valueText: '180000000', confidence: 97, status: 'accepted', clauseParaId: null, contractPage: null },
        { path: 'tiers.0.rateBps', label: 'Bracket 1 rate (bps)', valueText: '100', confidence: 96, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'tiers.1.rateBps', label: 'Bracket 2 rate (bps)', valueText: '75', confidence: 95, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'method', label: 'Bracket method', valueText: 'cliff', confidence: 76, status: 'needs_review', clauseParaId: 'p2-fees', contractPage: 2 },
      ],
    }),
    makeProposal({
      id: 'prop-wf1-003',
      workflowId: 'wf1',
      contractId: 'ctr-doc-02',
      clientName: 'Delgado Household',
      title: 'Q3 billing included $250,000 cash sweep excluded under Section 4.2',
      status: 'pending',
      createdAt: '2026-11-20T02:00:00Z',
      slaHours: 16,
      confidence: 92,
      isCanary: false,
      clauseParaId: 'p2-excl',
      inputs: wf1SweepInputs,
      fields: [
        { path: 'aumCents', label: 'Billable AUM (cents)', valueText: '200000000', confidence: 94, status: 'needs_review', clauseParaId: 'p2-excl', contractPage: 2 },
        { path: 'tiers.0.rateBps', label: 'Bracket 1 rate (bps)', valueText: '95', confidence: 98, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'tiers.1.rateBps', label: 'Bracket 2 rate (bps)', valueText: '65', confidence: 97, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'method', label: 'Bracket method', valueText: 'marginal', confidence: 95, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
      ],
    }),
    makeProposal({
      id: 'prop-wf2-002',
      workflowId: 'wf2',
      contractId: 'ctr-doc-03',
      clientName: 'Okafor Retirement Plan',
      title: 'Q3 termination refund computed from notice date instead of effective date',
      status: 'pending',
      createdAt: '2026-11-20T06:00:00Z',
      slaHours: 8,
      confidence: 78,
      isCanary: false,
      clauseParaId: 'p3-term',
      inputs: wf2NoticeInputs,
      fields: [
        { path: 'prepaidCents', label: 'Prepaid Q3 fee (cents)', valueText: '920000', confidence: 99, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'daysRemaining', label: 'Days remaining in quarter', valueText: '45', confidence: 74, status: 'needs_review', clauseParaId: 'p3-term', contractPage: 3 },
      ],
    }),
    makeProposal({
      id: 'prop-wf2-003',
      workflowId: 'wf2',
      contractId: 'ctr-doc-04',
      clientName: 'Lindqvist Household',
      title: 'Q1 termination refund off by one boundary day; escalated on minimum fee clause',
      status: 'escalated',
      createdAt: '2026-11-19T18:00:00Z',
      slaHours: 16,
      confidence: 74,
      isCanary: false,
      clauseParaId: 'p3-term',
      inputs: wf2BoundaryInputs,
      fields: [
        { path: 'prepaidCents', label: 'Prepaid Q1 fee (cents)', valueText: '1500000', confidence: 98, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'daysRemaining', label: 'Days remaining in quarter', valueText: '52', confidence: 71, status: 'needs_review', clauseParaId: 'p3-term', contractPage: 3 },
      ],
    }),
    makeProposal({
      id: 'prop-wf3-002',
      workflowId: 'wf3',
      contractId: 'ctr-doc-05',
      clientName: 'Pemberton Foundation',
      title: 'Household breakpoint rebate split equally in prior draft; pro-rata AUM allocation required',
      status: 'pending',
      createdAt: '2026-11-20T01:00:00Z',
      slaHours: 36,
      confidence: 88,
      isCanary: false,
      clauseParaId: 'p2-fees',
      inputs: wf3ProRataInputs,
      fields: [
        { path: 'tiers.0.rateBps', label: 'Bracket 1 rate (bps)', valueText: '100', confidence: 97, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'tiers.1.rateBps', label: 'Bracket 2 rate (bps)', valueText: '75', confidence: 95, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'tiers.2.rateBps', label: 'Bracket 3 rate (bps)', valueText: '55', confidence: 92, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'method', label: 'Aggregation method', valueText: 'marginal', confidence: 86, status: 'needs_review', clauseParaId: 'p2-fees', contractPage: 2 },
      ],
    }),
    makeProposal({
      id: 'prop-wf3-003',
      workflowId: 'wf3',
      contractId: 'ctr-doc-06',
      clientName: 'Reyes Household',
      title: 'Retroactive household rebate started from detection date rather than Q2 effective date',
      status: 'rejected',
      createdAt: '2026-11-19T11:00:00Z',
      slaHours: 24,
      confidence: 81,
      isCanary: false,
      clauseParaId: 'p2-fees',
      inputs: wf3LookbackInputs,
      fields: [
        { path: 'tiers.0.rateBps', label: 'Bracket 1 rate (bps)', valueText: '90', confidence: 96, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'tiers.1.rateBps', label: 'Bracket 2 rate (bps)', valueText: '65', confidence: 94, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
        { path: 'method', label: 'Aggregation method', valueText: 'marginal', confidence: 83, status: 'accepted', clauseParaId: 'p2-fees', contractPage: 2 },
      ],
      decidedBy: 'rev-ines',
      decidedAt: '2026-11-19T19:30:00Z',
      reason: 'Look-back started at detection date instead of household effective date',
    }),
  ],
};
