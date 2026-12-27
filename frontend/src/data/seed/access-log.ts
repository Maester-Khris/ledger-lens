import type { RoleId } from '../scope';
import { SCOPED_CHAT_EXAMPLES } from '../scope';

/**
 * Seeded Access log rows (illustrative). The first five mirror SCOPED_CHAT_EXAMPLES exactly (question, role, time,
 * answer id, households touched). `touched: 'wide-variance'` is resolved on the page with householdsWithVarianceAbove,
 * so the log and the Dashboard can never disagree. Model and prompt labels are the registry labels.
 */
export type AccessOutcome = 'answered' | 'denied' | 'asked which one' | 'not used: unassigned';
export interface AccessLogRow {
  id: string;
  at: string;
  user: string;
  role: RoleId;
  question: string;
  /** Household ids touched, or a marker the page resolves. */
  touched: string[] | 'wide-variance';
  /** Households asked for but not touched (denied queries). */
  requested?: string[];
  model: string;
  prompt: string;
  answerId: string;
  outcome: AccessOutcome;
  kind: 'Chat' | 'Export scope';
}

const ex = (id: string) => SCOPED_CHAT_EXAMPLES.find((e) => e.id === id)!;
const MODEL = 'extractor-sim-2';
const PROMPT = 'p-2026-11';
const OLD_MODEL = 'extractor-sim-1.1';
const OLD_PROMPT = 'p-2026-10';

export const ACCESS_LOG_ROWS: AccessLogRow[] = [
  { id: 'al-0412', at: ex('ex-household').at, user: 'Advisor (assigned)', role: ex('ex-household').role, question: ex('ex-household').question,
    touched: ex('ex-household').touched, model: MODEL, prompt: PROMPT, answerId: ex('ex-household').answerId, outcome: 'answered', kind: 'Chat' },
  { id: 'al-0413', at: ex('ex-wide').at, user: 'Ines Park', role: ex('ex-wide').role, question: ex('ex-wide').question,
    touched: 'wide-variance', model: MODEL, prompt: PROMPT, answerId: ex('ex-wide').answerId, outcome: 'answered', kind: 'Chat' },
  { id: 'al-0414', at: ex('ex-ambiguous').at, user: 'Priya Nair', role: ex('ex-ambiguous').role, question: ex('ex-ambiguous').question,
    touched: ex('ex-ambiguous').touched, model: MODEL, prompt: PROMPT, answerId: ex('ex-ambiguous').answerId, outcome: 'asked which one', kind: 'Chat' },
  { id: 'al-0415', at: ex('ex-denied').at, user: 'Advisor (assigned)', role: ex('ex-denied').role, question: ex('ex-denied').question,
    touched: [], requested: ['pemberton'], model: MODEL, prompt: PROMPT, answerId: ex('ex-denied').answerId, outcome: 'denied', kind: 'Chat' },
  { id: 'al-0416', at: ex('ex-unassigned').at, user: 'Ines Park', role: ex('ex-unassigned').role, question: ex('ex-unassigned').question,
    touched: [], model: MODEL, prompt: PROMPT, answerId: ex('ex-unassigned').answerId, outcome: 'not used: unassigned', kind: 'Chat' },
  { id: 'al-0417', at: '2026-11-20T11:05:00Z', user: 'Marcus Webb', role: 'compliance', question: 'Which clause covers a refund on termination for this household?',
    touched: ['vance'], model: MODEL, prompt: PROMPT, answerId: 'ans-0417', outcome: 'answered', kind: 'Chat' },
  { id: 'al-0418', at: '2026-11-20T11:27:00Z', user: 'Advisor (assigned)', role: 'advisor', question: 'List the fee tiers for this household.',
    touched: ['lindqvist'], model: MODEL, prompt: PROMPT, answerId: 'ans-0418', outcome: 'answered', kind: 'Chat' },
  { id: 'al-0419', at: '2026-11-20T12:03:00Z', user: 'Ines Park', role: 'billing', question: 'Export scope check: posted proposals for two households.',
    touched: ['ortega', 'reyes'], model: OLD_MODEL, prompt: OLD_PROMPT, answerId: 'ans-0419', outcome: 'answered', kind: 'Export scope' },
  { id: 'al-0420', at: '2026-11-20T12:41:00Z', user: 'Advisor (assigned)', role: 'advisor', question: 'What is the billing start date for this household?',
    touched: ['hartwell'], model: MODEL, prompt: PROMPT, answerId: 'ans-0420', outcome: 'answered', kind: 'Chat' },
];
