/**
 * Governance seed for the evidence page: who started each proposal, when each tracked state was reached, and
 * the CRM event behind the event-driven workflows. Keyed by proposal id, all nine seeded proposals.
 * Seeded demo data. Nothing here is processed live. Money is whole cents.
 *
 * The pure helpers below compute the policy-gate checks and the timeline from the proposal itself, so nothing
 * on the page is hard-coded to pass.
 */
import { usd } from '../recompute';
import type { Contract, Proposal, Workflow, WorkflowId } from '../types';

/** Illustrative policy settings used by the gate. */
export const GOVERNANCE_POLICY = {
  /** A proposal below this confidence goes to a person with extra care and is flagged by the gate. */
  confidenceFloorPct: 80,
  /** Largest adjustment one approver may sign. */
  amountLimitCents: 120_000,
  /** WF3 only: above this adjustment a second approver must also sign (dual control). */
  dualControlAboveCents: 100_000,
} as const;

/** The date the seeded demo treats as "now" for clocks on undecided proposals. */
export const DEMO_AS_OF = '2026-11-20T12:00:00Z';

export interface Initiator {
  id: string;
  name: string;
  kind: 'system' | 'person';
}

export interface CrmEventSeed {
  source: 'HubSpot Sandbox';
  eventType: string;
  externalId: string;
  /** ISO date the event takes effect (termination effective date, or household effective date). */
  effectiveDate: string;
  /** WF2: prepaid fee as held in the billing snapshot, whole cents. */
  prepaidCents?: number;
  /** WF3: household group id in the association snapshot. */
  householdGroupId?: string;
}

export interface ProposalGovernance {
  initiator: Initiator;
  /** Timestamps for the tracked states reached so far, in order. The last one is the pending-approval state. */
  stateTimes: string[];
  crmEvent?: CrmEventSeed;
}

const billingJob: Initiator = { id: 'svc-prebill-audit', name: 'Pre-bill audit job', kind: 'system' };
const hubspotHook: Initiator = { id: 'svc-hubspot-webhook', name: 'HubSpot Sandbox webhook', kind: 'system' };
const householdJob: Initiator = { id: 'svc-household-check', name: 'Household breakpoint check', kind: 'system' };

export const PROPOSAL_GOVERNANCE: Record<string, ProposalGovernance> = {
  'prop-wf1-001': {
    initiator: billingJob,
    stateTimes: [
      '2026-11-18T08:41:12Z', '2026-11-18T08:41:49Z', '2026-11-18T09:11:20Z', '2026-11-18T09:11:58Z', '2026-11-18T09:12:00Z',
    ],
  },
  'prop-wf1-002': {
    initiator: billingJob,
    stateTimes: [
      '2026-11-20T04:12:08Z', '2026-11-20T04:12:51Z', '2026-11-20T04:58:30Z', '2026-11-20T04:59:41Z', '2026-11-20T05:00:00Z',
    ],
  },
  'prop-wf1-003': {
    initiator: billingJob,
    stateTimes: [
      '2026-11-20T01:15:03Z', '2026-11-20T01:15:44Z', '2026-11-20T01:58:10Z', '2026-11-20T01:59:32Z', '2026-11-20T02:00:00Z',
    ],
  },
  'prop-wf2-001': {
    initiator: hubspotHook,
    stateTimes: ['2026-11-19T14:31:05Z', '2026-11-19T14:33:47Z', '2026-11-19T14:39:12Z', '2026-11-19T14:40:00Z'],
    crmEvent: {
      source: 'HubSpot Sandbox',
      eventType: 'deal.propertyChange (dealstage = closedlost)',
      externalId: 'sbx-deal-100417',
      effectiveDate: '2026-05-18',
      prepaidCents: 1_200_000,
    },
  },
  'prop-wf2-002': {
    initiator: hubspotHook,
    stateTimes: ['2026-11-20T05:44:20Z', '2026-11-20T05:47:02Z', '2026-11-20T05:58:36Z', '2026-11-20T06:00:00Z'],
    crmEvent: {
      source: 'HubSpot Sandbox',
      eventType: 'deal.propertyChange (dealstage = closedlost)',
      externalId: 'sbx-deal-100452',
      effectiveDate: '2026-08-16',
      prepaidCents: 920_000,
    },
  },
  'prop-wf2-003': {
    initiator: hubspotHook,
    stateTimes: ['2026-11-19T17:22:41Z', '2026-11-19T17:26:10Z', '2026-11-19T17:57:03Z', '2026-11-19T18:00:00Z'],
    crmEvent: {
      source: 'HubSpot Sandbox',
      eventType: 'deal.propertyChange (dealstage = closedlost)',
      externalId: 'sbx-deal-100388',
      effectiveDate: '2026-02-07',
      prepaidCents: 1_500_000,
    },
  },
  'prop-wf3-001': {
    initiator: householdJob,
    stateTimes: ['2026-11-19T15:40:18Z', '2026-11-19T15:44:52Z', '2026-11-19T16:03:27Z', '2026-11-19T16:05:00Z'],
    crmEvent: {
      source: 'HubSpot Sandbox',
      eventType: 'association.change v4 (contact linked to household)',
      externalId: 'sbx-assoc-720031',
      effectiveDate: '2026-07-01',
      householdGroupId: 'hh-ortega-01',
    },
  },
  'prop-wf3-002': {
    initiator: householdJob,
    stateTimes: ['2026-11-20T00:30:09Z', '2026-11-20T00:34:41Z', '2026-11-20T00:58:15Z', '2026-11-20T01:00:00Z'],
    crmEvent: {
      source: 'HubSpot Sandbox',
      eventType: 'association.change v4 (contact linked to household)',
      externalId: 'sbx-assoc-720058',
      effectiveDate: '2026-07-01',
      householdGroupId: 'hh-merritt-01',
    },
  },
  'prop-wf3-003': {
    initiator: householdJob,
    stateTimes: ['2026-11-19T10:21:33Z', '2026-11-19T10:26:05Z', '2026-11-19T10:57:48Z', '2026-11-19T11:00:00Z'],
    crmEvent: {
      source: 'HubSpot Sandbox',
      eventType: 'quarterly AUM breakpoint check',
      externalId: 'sbx-assoc-719964',
      effectiveDate: '2026-04-01',
      householdGroupId: 'hh-sato-01',
    },
  },
};

