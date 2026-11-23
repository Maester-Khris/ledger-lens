/**
 * Chat questions by workflow, and the scripted answers behind them (seeded data, nothing live).
 * Every figure in an answer is computed here with `lib/calc` in whole cents; nothing is typed in as a result.
 * Every answer cites the clause it rests on as a Citation, which the chat screen opens in the document viewer.
 * `answerLocally` returns null for a question it does not script, so the screen can fall through to the store's
 * scripted chat. It refuses a question that names an entity with no indexed contract and says which contract is missing.
 */
import type { Citation } from '../../api';
import { blendedBps, daysInQuarter, marginalFeeCents, prorateRefundCents, quarterlyFromAnnualCents } from '../../lib/calc';
import { CONTRACTS_ALL, docIdForContract } from '../contracts/history';
import { SPECS } from '../contracts/synthetic';
import { usd } from '../recompute';
import { headlineProposal, wf3Proposal } from './core-min';
import type { Contract, WorkflowId } from '../types';

export interface ChatQuestion {
  id: string;
  text: string;
}

export interface ChatQuestionGroup {
  workflow: WorkflowId;
  questions: ChatQuestion[];
}

/** Three questions per workflow, in the order the product page lists them. */
export const CHAT_QUESTION_GROUPS: ChatQuestionGroup[] = [
  {
    workflow: 'wf1',
    questions: [
      { id: 'wf1-blended', text: 'What is the blended rate for this household at $2.4M AUM?' },
      { id: 'wf1-clause', text: 'Which clause defines the household aggregation rule?' },
      { id: 'wf1-charged', text: 'Why was this account charged 100 bps when the contract says 85 bps above $1M?' },
    ],
  },
  {
    workflow: 'wf2',
    questions: [
      { id: 'wf2-allowed', text: 'Does this agreement allow pro-rata refund of prepaid quarterly fees on mid-quarter termination?' },
      { id: 'wf2-daycount', text: 'Which day-count basis governs termination refunds: actual calendar days or 30/360?' },
      { id: 'wf2-exact', text: 'For a May 18 termination on a $12,000 Q2 prepaid fee, what is the exact unearned refund?' },
    ],
  },
  {
    workflow: 'wf3',
    questions: [
      { id: 'wf3-tier', text: 'Which tier applied in Q2 for this household?' },
      { id: 'wf3-spouse', text: "When did the spouse's account join the household?" },
      { id: 'wf3-zero', text: 'Why is the Q1 rebate zero?' },
    ],
  },
];

export interface LocalAnswer {
  outcome: 'answer' | 'refused';
  text: string;
  citations: Citation[];
}

// ---- citations -----------------------------------------------------------------------------------------------------

const contracts = new Map<string, Contract>(CONTRACTS_ALL.map((c) => [c.id, c]));

function cite(contractId: string, paraId: string): Citation {
  const c = contracts.get(contractId) as Contract;
  const page = c.pages.find((p) => p.paragraphs.some((x) => x.id === paraId)) as Contract['pages'][number];
  const para = page.paragraphs.find((x) => x.id === paraId) as Contract['pages'][number]['paragraphs'][number];
  return {
    id: `cit-q-${contractId}-${paraId}`, kind: 'element', document_id: docIdForContract(contractId), document_title: c.title,
    version: 1, page: page.number, section: para.heading, quote: para.text,
  };
}

const bps = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const pct = (rateBps: number): string => `${(rateBps / 100).toFixed(2)}%`;

// ---- computed answers ----------------------------------------------------------------------------------------------

function blended(): LocalAnswer {
  const inputs = headlineProposal.inputs;
  const tiers = inputs.kind === 'wf1' ? inputs.tiers : [];
  const aum = inputs.kind === 'wf1' ? inputs.aumCents : 0;
  const fee = marginalFeeCents(aum, tiers);
  const lines = tiers.map((t) => {
    const slice = Math.max(0, Math.min(aum, t.capCents ?? aum) - t.floorCents);
    return `- ${usd(slice)} at ${pct(t.rateBps)} = ${usd(marginalFeeCents(aum, [t]))}`;
  });
  return {
    outcome: 'answer',
    text: [
      `For the Calloway Household at ${usd(aum)}, the blended rate is **${bps(blendedBps(fee, aum))} bps**.`,
      '', ...lines,
      `- Annual fee ${usd(fee)}; ${usd(fee)} / ${usd(aum)} = ${bps(blendedBps(fee, aum))} bps`,
      '', 'Each bracket applies only to the assets inside it, as the Fee Schedule clause states. Code computed these figures; the assistant did not.',
    ].join('\n'),
    citations: [cite('ctr-calloway', 'p2-fees')],
  };
}

