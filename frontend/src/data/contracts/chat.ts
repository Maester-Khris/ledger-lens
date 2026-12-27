/**
 * Scripted chat answers: the nine version-C questions (three per workflow) plus six more. Every figure in an answer
 * is produced here by `lib/calc` at seed-build time, never typed by hand, and every answer cites the clause it rests on.
 * Scripts are tried in order; the first whose keyword groups all match wins. Off-corpus questions match none and
 * fall through to the refusal in the store.
 */
import type { Citation } from '../../api';
import { blendedBps, cliffFeeCents, daysInQuarter, marginalFeeCents, prorateRefundCents, quarterlyFromAnnualCents } from '../../lib/calc';
import { usd } from '../recompute';
import { headlineProposal, wf3Proposal } from '../seed/core-min';
import type { ChatScript, Contract } from '../types';
import { CONTRACTS_ALL, docIdForContract } from './history';
import { SPECS } from './synthetic';

const contracts = new Map<string, Contract>(CONTRACTS_ALL.map((c) => [c.id, c]));

function cite(contractId: string, paraId: string): Citation {
  const c = contracts.get(contractId) as Contract;
  const page = c.pages.find((p) => p.paragraphs.some((x) => x.id === paraId)) as Contract['pages'][number];
  const para = page.paragraphs.find((x) => x.id === paraId) as Contract['pages'][number]['paragraphs'][number];
  return {
    id: `cit-${contractId}-${paraId}`, kind: 'element', document_id: docIdForContract(contractId), document_title: c.title, version: 1,
    page: page.number, section: para.heading, quote: para.text,
  };
}

const spec = (n: number) => SPECS.find((s) => s.n === n) as (typeof SPECS)[number];
const bps = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

// ---- computed answers ----------------------------------------------------------------------------------------------

function blendedAnswer(): string {
  const aum = 240_000_000;
  const tiers = headlineProposal.inputs.kind === 'wf1' ? headlineProposal.inputs.tiers : [];
  const fee = marginalFeeCents(aum, tiers);
  const lines = tiers.map((t) => {
    const slice = Math.max(0, Math.min(aum, t.capCents ?? aum) - t.floorCents);
    return `- ${usd(slice)} at ${(t.rateBps / 100).toFixed(2)}% = ${usd(marginalFeeCents(aum, [t]))}`;
  });
  return [
    `At ${usd(aum)} the blended rate is **${bps(blendedBps(fee, aum))} bps**.`,
    '', ...lines, `- Annual fee ${usd(fee)}, which is ${usd(fee)} / ${usd(aum)} = ${bps(blendedBps(fee, aum))} bps`,
    '', 'The brackets are applied to the portion of assets inside each one, as the Fee Schedule clause states.',
  ].join('\n');
}

function whyChargedAnswer(): string {
  const r = headlineProposal.recompute;
  return [
    `The account was billed a flat 1.00% on all assets: **${usd(r.billedCents)}** for the quarter. The agreement on file applies 1.00% only to the first $1,000,000 and **0.70%** above it (not 0.85%), which gives **${usd(r.expectedCents)}**.`,
    '', ...r.trace.map((l) => `- ${l}`),
    '', `The difference is **${usd(r.varianceCents)}** owed back to the client. It is waiting for a person in the review queue.`,
  ].join('\n');
}

function exactRefundAnswer(): string {
  const days = daysInQuarter(2026, 2);
  const refund = prorateRefundCents(1_200_000, 43, days);
  return [
    `The unearned refund is **${usd(refund)}**.`,
    '', `- Q2 2026 has ${days} actual calendar days`,
    '- A May 18 termination leaves 43 of them (May 19 to June 30)',
    `- ${usd(1_200_000)} x 43 / ${days} = ${usd(refund)}, rounded half-up to the cent`,
  ].join('\n');
}