// ---- policy gate -------------------------------------------------------------------------------------------

export type GateStatus = 'pass' | 'fail' | 'wait';

export interface GateCheck {
  id: string;
  label: string;
  status: GateStatus;
  detail: string;
}

export interface Approver {
  id: string;
  name: string;
  role: string;
}

function findClausePage(contract: Contract, clauseId: string): number | null {
  const page = contract.pages.find((pg) => pg.paragraphs.some((p) => p.id === clauseId));
  return page ? page.number : null;
}

/** Computes every gate check from the proposal. Nothing here is a constant result. */
export function evaluateGate(
  proposal: Proposal,
  contract: Contract | undefined,
  approver: Approver,
): GateCheck[] {
  const policy = GOVERNANCE_POLICY;
  const gov = PROPOSAL_GOVERNANCE[proposal.id];
  const variance = proposal.recompute.varianceCents;
  const debit = proposal.proposedEntries.filter((e) => e.direction === 'debit').reduce((s, e) => s + e.cents, 0);
  const credit = proposal.proposedEntries.filter((e) => e.direction === 'credit').reduce((s, e) => s + e.cents, 0);

  const clausePage = contract ? findClausePage(contract, proposal.clauseParaId) : null;
  const balanced =
    proposal.proposedEntries.length === 0 ? variance === 0 : debit === credit && debit === variance;

  const checks: GateCheck[] = [
    {
      id: 'citation',
      label: 'Citation present',
      status: clausePage !== null ? 'pass' : 'fail',
      detail:
        clausePage !== null
          ? `Clause ${proposal.clauseParaId} found on page ${clausePage}`
          : `Clause ${proposal.clauseParaId} is not in the contract`,
    },
    {
      id: 'confidence',
      label: 'Confidence at or above the floor',
      status: proposal.confidence >= policy.confidenceFloorPct ? 'pass' : 'fail',
      detail: `${proposal.confidence}% against a floor of ${policy.confidenceFloorPct}%`,
    },
    {
      id: 'balanced',
      label: 'Recompute balanced',
      status: balanced ? 'pass' : 'fail',
      detail:
        proposal.proposedEntries.length === 0
          ? 'No entry; adjustment is $0.00'
          : `Debits ${usd(debit)} equal credits ${usd(credit)} and the adjustment ${usd(variance)}`,
    },
    {
      id: 'amount',
      label: 'Amount within threshold',
      status: variance <= policy.amountLimitCents ? 'pass' : 'fail',
      detail: `${usd(variance)} against a single-approver limit of ${usd(policy.amountLimitCents)}`,
    },
    {
      id: 'maker-checker',
      label: 'Approver is not the initiator',
      status: gov && gov.initiator.id !== approver.id ? 'pass' : 'fail',
      detail: gov
        ? `Initiated by ${gov.initiator.name}; approver ${approver.name}`
        : 'No initiator recorded for this proposal',
    },
  ];

  if (proposal.workflowId === 'wf3') {
    const needsSecond = variance > policy.dualControlAboveCents;
    checks.push({
      id: 'dual-control',
      label: 'Dual control above the threshold',
      status: needsSecond ? 'wait' : 'pass',
      detail: needsSecond
        ? `${usd(variance)} is above ${usd(policy.dualControlAboveCents)}: a second approver must also sign. This prototype records one approver.`
        : `${usd(variance)} is at or below ${usd(policy.dualControlAboveCents)}: one approver is enough`,
    });
  }

  return checks;
}

