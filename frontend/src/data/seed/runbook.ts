import { buildChain } from '../../lib/hash';

/** Seeded, illustrative drill for the Runbook page. Nothing here is processed live. */

export const DRILL_DATE = '2026-11-12';
export const DRILL_TOTAL_SECONDS = 108;

export const INCIDENT = {
  id: 'inc-2026-0007',
  date: DRILL_DATE,
  workflowId: 'wf1' as const,
  summary:
    'Three Fee-schedule correction proposals in a row cite a clause that does not match the extracted rate. The reviewer stops signing and reports it.',
  cause: 'The extractor read a footnote in a rate table as the rate. Code flagged the variance, so nothing had posted.',
};

export interface DrillStep {
  n: number;
  title: string;
  detail: string;
  /** Seconds after the incident was opened. */
  atSeconds: number;
  expect: string;
}

export const DRILL_STEPS: DrillStep[] = [
  { n: 1, title: 'Open the incident', detail: 'Write down what the reviewer saw, with the proposal ids. Open the Sign-off queue and stop signing.', atSeconds: 0, expect: 'Incident opened, receipt written.' },
  { n: 2, title: 'Flip the kill switch for one workflow', detail: 'On Workflows, switch off posting for Fee-schedule correction only. The other two workflows keep running.', atSeconds: 20, expect: 'Fee-schedule correction shows PAUSED.' },
  { n: 3, title: 'Confirm the queue is paused', detail: 'Try to sign a proposal. The sign-off is refused with "Workflow paused by kill switch". Check the Ledger: no new entry.', atSeconds: 45, expect: 'Nothing posts while the switch is on.' },
  { n: 4, title: 'Recover', detail: 'Re-run the extraction on the three proposals, correct the rate in the evidence view, and run `ledgerlens verify` on the chain.', atSeconds: 80, expect: 'Verify passes. Amounts match the cited clause.' },
  { n: 5, title: 'Re-enable and record', detail: 'Switch posting back on. Confirm the next signed proposal posts and its receipt links to the previous one.', atSeconds: 108, expect: 'Switch off, receipt written, queue moving.' },
];

export const CHECKLIST: string[] = [
  'Stop signing proposals for the affected workflow.',
  'Switch the kill switch on for that workflow only.',
  'Check the Ledger: no new posting appears.',
  'Note the proposal ids and the clause they cite.',
  'Fix the cause, then run `ledgerlens verify`.',
  'Switch the kill switch off and sign one proposal.',
  'Check the new receipt links to the one before it.',
];

/** Drill receipts: same hash-chained form as the receipts in the app (id, chain, seq, prevHash, hash). */
export const DRILL_RECEIPTS = buildChain('drill', [
  { id: 'rcpt-drill-0001', body: { incidentId: 'inc-2026-0007', workflowId: 'wf1', event: 'incident_opened', actorId: 'rev-ines', atSeconds: 0 } },
  { id: 'rcpt-drill-0002', body: { incidentId: 'inc-2026-0007', workflowId: 'wf1', event: 'kill_switch_on', actorId: 'rev-ines', atSeconds: 20 } },
  { id: 'rcpt-drill-0003', body: { incidentId: 'inc-2026-0007', workflowId: 'wf1', event: 'queue_paused_no_postings', actorId: 'rev-ines', atSeconds: 45 } },
  { id: 'rcpt-drill-0004', body: { incidentId: 'inc-2026-0007', workflowId: 'wf1', event: 'recovered_verify_passed', actorId: 'rev-ines', atSeconds: 80 } },
  { id: 'rcpt-drill-0005', body: { incidentId: 'inc-2026-0007', workflowId: 'wf1', event: 'kill_switch_off', actorId: 'rev-ines', atSeconds: 108 } },
]);
