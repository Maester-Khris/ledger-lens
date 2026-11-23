import type { SeedFragment } from '../types';

/**
 * Lane-owned seed fragment for Workflows & Versions.
 * Replaces core-min's minimal wf1 in place (same id) and adds wf2 and wf3.
 * Exactly 3 workflows and 6 versions total (wf1: 3, wf2: 2, wf3: 1).
 */
export const workflows: SeedFragment = {
  workflows: [
    {
      id: 'wf1',
      name: 'Fee-billing schedule correction',
      trigger: 'Quarterly pre-bill audit schedule or contract upload',
      rule: 'Recompute expected quarterly fee from extracted rate schedule and billable AUM (excluding contractually exempt cash sweep balances); flag basis-point variance against the billing schedule in effect.',
      approverRole: 'Billing Controller',
      states: [
        'Contract uploaded',
        'Terms extracted',
        'Recompute complete',
        'Variance flagged',
        'Pending Billing Controller approval',
        'Committed to ledger & QuickBooks',
        'Synced to HubSpot',
      ],
      owner: 'Billing Operations',
      killSwitch: false,
      versions: [
        {
          id: 'wf1-v1.0',
          label: 'v1.0',
          calculatorVersion: 'calc-1.0.0',
          promptVersion: 'p-2026-08',
          modelId: 'extractor-sim-1',
          releasedAt: '2026-08-01',
          state: 'retired',
        },
        {
          id: 'wf1-v1.1',
          label: 'v1.1',
          calculatorVersion: 'calc-1.1.0',
          promptVersion: 'p-2026-10',
          modelId: 'extractor-sim-1.1',
          releasedAt: '2026-10-05',
          state: 'live',
        },
        {
          id: 'wf1-v1.2',
          label: 'v1.2',
          calculatorVersion: 'calc-1.2.0',
          promptVersion: 'p-2026-11',
          modelId: 'extractor-sim-2',
          releasedAt: '2026-11-18',
          state: 'candidate',
          shadowDiff: {
            replayed: 148,
            wouldFlip: 4,
            byFeeType: [
              { feeType: 'Marginal tiered AUM', flips: 2 },
              { feeType: 'Cash-sweep exclusion', flips: 2 },
              { feeType: 'Cliff breakpoint schedule', flips: 0 },
            ],
          },
        },
      ],
    },
    {
      id: 'wf2',
      name: 'Unearned prepaid fee refund on termination',
      trigger: 'HubSpot webhook (deal stage changed to closed-lost with termination effective date)',
      rule: 'Compute unearned refund as prepaid fee times remaining calendar days divided by exact days in the quarter (89, 90, 91, or 92 — never 30/360). Notice periods, minimum fees, and day-count rules come from the cited clause; silent clauses escalate to a reviewer.',
      approverRole: 'Chief Compliance Officer or Finance Lead',
      states: [
        'Termination detected',
        'Clause extracted',
        'Proration computed',
        'Pending CCO approval',
        'Approved & committed',
        'Refund settled',
      ],
      owner: 'Compliance Operations',
      killSwitch: false,
      versions: [
        {
          id: 'wf2-v1.0',
          label: 'v1.0',
          calculatorVersion: 'calc-1.0.2',
          promptVersion: 'p-2026-09',
          modelId: 'extractor-sim-1',
          releasedAt: '2026-09-10',
          state: 'live',
        },
        {
          id: 'wf2-v1.1',
          label: 'v1.1',
          calculatorVersion: 'calc-1.1.0',
          promptVersion: 'p-2026-11',
          modelId: 'extractor-sim-2',
          releasedAt: '2026-11-16',
          state: 'candidate',
          shadowDiff: {
            replayed: 64,
            wouldFlip: 2,
            byFeeType: [
              { feeType: 'Prepaid quarterly (actual calendar days)', flips: 1 },
              { feeType: 'Minimum fee floor override', flips: 1 },
              { feeType: 'Effective-date cutoff boundary', flips: 0 },
            ],
          },
        },
      ],
    },
    {
      id: 'wf3',
      name: 'Household tier-breakpoint rebate',
      trigger: 'HubSpot household association change or quarterly AUM breakpoint check',
      rule: 'Sum billable AUM across active accounts sharing a household group ID at billing cut-off, apply marginal or cliff tier schedule, subtract from billed fees, and allocate the rebate pro rata by account AUM from the later of household effective date or contract date.',
      approverRole: 'Compliance Officer (dual control above threshold)',
      states: [
        'Breakpoint crossed or household linked',
        'Tier table extracted',
        'Household rebate computed',
        'Pending Compliance approval',
        'Committed to ledger & QuickBooks',
        'Applied to next invoice',
      ],
      owner: 'Client Billing Operations',
      killSwitch: false,
      versions: [
        {
          id: 'wf3-v1.0',
          label: 'v1.0',
          calculatorVersion: 'calc-1.1.0',
          promptVersion: 'p-2026-10',
          modelId: 'extractor-sim-1.1',
          releasedAt: '2026-10-22',
          state: 'live',
        },
      ],
    },
  ],
};
