/**
 * Turns a proposal's extracted inputs into the deterministic recompute and the proposed ledger entries.
 * Pure functions over `lib/calc`: the model only supplies the inputs, it never does the arithmetic.
 */
import {
  allocateProRata, cliffFeeCents, daysInQuarter, marginalFeeCents, prorateRefundCents, quarterlyFromAnnualCents, type Tier,
} from '../lib/calc';
import type { CalcInputs, ProposedEntry, Recompute, WorkflowId } from './types';

export const usd = (cents: number): string =>
  `${cents < 0 ? '-' : ''}$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function tierTrace(aumCents: number, tiers: Tier[], method: 'marginal' | 'cliff'): { annual: number; lines: string[] } {
  if (method === 'cliff') {
    const annual = cliffFeeCents(aumCents, tiers);
    return { annual, lines: [`Cliff: one rate on ${usd(aumCents)} -> ${usd(annual)} a year`] };
  }
  const lines = tiers.map((t) => {
    const slice = Math.max(0, Math.min(aumCents, t.capCents ?? aumCents) - t.floorCents);
    return `${usd(slice)} @ ${t.rateBps} bps = ${usd(marginalFeeCents(aumCents, [t]))}`;
  });
  const annual = marginalFeeCents(aumCents, tiers);
  return { annual, lines: [...lines, `Annual fee ${usd(annual)}`] };
}

export function recompute(inputs: CalcInputs): Recompute {
  switch (inputs.kind) {
    case 'wf1': {
      const { annual, lines } = tierTrace(inputs.aumCents, inputs.tiers, inputs.method);
      const expected = quarterlyFromAnnualCents(annual);
      return {
        expectedCents: expected,
        billedCents: inputs.billedQuarterCents,
        varianceCents: inputs.billedQuarterCents - expected,
        trace: [...lines, `Quarterly expected ${usd(expected)}; billed ${usd(inputs.billedQuarterCents)}`],
      };
    }
    case 'wf2': {
      const days = daysInQuarter(inputs.year, inputs.quarter);
      const expected = prorateRefundCents(inputs.prepaidCents, inputs.daysRemaining, days);
      return {
        expectedCents: expected,
        billedCents: inputs.billedRefundCents,
        varianceCents: expected - inputs.billedRefundCents,
        trace: [
          `Q${inputs.quarter} ${inputs.year} has ${days} calendar days (actual, not 30/360)`,
          `${usd(inputs.prepaidCents)} x ${inputs.daysRemaining}/${days} = ${usd(expected)} unearned`,
          `Refund processed ${usd(inputs.billedRefundCents)}`,
        ],
      };
    }
    case 'wf3': {
      const total = inputs.accounts.reduce((a, x) => a + x.aumCents, 0);
      const { annual, lines } = tierTrace(total, inputs.tiers, inputs.method);
      const expected = quarterlyFromAnnualCents(annual);
      const variance = inputs.billedTotalQuarterCents - expected;
      const parts = variance > 0 ? allocateProRata(variance, inputs.accounts.map((a) => a.aumCents)) : inputs.accounts.map(() => 0);
      return {
        expectedCents: expected,
        billedCents: inputs.billedTotalQuarterCents,
        varianceCents: variance,
        trace: [
          `Household AUM ${usd(total)} across ${inputs.accounts.length} accounts`,
          ...lines,
          `Quarterly expected ${usd(expected)}; billed ${usd(inputs.billedTotalQuarterCents)}`,
        ],
        allocation: inputs.accounts.map((a, i) => ({ accountId: a.id, cents: parts[i] })),
      };
    }
  }
}

export function proposedEntries(workflowId: WorkflowId, inputs: CalcInputs, r: Recompute): ProposedEntry[] {
  const amount = Math.abs(r.varianceCents);
  if (amount === 0) return [];
  const debit: ProposedEntry = { accountId: 'acct-fee-revenue', accountName: 'Advisory Fee Revenue', direction: 'debit', cents: amount };
  if (workflowId === 'wf2') {
    return [debit, { accountId: 'acct-refunds-payable', accountName: 'Client Refunds Payable', direction: 'credit', cents: amount }];
  }
  if (inputs.kind === 'wf3' && r.allocation) {
    const credits = r.allocation
      .filter((a) => a.cents > 0)
      .map((a): ProposedEntry => ({
        accountId: `acct-ar-${a.accountId}`,
        accountName: `Client Fees Receivable - ${inputs.accounts.find((x) => x.id === a.accountId)?.name ?? a.accountId}`,
        direction: 'credit',
        cents: a.cents,
      }));
    return [debit, ...credits];
  }
  return [debit, { accountId: 'acct-fees-receivable', accountName: 'Client Fees Receivable', direction: 'credit', cents: amount }];
}

/** Set a dotted path inside `inputs` from user text, keeping the existing value's type. Returns a new object. */
export function setInputByPath(inputs: CalcInputs, path: string, valueText: string): CalcInputs {
  const copy = structuredClone(inputs) as unknown as Record<string, unknown>;
  const keys = path.split('.');
  let node: Record<string, unknown> = copy;
  for (const k of keys.slice(0, -1)) {
    const next = node[k];
    if (next === null || typeof next !== 'object') throw new Error(`No such field: ${path}`);
    node = next as Record<string, unknown>;
  }
  const last = keys[keys.length - 1];
  if (!(last in node)) throw new Error(`No such field: ${path}`);
  if (typeof node[last] === 'number') {
    const n = Number(valueText);
    if (!Number.isSafeInteger(n)) throw new Error(`${path} needs a whole number`);
    node[last] = n;
  } else {
    node[last] = valueText;
  }
  return copy as unknown as CalcInputs;
}
