import type { WorkflowId } from '../types';

/** One past seeded-wrong proposal, revealed after the reviewer decided. Illustrative: no real reviewers or decisions. */
export interface RevealedCanary {
  id: string;
  workflowId: WorkflowId;
  /** Short name of the planted error. */
  mistake: string;
  /** What the wrong proposal did, in one plain sentence. */
  detail: string;
  /** Reviewer id from the store (rev-ines, rev-marcus, rev-priya, rev-tom). */
  reviewerId: string;
  outcome: 'caught' | 'missed';
  /** Whole seconds the reviewer took. */
  decisionSeconds: number;
  /** Date of the decision (illustrative). */
  revealedOn: string;
}

export const REVEALED_CANARIES: readonly RevealedCanary[] = [
  {
    id: 'rc-wf1-cliff',
    workflowId: 'wf1',
    mistake: 'Cliff rate instead of marginal brackets',
    detail: 'Applied one rate to the whole balance where the contract sets marginal brackets.',
    reviewerId: 'rev-ines',
    outcome: 'caught',
    decisionSeconds: 52,
    revealedOn: '2026-10-06',
  },
  {
    id: 'rc-wf1-sweep',
    workflowId: 'wf1',
    mistake: 'Cash sweep included in billable assets',
    detail: 'Counted cash sweep balances that the contract excludes from billable assets.',
    reviewerId: 'rev-marcus',
    outcome: 'missed',
    decisionSeconds: 9,
    revealedOn: '2026-10-14',
  },
  {
    id: 'rc-wf2-notice',
    workflowId: 'wf2',
    mistake: 'Notice date used instead of effective date',
    detail: 'Counted days from the termination notice date where the clause says effective date.',
    reviewerId: 'rev-priya',
    outcome: 'caught',
    decisionSeconds: 47,
    revealedOn: '2026-10-09',
  },
  {
    id: 'rc-wf2-minfee',
    workflowId: 'wf2',
    mistake: 'Minimum fee ignored',
    detail: 'Refunded the full prorated amount and skipped the contract minimum fee.',
    reviewerId: 'rev-tom',
    outcome: 'caught',
    decisionSeconds: 38,
    revealedOn: '2026-10-20',
  },
  {
    id: 'rc-wf2-offbyone',
    workflowId: 'wf2',
    mistake: 'Off by one day at the boundary',
    detail: 'Counted the days remaining one day short by mixing inclusive and exclusive ends.',
    reviewerId: 'rev-tom',
    outcome: 'missed',
    decisionSeconds: 11,
    revealedOn: '2026-10-27',
  },
  {
    id: 'rc-wf3-blended',
    workflowId: 'wf3',
    mistake: 'Blended rate instead of tiered',
    detail: 'Applied one blended rate where the clause calls for tiered brackets.',
    reviewerId: 'rev-priya',
    outcome: 'caught',
    decisionSeconds: 61,
    revealedOn: '2026-10-12',
  },
  {
    id: 'rc-wf3-lookback',
    workflowId: 'wf3',
    mistake: 'Look-back started at detection date',
    detail: 'Started the look-back at the day the change was detected, not the household effective date.',
    reviewerId: 'rev-ines',
    outcome: 'caught',
    decisionSeconds: 58,
    revealedOn: '2026-10-22',
  },
  {
    id: 'rc-wf3-equal',
    workflowId: 'wf3',
    mistake: 'Equal split instead of pro-rata allocation',
    detail: 'Split the rebate equally across accounts instead of pro-rata by balance.',
    reviewerId: 'rev-marcus',
    outcome: 'missed',
    decisionSeconds: 13,
    revealedOn: '2026-11-03',
  },
];
