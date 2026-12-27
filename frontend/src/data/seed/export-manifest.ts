/**
 * Bundle manifest shown on /export before a bundle is generated, the examiner's verify checklist,
 * and seeded past exports. All of it is seeded demo data: nothing here is processed live.
 */

export interface ManifestEntry {
  /** Path inside the ZIP. A trailing slash means a folder of files. */
  path: string;
  /** What the file or folder lets an examiner prove. */
  proves: string;
}

export interface ManifestGroup {
  id: string;
  title: string;
  entries: ManifestEntry[];
}

export const EXPORT_MANIFEST: ManifestGroup[] = [
  {
    id: 'sources',
    title: 'Source documents',
    entries: [
      { path: 'agreements/', proves: 'The advisory agreements as ingested, each with the clause anchors the proposal cites.' },
      { path: 'fee-schedules/', proves: 'Every fee schedule and each version of it, with the dates it was in force.' },
      { path: 'billing/', proves: 'The billing basis and the account valuations the fee was charged on.' },
    ],
  },
  {
    id: 'work',
    title: 'Recompute and decisions',
    entries: [
      { path: 'worksheets/', proves: 'The recompute worksheet for each proposal, so every amount can be redone by hand.' },
      { path: 'proposals.json', proves: 'Every proposal and its disposition, with approver and timestamp.' },
      { path: 'corrections/', proves: 'The corrections and refunds that were approved and posted, in whole cents.' },
    ],
  },
  {
    id: 'governance',
    title: 'Governance record',
    entries: [
      { path: 'versions.json', proves: 'The model, prompt and calculator versions in force when each proposal was made.' },
      { path: 'canaries.json', proves: 'Canary statistics: how many planted errors were shown to reviewers and how many were caught (illustrative).' },
      { path: 'receipts/', proves: 'The hash-chained receipts, one chain per workflow, with the chain head recorded in the manifest.' },
    ],
  },
  {
    id: 'verifier',
    title: 'Verifier',
    entries: [
      { path: 'verify.mjs', proves: 'The offline verifier. It runs without LedgerLens and without a network.' },
      { path: 'manifest.json', proves: 'The list of every file above, plus the bundle hash that ledgerlens verify checks.' },
    ],
  },
];

export const EXAMINER_CHECKS: { id: string; text: string }[] = [
  { id: 'chain', text: 'Each receipt chain is intact from the genesis receipt to its head.' },
  { id: 'recompute', text: 'Every recompute worksheet matches the amount in its proposal.' },
  { id: 'canary', text: 'Canary statistics are present for the period.' },
  { id: 'hash', text: 'The bundle hash matches the files in the ZIP.' },
];

export interface SeedPastExport {
  id: string;
  createdAt: string;
  from: string;
  to: string;
  workflows: ('wf1' | 'wf2' | 'wf3')[];
  fileCount: number;
}

/** Two earlier exports, shown so the list reads as used. Illustrative. */
export const SEEDED_PAST_EXPORTS: SeedPastExport[] = [
  { id: 'exp-seed-0002', createdAt: '2026-10-02T14:20:00Z', from: '2026-07-01', to: '2026-09-30', workflows: ['wf1', 'wf2', 'wf3'], fileCount: 21 },
  { id: 'exp-seed-0001', createdAt: '2026-07-06T09:05:00Z', from: '2026-04-01', to: '2026-06-30', workflows: ['wf1'], fileCount: 9 },
];
