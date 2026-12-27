import type { SeedFragment } from '../types';

export interface UptimeDay {
  date: string;
  uptimePct: number;
  state: 'ok' | 'degraded';
  note?: string;
}

export interface StepDuration {
  step: string;
  p50Sec: number;
  p95Sec: number;
  kind: 'Deterministic code' | 'Model extraction' | 'Storage';
}

const UPTIME_DAYS: UptimeDay[] = [
  { date: '2026-10-22', uptimePct: 100, state: 'ok' },
  { date: '2026-10-23', uptimePct: 100, state: 'ok' },
  { date: '2026-10-24', uptimePct: 100, state: 'ok' },
  { date: '2026-10-25', uptimePct: 100, state: 'ok' },
  { date: '2026-10-26', uptimePct: 100, state: 'ok' },
  { date: '2026-10-27', uptimePct: 100, state: 'ok' },
  { date: '2026-10-28', uptimePct: 100, state: 'ok' },
  { date: '2026-10-29', uptimePct: 100, state: 'ok' },
  { date: '2026-10-30', uptimePct: 100, state: 'ok' },
  { date: '2026-10-31', uptimePct: 100, state: 'ok' },
  { date: '2026-11-01', uptimePct: 100, state: 'ok' },
  { date: '2026-11-02', uptimePct: 100, state: 'ok' },
  { date: '2026-11-03', uptimePct: 100, state: 'ok' },
  {
    date: '2026-11-04',
    uptimePct: 98.2,
    state: 'degraded',
    note: '26 min webhook queue delay during sandbox replay; zero missed postings.',
  },
  { date: '2026-11-05', uptimePct: 100, state: 'ok' },
  { date: '2026-11-06', uptimePct: 100, state: 'ok' },
  { date: '2026-11-07', uptimePct: 100, state: 'ok' },
  { date: '2026-11-08', uptimePct: 100, state: 'ok' },
  { date: '2026-11-09', uptimePct: 100, state: 'ok' },
  { date: '2026-11-10', uptimePct: 100, state: 'ok' },
  { date: '2026-11-11', uptimePct: 100, state: 'ok' },
  { date: '2026-11-12', uptimePct: 100, state: 'ok' },
  { date: '2026-11-13', uptimePct: 100, state: 'ok' },
  { date: '2026-11-14', uptimePct: 100, state: 'ok' },
  { date: '2026-11-15', uptimePct: 100, state: 'ok' },
  { date: '2026-11-16', uptimePct: 100, state: 'ok' },
  { date: '2026-11-17', uptimePct: 100, state: 'ok' },
  { date: '2026-11-18', uptimePct: 100, state: 'ok' },
  { date: '2026-11-19', uptimePct: 100, state: 'ok' },
  { date: '2026-11-20', uptimePct: 100, state: 'ok' },
];

const STEP_DURATIONS: StepDuration[] = [
  { step: 'Document parse and tokenise', p50Sec: 8.8, p95Sec: 15.4, kind: 'Deterministic code' },
  { step: 'Fee-schedule term extraction', p50Sec: 14.8, p95Sec: 31.2, kind: 'Model extraction' },
  { step: 'Verification by a second reading', p50Sec: 2.7, p95Sec: 6.1, kind: 'Model extraction' },
  { step: 'Index for search', p50Sec: 1.6, p95Sec: 3.2, kind: 'Storage' },
  { step: 'Deterministic fee recompute and balance check', p50Sec: 0.01, p95Sec: 0.03, kind: 'Deterministic code' },
  { step: 'SHA-256 receipt chain append', p50Sec: 0.02, p95Sec: 0.06, kind: 'Storage' },
];