function householdClause(): LocalAnswer {
  return {
    outcome: 'answer',
    text: 'In the Ortega Household agreement the rule is clause **4.3 Householding**. The related accounts are aggregated when the fee schedule is applied, and any fee billed above the aggregated amount is rebated pro rata by assets under management. Open the page to read the clause.',
    citations: [cite('ctr-ortega-hh', 'p-hh-tiers')],
  };
}

function whyCharged(): LocalAnswer {
  const r = headlineProposal.recompute;
  return {
    outcome: 'answer',
    text: [
      'The question assumes 85 bps above $1M. The Calloway agreement on file says **0.70%** above $1,000,000, so that premise does not match the contract.',
      '', `The account was billed a flat 1.00% on all assets: **${usd(r.billedCents)}** for the quarter. The agreement gives **${usd(r.expectedCents)}**.`,
      '', ...r.trace.map((l) => `- ${l}`),
      '', `The difference is **${usd(r.varianceCents)}**, owed back. It is a proposal waiting for sign-off in the review queue; nothing has posted.`,
    ].join('\n'),
    citations: [cite('ctr-calloway', 'p2-fees')],
  };
}

function refundAllowed(): LocalAnswer {
  return {
    outcome: 'answer',
    text: 'Yes. In the Vance Family Trust agreement, on termination the Advisor refunds the unearned part of any prepaid fee, pro rata on the actual calendar days left in the billing quarter after the effective date of termination.',
    citations: [cite('ctr-vance', 'p-term-refund')],
  };
}

const PREPAID_CENTS = 1_200_000;
const DAYS_LEFT = 43; // May 19 to June 30 inclusive: 12 + 30 + 1 = 43 days after a May 18 termination

function dayCount(): LocalAnswer {
  const days = daysInQuarter(2026, 2);
  const actual = prorateRefundCents(PREPAID_CENTS, DAYS_LEFT, days);
  const shortcut = prorateRefundCents(PREPAID_CENTS, DAYS_LEFT, 90);
  return {
    outcome: 'answer',
    text: [
      'Actual calendar days govern. The Vance agreement says the refund uses "the actual number of calendar days remaining in the billing quarter" and that a 30/360 convention "shall not be used".',
      '', `- Q2 2026 has ${days} actual days; ${DAYS_LEFT} remain after May 18`,
      `- On ${usd(PREPAID_CENTS)}: ${usd(actual)} over ${days} actual days, against ${usd(shortcut)} if 90 days were assumed`,
      `- The shortcut would be off by ${usd(shortcut - actual)}`,
    ].join('\n'),
    citations: [cite('ctr-vance', 'p-term-refund')],
  };
}

function exactRefund(): LocalAnswer {
  const days = daysInQuarter(2026, 2);
  const refund = prorateRefundCents(PREPAID_CENTS, DAYS_LEFT, days);
  return {
    outcome: 'answer',
    text: [
      `The exact unearned refund is **${usd(refund)}**.`,
      '', `- Q2 2026 has ${days} actual calendar days (April 30, May 31, June 30)`,
      `- A May 18 termination leaves ${DAYS_LEFT} of them (May 19 to June 30)`,
      `- ${usd(PREPAID_CENTS)} x ${DAYS_LEFT} / ${days} = ${usd(refund)}, rounded half up to the cent`,
      '', 'Code computed the amount. A person still signs off before anything posts.',
    ].join('\n'),
    citations: [cite('ctr-vance', 'p-term-refund')],
  };
}

function tierApplied(): LocalAnswer {
  const r = wf3Proposal.recompute;
  return {
    outcome: 'answer',
    text: [
      'For Q2 the three Ortega Household accounts are aggregated, so the **household total** sets the brackets, not each account alone.',
      '', ...r.trace.map((l) => `- ${l}`),
      '', `Billed separately the household paid ${usd(r.billedCents)}; the aggregated schedule gives ${usd(r.expectedCents)}. The **${usd(r.varianceCents)}** difference is a rebate proposal, split pro rata by assets, waiting for sign-off.`,
    ].join('\n'),
    citations: [cite('ctr-ortega-hh', 'p-hh-tiers')],
  };
}

