/**
 * Nine synthetic advisory agreements (ctr-doc-01 .. ctr-doc-09), generated from a small spec so the fee clause text,
 * the extracted terms and the ledger history always agree. Names, firms and amounts are invented.
 * Every agreement has its fee clause in paragraph 'p2-fees' on page 2.
 */
import type { Tier } from '../../lib/calc';
import type { Contract } from '../types';

export interface ContractSpec {
  n: number;
  client: string;
  effective: string; // ISO date
  tiers: Tier[];
  method: 'marginal' | 'cliff';
  billing: 'arrears' | 'advance';
  state: string;
  noticeDays: number;
  /** Present when the agreement aggregates related accounts for the fee schedule. */
  household?: { rule: 'immediate' | 'next-quarter'; members: string[] };
  /** Billable assets used for the fee run history, in cents. */
  aumCents: number;
}

const M = 100_000_000; // $1,000,000 in cents
const m = (x: number): number => Math.round(x * M);
const tier = (floor: number, cap: number | null, bps: number): Tier => ({ floorCents: m(floor), capCents: cap === null ? null : m(cap), rateBps: bps });

export const SPECS: ContractSpec[] = [
  { n: 1, client: 'Hartwell Family Trust', effective: '2023-06-01', tiers: [tier(0, 1.5, 100), tier(1.5, null, 75)], method: 'marginal', billing: 'arrears', state: 'Delaware', noticeDays: 30, aumCents: m(3.1) },
  { n: 2, client: 'Delgado Household', effective: '2024-02-12', tiers: [tier(0, null, 95)], method: 'marginal', billing: 'arrears', state: 'Texas', noticeDays: 30, aumCents: m(0.85) },
  { n: 3, client: 'Okafor Retirement Plan', effective: '2022-09-15', tiers: [tier(0, 0.5, 110), tier(0.5, null, 90)], method: 'cliff', billing: 'arrears', state: 'Illinois', noticeDays: 60, aumCents: m(0.64) },
  {
    n: 4, client: 'Lindqvist Household', effective: '2024-07-01', tiers: [tier(0, 1, 100), tier(1, null, 70)], method: 'marginal', billing: 'arrears', state: 'Minnesota', noticeDays: 30, aumCents: m(1.9),
    household: { rule: 'next-quarter', members: ['Lindqvist Joint', 'Lindqvist IRA'] },
  },
  { n: 5, client: 'Pemberton Foundation', effective: '2021-11-01', tiers: [tier(0, 5, 80), tier(5, 15, 60), tier(15, null, 45)], method: 'marginal', billing: 'arrears', state: 'New York', noticeDays: 90, aumCents: m(12) },
  {
    n: 6, client: 'Reyes Household', effective: '2025-01-06', tiers: [tier(0, 1, 100), tier(1, null, 70)], method: 'marginal', billing: 'arrears', state: 'Florida', noticeDays: 30, aumCents: m(2.2),
    household: { rule: 'immediate', members: ['Reyes Joint', 'Reyes Roth IRA', 'Reyes 529'] },
  },
  {
    n: 7, client: 'Whitfield Household', effective: '2025-03-03', tiers: [tier(0, 1, 100), tier(1, null, 70)], method: 'marginal', billing: 'arrears', state: 'Massachusetts', noticeDays: 30, aumCents: m(0.93),
    household: { rule: 'next-quarter', members: ['Whitfield Joint', 'Whitfield IRA'] },
  },
  { n: 8, client: 'Nakamura Family LP', effective: '2023-01-09', tiers: [tier(0, null, 85)], method: 'marginal', billing: 'advance', state: 'California', noticeDays: 30, aumCents: m(4.4) },
  { n: 9, client: 'Abernathy Estate', effective: '2024-10-01', tiers: [tier(0, 2, 100), tier(2, null, 80)], method: 'cliff', billing: 'arrears', state: 'Ohio', noticeDays: 45, aumCents: m(2.6) },
];

export const docId = (n: number): string => `doc-${String(n).padStart(2, '0')}`;
export const contractId = (n: number): string => `ctr-doc-${String(n).padStart(2, '0')}`;

