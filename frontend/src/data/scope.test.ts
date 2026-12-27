import { describe, expect, it } from 'vitest';
import { loadState } from './store';
import {
  FIRM_DOCUMENTS, HOUSEHOLDS, SCOPED_CHAT_EXAMPLES, UNASSIGNED_DOCUMENTS, entitlementLine, firmTotals, householdForDocument,
  householdForPosting, householdForProposal, householdForReceipt, householdTotals, householdsWithVarianceAbove, searchedLine, visibleHouseholdIds,
} from './scope';

const state = loadState();

describe('household scoping data', () => {
  it('has twelve households, each tied to one contract and one document, none duplicated', () => {
    expect(HOUSEHOLDS).toHaveLength(12);
    expect(new Set(HOUSEHOLDS.map((h) => h.id)).size).toBe(12);
    for (const h of HOUSEHOLDS) {
      expect(state.contracts.find((c) => c.id === h.contractId)?.client).toBe(h.name);
      expect(state.documents.some((d) => d.id === h.docId)).toBe(true);
      expect(h.accounts.length).toBeGreaterThan(0);
      expect(h.billableAssetsCents).toBe(h.accounts.reduce((n, a) => n + a.aumCents, 0));
    }
  });

  it('every proposal resolves to the household of its contract, and the proposal client name agrees', () => {
    for (const p of state.proposals) {
      const h = householdForProposal(p);
      expect(h, p.id).toBeDefined();
      expect(p.clientName, p.id).toBe(h!.name);
    }
  });

  it('household billable assets agree with the inputs of the proposals that use them', () => {
    for (const p of state.proposals) {
      const h = householdForProposal(p)!;
      if (p.inputs.kind === 'wf1' && !p.extra?.historical) expect(h.billableAssetsCents, p.id).toBe(p.inputs.aumCents);
      if (p.inputs.kind === 'wf3' && !p.extra?.historical) {
        expect(h.billableAssetsCents, p.id).toBe(p.inputs.accounts.reduce((n, a) => n + a.aumCents, 0));
        expect(p.inputs.accounts.map((a) => a.id).sort(), p.id).toEqual(h.accounts.map((a) => a.id).sort());
      }
    }
  });

  it('firm totals equal the sum of the household totals', () => {
    const f = firmTotals(state);
    const sum = HOUSEHOLDS.map((h) => householdTotals(state, h.id));
    for (const k of ['billableAssetsCents', 'openProposals', 'openVarianceCents', 'receipts', 'postedProposals'] as const) {
      expect(sum.reduce((n, t) => n + t[k], 0), k).toBe(f[k]);
    }
    expect(f.households).toBe(12);
  });

  it('every receipt resolves to a household; ledger postings resolve or are firm-level', () => {
    for (const r of Object.values(state.receipts).flat()) expect(householdForReceipt(r as { body?: Record<string, unknown> }, state), r.id).toBeDefined();
    const firm = state.postings.filter((p) => !householdForPosting(p, state));
    expect(firm.length).toBeLessThan(state.postings.length);
  });

  it('roles: the advisor sees four households, billing and compliance see all twelve', () => {
    expect(visibleHouseholdIds('advisor')).toHaveLength(4);
    expect(visibleHouseholdIds('billing')).toHaveLength(12);
    expect(entitlementLine('advisor')).toBe('Advisor · 4 of 12 households');
    expect(entitlementLine('compliance')).toContain('all 12');
  });

  it('shows a billing unit that is not a household, and firm and unassigned documents', () => {
    expect(HOUSEHOLDS.some((h) => h.billingUnit.type !== 'household')).toBe(true);
    expect(HOUSEHOLDS.find((h) => h.billingUnit.type === 'group')?.id).toBe('vance');
    expect(FIRM_DOCUMENTS.length).toBe(4);
    expect(UNASSIGNED_DOCUMENTS.length).toBeGreaterThanOrEqual(2);
    for (const u of UNASSIGNED_DOCUMENTS) for (const s of u.suggestions) expect(HOUSEHOLDS.some((h) => h.id === s.householdId)).toBe(true);
    expect(householdForDocument('doc-calloway')?.id).toBe('calloway');
  });

  it('the chat examples cover the five behaviours and the footer names the scope', () => {
    expect(SCOPED_CHAT_EXAMPLES.map((e) => e.behaviour).sort()).toEqual(['ambiguous', 'denied', 'household', 'unassigned', 'wide']);
    expect(searchedLine({ householdId: 'calloway', role: 'advisor' })).toBe('Searched: Calloway Household, 1 document (+ 4 firm documents)');
    expect(searchedLine({ householdId: null, role: 'advisor' })).toBe('Searched: 4 households you can access, 4 documents (+ 4 firm documents)');
    expect(householdsWithVarianceAbove(state, 50_000).length).toBeGreaterThan(1);
  });
});