function dayCountAnswer(): string {
  const days = daysInQuarter(2026, 2);
  const actual = prorateRefundCents(1_200_000, 43, days);
  const shortcut = prorateRefundCents(1_200_000, 43, 90);
  return [
    'Actual calendar days govern. The clause says the refund is calculated on "the actual number of calendar days remaining in the billing quarter" and that a 30/360 convention "shall not be used".',
    '', `On a ${usd(1_200_000)} Q2 prepayment with 43 days left: ${usd(actual)} over ${days} actual days, against ${usd(shortcut)} if 90 days were assumed. The difference is ${usd(shortcut - actual)}.`,
  ].join('\n');
}

function householdTierAnswer(): string {
  const r = wf3Proposal.recompute;
  return [
    `For Q2 the three Ortega accounts are aggregated, so the **household total** sets the brackets, not each account on its own.`,
    '', ...r.trace.map((l) => `- ${l}`),
    '', `Billed separately the household paid ${usd(r.billedCents)}; the aggregated schedule gives ${usd(r.expectedCents)}. The **${usd(r.varianceCents)}** difference is rebated pro rata by assets.`,
  ].join('\n');
}

function whitfieldZeroAnswer(): string {
  const s = spec(7);
  const parts = [62_000_000, 31_000_000];
  const total = parts.reduce((a, b) => a + b, 0);
  const aggregated = quarterlyFromAnnualCents(marginalFeeCents(total, s.tiers));
  const separate = parts.reduce((a, p) => a + quarterlyFromAnnualCents(marginalFeeCents(p, s.tiers)), 0);
  return [
    `The Q1 rebate is **${usd(separate - aggregated)}** for two reasons, both checked by the calculator.`,
    '', `- The second account was linked during the quarter, and the agreement starts aggregation on the first day of the following quarter.`,
    `- Even aggregated, the household holds ${usd(total)}, under the $1,000,000 breakpoint, so every dollar is in the first bracket: ${usd(aggregated)} aggregated against ${usd(separate)} billed separately.`,
  ].join('\n');
}

function okaforAnswer(): string {
  const s = spec(3);
  const cliff = cliffFeeCents(s.aumCents, s.tiers);
  const marginal = marginalFeeCents(s.aumCents, s.tiers);
  return [
    'It is a **cliff** schedule: the rate of the bracket that total assets fall in applies to all assets.',
    '', `At ${usd(s.aumCents)}: cliff gives ${usd(cliff)} a year, marginal brackets would give ${usd(marginal)}. Billing on marginal brackets overcharges by ${usd(marginal - cliff)} a year, ${usd(quarterlyFromAnnualCents(marginal) - quarterlyFromAnnualCents(cliff))} a quarter.`,
  ].join('\n');
}

function pembertonAnswer(): string {
  const s = spec(5);
  const fee = marginalFeeCents(s.aumCents, s.tiers);
  const lines = s.tiers.map((t) => {
    const slice = Math.max(0, Math.min(s.aumCents, t.capCents ?? s.aumCents) - t.floorCents);
    return `- ${usd(slice)} at ${(t.rateBps / 100).toFixed(2)}% = ${usd(marginalFeeCents(s.aumCents, [t]))}`;
  });
  return [`At ${usd(s.aumCents)} the Pemberton Foundation annual fee is **${usd(fee)}**, a blended ${bps(blendedBps(fee, s.aumCents))} bps.`, '', ...lines, `- Quarterly fee ${usd(quarterlyFromAnnualCents(fee))}`].join('\n');
}

function nakamuraAnswer(): string {
  const s = spec(8);
  const fee = marginalFeeCents(s.aumCents, s.tiers);
  return `The Nakamura Family LP fee is billed **quarterly in advance** at a flat 0.85%. On ${usd(s.aumCents)} that is ${usd(fee)} a year, ${usd(quarterlyFromAnnualCents(fee))} per quarter, paid at the start of the quarter.`;
}

// ---- the scripts -----------------------------------------------------------------------------------------------