const dollars = (cents: number): string => `$${(cents / 100).toLocaleString('en-US')}`;
const pct = (bps: number): string => `${(bps / 100).toFixed(2)}%`;

/** The fee clause as the agreement words it. Reads the same brackets the calculators use. */
export function feeClauseText(spec: ContractSpec): string {
  const timing = spec.billing === 'advance' ? 'billed quarterly in advance' : 'billed in arrears';
  const { tiers } = spec;
  if (tiers.length === 1) {
    return `Client shall pay Advisor a quarterly fee, ${timing}, equal to one quarter of the annual fee computed on assets under management at a flat annual rate of ${pct(tiers[0].rateBps)}.`;
  }
  const parts = tiers.map((t, i) => {
    if (i === 0) return `${pct(t.rateBps)} on the first ${dollars(t.capCents as number)}`;
    return t.capCents === null ? `${pct(t.rateBps)} on assets above ${dollars(t.floorCents)}` : `${pct(t.rateBps)} on assets from ${dollars(t.floorCents)} to ${dollars(t.capCents)}`;
  });
  if (spec.method === 'cliff') {
    return `Client shall pay Advisor a quarterly fee, ${timing}, equal to one quarter of the annual fee. The annual rate is set by the bracket that total assets under management fall in and applies to all assets, not only the portion in that bracket: ${parts.join('; ')}.`;
  }
  return `Client shall pay Advisor a quarterly fee, ${timing}, equal to one quarter of the annual fee computed on assets under management at the following annual rates, applied to the portion of assets within each bracket: ${parts.join('; ')}.`;
}

export function householdClauseText(spec: ContractSpec): string {
  const h = spec.household as NonNullable<ContractSpec['household']>;
  const when = h.rule === 'immediate'
    ? 'Effective Date of Aggregation. A related account is aggregated from the day it is linked to the household.'
    : 'Effective Date of Aggregation. A related account is aggregated from the first day of the calendar quarter that follows the day it is linked to the household; earlier quarters are billed account by account.';
  return `Assets of the accounts listed in Schedule A (${h.members.join(', ')}) are aggregated when applying the fee schedule in Section 4. ${when} Any fee billed above the aggregated amount is rebated to the accounts pro rata by assets under management.`;
}

export function buildContract(spec: ContractSpec): Contract {
  const clauses2 = [
    { id: 'p2-fees', heading: '4. Fee Schedule', text: feeClauseText(spec) },
    { id: 'p2-basis', heading: '4.1 Billing Basis', text: 'Billable assets are the custodian-reported market value of the accounts on the last business day of the billing period, before the fee is deducted.' },
    { id: 'p2-excl', heading: '4.2 Excluded Assets', text: 'Cash sweep balances and assets held away from the custodian are excluded from billable assets.' },
    ...(spec.household ? [{ id: 'p2-household', heading: '4.3 Householding', text: householdClauseText(spec) }] : []),
  ];
  return {
    id: contractId(spec.n),
    title: `Investment Advisory Agreement - ${spec.client}`,
    client: spec.client,
    advisor: 'Northgate Advisors LLC',
    effectiveDate: spec.effective,
    pages: [
      {
        number: 1,
        paragraphs: [
          { id: 'p1-services', heading: '1. Services', text: `Advisor shall provide discretionary investment management services for the accounts of ${spec.client} listed in Schedule A.` },
          { id: 'p1-term', heading: '2. Term', text: 'This Agreement begins on the Effective Date and continues until terminated by either party under Section 9.' },
        ],
      },
      { number: 2, paragraphs: clauses2 },
      {
        number: 3,
        paragraphs: [
          {
            id: 'p3-term',
            heading: '9. Termination',
            text: `Either party may terminate on ${spec.noticeDays === 30 ? 'thirty' : spec.noticeDays === 45 ? 'forty-five' : spec.noticeDays === 60 ? 'sixty' : 'ninety'} days written notice. Prepaid fees are refunded pro rata based on actual calendar days remaining in the billing quarter.`,
          },
          { id: 'p3-law', heading: '10. Governing Law', text: `This Agreement is governed by the laws of the State of ${spec.state}.` },
        ],
      },
    ],
  };
}

export const NEW_CONTRACTS: Contract[] = SPECS.map(buildContract);