/** Public pages seed: system status, evaluation results, and dated 2026 changelog. */
export const pub: SeedFragment = {
  status: {
    uptimePct: 99.94,
    extractionP50Ms: 14800,
    extractionP95Ms: 31200,
    deterministicPassPct: 100,
    syncs: [
      {
        name: 'Plaid Sandbox',
        label: 'Custodian holdings and billable valuation feed (Sandbox)',
        ok: true,
        lastAt: '2026-11-20T11:45:00Z',
      },
      {
        name: 'HubSpot Sandbox',
        label: 'Deal-stage termination webhooks and household links (Sandbox)',
        ok: true,
        lastAt: '2026-11-20T11:52:00Z',
      },
      {
        name: 'QuickBooks Sandbox',
        label: 'Credit memo, journal entry, and refund receipt write-back (Sandbox)',
        ok: true,
        lastAt: '2026-11-20T11:55:00Z',
      },
    ],
    lastCronAt: '2026-11-20T11:00:00Z',
    extra: {
      monitorSource: 'External synthetic probe (60 s interval, US-East)',
      uptimeDays: UPTIME_DAYS,
      stepDurations: STEP_DURATIONS,
    },
  },

  evals: {
    datasets: [
      {
        id: 'eval-extraction-102',
        label: 'Extraction fields, 102 contracts',
        cases: 102,
        metrics: [
          { name: 'Field-level exact match (rates, breakpoints, day-count)', value: 97.6, unit: '%' },
          { name: 'Household breakpoint recall (post-v1.4)', value: 96.0, unit: '%' },
          { name: 'Deterministic recompute agreement', value: 100.0, unit: '%' },
        ],
        note: 'Corpus of 102 US SEC advisory agreements. Fields below the confidence floor stay in human review before any proposal can post.',
      },
      {
        id: 'eval-chat-277',
        label: 'Corpus-wide chat, 277 cases',
        cases: 277,
        metrics: [
          { name: 'Citation-grounded answer accuracy', value: 79.4, unit: '%' },
          { name: 'Clause span citation precision', value: 94.2, unit: '%' },
          { name: 'Arithmetic delegated to calculator', value: 100.0, unit: '%' },
        ],
        note: '277 billing and contract questions across the same 102-agreement US corpus, including out-of-corpus and false-premise prompts.',
      },
    ],
    weaknesses: [
      {
        title: 'False-premise questions: 55%',
        value: '55% refusal rate',
        fix: 'Add a pre-answer premise check that verifies every assumed term against retrieved contract spans before drafting, refusing whenever a premise is absent.',
        fixDate: '2026-12-04',
      },
      {
        title: 'Unconfirmed fields held for review: 817 fields',
        value: '817 queued across 102 contracts',
        fix: 'Improve multi-column fee table and footnote parsing so standard schedules clear confidence checks without loosening the human gate on ambiguous tiers.',
        fixDate: '2026-12-11',
      },
      {
        title: 'Unseen addendum layouts',
        value: 'Held for manual entry',
        fix: 'Any fee addendum outside verified clause patterns is flagged as unconfirmed and blocked from automated proposal generation until a reviewer enters the terms.',
        fixDate: '2026-12-18',
      },
    ],
    extra: {
      evaluatedAt: '2026-11-18',
      corpusLabel: '102 synthetic US SEC advisory agreements',
    },
  },

  changelog: [
    {
      version: 'v1.4',
      date: '2026-11-14',
      title: 'Household breakpoint fixed; extraction recall 91% to 96%',
      detail: 'Separated marginal bracket slices from cliff rates during household aggregation extraction and fixed pro-rata rebate allocation by account AUM.',
      evalDelta: 'Household extraction recall: 91% to 96% (102 contracts)',
    },
    {
      version: 'v1.3',
      date: '2026-10-22',
      title: 'Actual calendar-day proration enforced for termination refunds',
      detail: 'Replaced 30/360 shortcut detection with exact calendar day counts per quarter (89/90/91/92) and added a gate that escalates agreements silent on day-count basis.',
      evalDelta: 'Termination refund check pass rate: 94.1% to 100.0%',
    },
    {
      version: 'v1.2',
      date: '2026-09-29',
      title: 'Cash-sweep exclusion wired into billable AUM recompute',
      detail: 'Extracted Section 4.2 excluded-asset language into structured inputs so cash sweep balances are subtracted before marginal fee calculation.',
      evalDelta: 'Extraction field exact match: 95.8% to 97.6% (102 contracts)',
    },
    {
      version: 'v1.1',
      date: '2026-09-08',
      title: 'SHA-256 hash-chained receipts and offline verifier script',
      detail: 'Every approved, corrected, or rejected proposal writes a canonical integer-cent receipt chained to the prior workflow hash, verifiable offline with node verify.mjs.',
      evalDelta: 'Replay tamper detection: 100% (48 of 48 cases)',
    },
    {
      version: 'v1.0',
      date: '2026-08-01',
      title: 'Initial governed billing-control release for US advisory agreements',
      detail: 'Shipped the deterministic fee recompute engine, human review queue with clause highlights, and sandbox integrations for Plaid, HubSpot, and QuickBooks.',
      evalDelta: 'Baseline corpus-wide chat accuracy: 79.4% (277 cases)',
    },
  ],
};