export const CHAT_SCRIPTS: ChatScript[] = [
  { id: 'wf1-blended', keywordGroups: [['blended', 'blend'], ['rate', 'bps']], answer: blendedAnswer(), citations: [cite('ctr-calloway', 'p2-fees')] },
  { id: 'wf1-charged', keywordGroups: [['charged', 'billed'], ['100 bps', '100bps'], ['above', 'contract says']], answer: whyChargedAnswer(), citations: [cite('ctr-calloway', 'p2-fees')] },
  {
    id: 'wf1-household-clause', keywordGroups: [['which clause', 'aggregat'], ['household']],
    answer: 'The household rule is in clause **4.3 Householding** of the Ortega agreement: the accounts are aggregated when applying the fee schedule, and any fee billed above the aggregated amount is rebated pro rata by assets under management.',
    citations: [cite('ctr-ortega-hh', 'p-hh-tiers')],
  },
  { id: 'wf2-exact', keywordGroups: [['exact', 'unearned'], ['refund']], answer: exactRefundAnswer(), citations: [cite('ctr-vance', 'p-term-refund')] },
  { id: 'wf2-daycount', keywordGroups: [['day-count', 'day count', '30/360', 'calendar days'], ['refund', 'basis']], answer: dayCountAnswer(), citations: [cite('ctr-vance', 'p-term-refund')] },
  {
    id: 'wf2-allowed', keywordGroups: [['allow', 'permit'], ['pro-rata', 'pro rata', 'prepaid']],
    answer: 'Yes. On termination the Advisor refunds the unearned portion of any prepaid fee, calculated pro rata on the actual calendar days remaining in the billing quarter after the effective date of termination.',
    citations: [cite('ctr-vance', 'p-term-refund')],
  },
  { id: 'wf3-tier', keywordGroups: [['which tier', 'tier applied'], ['household', 'q2']], answer: householdTierAnswer(), citations: [cite('ctr-ortega-hh', 'p-hh-tiers')] },
  {
    id: 'wf3-spouse', keywordGroups: [['spouse'], ['join', 'added', 'linked']],
    answer: 'The agreement sets the rule, not the date. A related account is aggregated from the **first day of the calendar quarter that follows** the day it is linked to the household. The link date itself is not in the agreement: it is held in the extraction review queue, to be confirmed against the CRM record.',
    citations: [cite('ctr-doc-07', 'p2-household')],
  },
  { id: 'wf3-zero', keywordGroups: [['rebate'], ['zero', 'nothing', 'no rebate']], answer: whitfieldZeroAnswer(), citations: [cite('ctr-doc-07', 'p2-household'), cite('ctr-doc-07', 'p2-fees')] },
  {
    id: 'calloway-notice', keywordGroups: [['notice'], ['terminat']],
    answer: 'Either party may terminate on **thirty days** written notice. Prepaid fees are refunded pro rata on actual calendar days remaining in the billing quarter.',
    citations: [cite('ctr-calloway', 'p3-term')],
  },
  {
    id: 'calloway-excluded', keywordGroups: [['exclud'], ['asset', 'billable', 'cash']],
    answer: 'Cash sweep balances and assets held away from the custodian are **excluded** from billable assets, so they are left out of the AUM the fee is computed on.',
    citations: [cite('ctr-calloway', 'p2-excl')],
  },
  { id: 'okafor-cliff', keywordGroups: [['okafor'], ['cliff', 'marginal', 'calculated']], answer: okaforAnswer(), citations: [cite('ctr-doc-03', 'p2-fees')] },
  { id: 'pemberton-fee', keywordGroups: [['pemberton'], ['fee', 'rate', 'annual']], answer: pembertonAnswer(), citations: [cite('ctr-doc-05', 'p2-fees')] },
  { id: 'nakamura-timing', keywordGroups: [['nakamura'], ['advance', 'arrears', 'billed', 'timing']], answer: nakamuraAnswer(), citations: [cite('ctr-doc-08', 'p2-fees')] },
  {
    id: 'hartwell-law', keywordGroups: [['hartwell'], ['law', 'governed', 'governing']],
    answer: 'The Hartwell Family Trust agreement is governed by the laws of the **State of Delaware**.',
    citations: [cite('ctr-doc-01', 'p3-law')],
  },
];