function spouseJoin(): LocalAnswer {
  return {
    outcome: 'answer',
    text: 'For the Whitfield Household, the agreement sets the rule but not the date. A related account is aggregated from the **first day of the calendar quarter after** the day it is linked to the household. The link date itself is not in the agreement; it sits in the extraction review queue, to be confirmed against the CRM record (HubSpot Sandbox).',
    citations: [cite('ctr-doc-07', 'p2-household')],
  };
}

function q1Zero(): LocalAnswer {
  const s = SPECS.find((x) => x.n === 7) as (typeof SPECS)[number];
  const parts = [62_000_000, 31_000_000];
  const total = parts.reduce((a, b) => a + b, 0);
  const aggregated = quarterlyFromAnnualCents(marginalFeeCents(total, s.tiers));
  const separate = parts.reduce((a, p) => a + quarterlyFromAnnualCents(marginalFeeCents(p, s.tiers)), 0);
  return {
    outcome: 'answer',
    text: [
      `The Whitfield Household Q1 rebate is **${usd(separate - aggregated)}**, for two reasons.`,
      '', '- The second account was linked during the quarter, and the agreement starts aggregation on the first day of the following quarter.',
      `- Even aggregated, the household holds ${usd(total)}, under the $1,000,000 breakpoint, so every dollar is in the first bracket: ${usd(aggregated)} aggregated against ${usd(separate)} billed separately.`,
    ].join('\n'),
    citations: [cite('ctr-doc-07', 'p2-household'), cite('ctr-doc-07', 'p2-fees')],
  };
}

const BUILDERS: Record<string, () => LocalAnswer> = {
  'wf1-blended': blended,
  'wf1-clause': householdClause,
  'wf1-charged': whyCharged,
  'wf2-allowed': refundAllowed,
  'wf2-daycount': dayCount,
  'wf2-exact': exactRefund,
  'wf3-tier': tierApplied,
  'wf3-spouse': spouseJoin,
  'wf3-zero': q1Zero,
};

const normalize = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim();
const BY_TEXT = new Map<string, string>(CHAT_QUESTION_GROUPS.flatMap((g) => g.questions).map((q) => [normalize(q.text), q.id]));

// ---- entity guard --------------------------------------------------------------------------------------------------

const NOT_ENTITIES = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'ledgerlens', 'household', 'trust', 'family',
  'account', 'agreement', 'contract', 'clause', 'fee', 'schedule', 'advisor', 'spouse', 'refund', 'rebate', 'tier', 'quarter',
  'section', 'foundation', 'estate', 'plan', 'retirement', 'llc',
]);
const KNOWN = new Set(
  CONTRACTS_ALL.flatMap((c) => `${c.client} ${c.title}`.toLowerCase().split(/[^a-z]+/)).filter((w) => w.length > 2),
);

/** A capitalised word in the middle of the question that no indexed contract mentions, for example a client name. */
function unknownEntity(question: string): string | null {
  const words = question.match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
  for (let i = 1; i < words.length; i += 1) {
    const w = words[i];
    if (!/^[A-Z][a-z]{2,}$/.test(w)) continue;
    const lower = w.toLowerCase();
    if (NOT_ENTITIES.has(lower) || KNOWN.has(lower)) continue;
    return w;
  }
  return null;
}

/**
 * The scripted answer for one of the nine questions, a refusal that names the missing contract, or null so the
 * store's own scripted chat handles the rest.
 */
export function answerLocally(question: string): LocalAnswer | null {
  const missing = unknownEntity(question);
  if (missing !== null) {
    return {
      outcome: 'refused',
      text: `I cannot answer for ${missing}: no ${missing} advisory agreement is indexed in this demo tenant. The missing contract is the ${missing} agreement. Upload it on Documents, or ask about an indexed agreement.`,
      citations: [],
    };
  }
  const id = BY_TEXT.get(normalize(question));
  return id ? BUILDERS[id]() : null;
}