export function needsDualControl(proposal: Proposal): boolean {
  return proposal.workflowId === 'wf3' && proposal.recompute.varianceCents > GOVERNANCE_POLICY.dualControlAboveCents;
}

// ---- state timeline ----------------------------------------------------------------------------------------

export type TimelineStatus = 'done' | 'current' | 'upcoming' | 'blocked';

export interface TimelineStep {
  key: string;
  label: string;
  status: TimelineStatus;
  at?: string;
  note?: string;
}

/** Index of the pending-approval state in each workflow's tracked states. */
const PENDING_INDEX: Record<WorkflowId, number> = { wf1: 4, wf2: 3, wf3: 3 };

/**
 * One step per tracked state for the proposal's workflow. States reached before sign-off carry seeded
 * timestamps; the sign-off state is current while the proposal is open; later states are upcoming.
 */
export function buildTimeline(proposal: Proposal, workflow: Workflow | undefined): TimelineStep[] {
  const states = workflow?.states ?? [];
  const times = PROPOSAL_GOVERNANCE[proposal.id]?.stateTimes ?? [];
  const pendingAt = PENDING_INDEX[proposal.workflowId];
  const steps: TimelineStep[] = [];

  states.forEach((label, i) => {
    const key = `${proposal.id}-${i}`;
    if (i < pendingAt) {
      steps.push({ key, label, status: 'done', at: times[i] });
      return;
    }
    if (i === pendingAt) {
      if (proposal.status === 'pending') steps.push({ key, label, status: 'current', at: times[i] });
      else if (proposal.status === 'escalated') {
        steps.push({ key, label, status: 'current', at: times[i], note: 'Escalated for a second look' });
      } else steps.push({ key, label, status: 'done', at: times[i] });
      return;
    }
    if (proposal.status === 'posted') {
      if (i === pendingAt + 1) {
        steps.push({ key, label, status: 'done', at: proposal.decidedAt, note: proposal.receiptId ? `Receipt ${proposal.receiptId}` : undefined });
      } else steps.push({ key, label, status: 'upcoming' });
      return;
    }
    if (proposal.status === 'rejected') {
      if (i === pendingAt + 1) {
        steps.push({
          key: `${key}-rejected`,
          label: 'Rejected by reviewer',
          status: 'blocked',
          at: proposal.decidedAt,
          note: proposal.receiptId ? `Receipt ${proposal.receiptId}` : undefined,
        });
      }
      steps.push({ key, label, status: 'upcoming', note: 'Not reached' });
      return;
    }
    steps.push({ key, label, status: 'upcoming' });
  });

  return steps;
}

// ---- clocks and CRM cross-checks ----------------------------------------------------------------------------

const DAY_MS = 86_400_000;

function utcDay(iso: string): number {
  const d = new Date(iso);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** Whole calendar days from `fromIso` to `toIso`, by UTC date. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((utcDay(toIso) - utcDay(fromIso)) / DAY_MS);
}

/** Days since the termination took effect, stopped at the decision time once the proposal is decided. */
export function daysSinceTermination(proposal: Proposal): number | null {
  const ev = PROPOSAL_GOVERNANCE[proposal.id]?.crmEvent;
  if (proposal.workflowId !== 'wf2' || !ev) return null;
  const until = proposal.decidedAt ?? DEMO_AS_OF;
  return daysBetween(ev.effectiveDate, until);
}

/** Last calendar day of a quarter as an ISO date. */
export function quarterEndIso(year: number, quarter: 1 | 2 | 3 | 4): string {
  const ends: Record<number, string> = { 1: '03-31', 2: '06-30', 3: '09-30', 4: '12-31' };
  return `${year}-${ends[quarter]}`;
}
