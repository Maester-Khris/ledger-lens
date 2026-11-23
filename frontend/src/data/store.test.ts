import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyChain } from '../lib/hash';
import { actions, getState, loadState, resetState } from './store';

const ID = 'prop-wf1-001';

beforeEach(() => resetState());
afterEach(() => vi.unstubAllGlobals());

describe('headline loop', () => {
  it('the seed starts with a pending, flagged overcharge of $1,050.00', () => {
    const p = getState().proposals.find((x) => x.id === ID)!;
    expect(p.status).toBe('pending');
    expect(p.recompute.expectedCents).toBe(495_000);
    expect(p.recompute.varianceCents).toBe(105_000);
  });

  it('approving posts exactly one balanced entry and one receipt, and the chain still verifies', async () => {
    const before = getState().receipts.wf1.length;
    await actions.approveProposal(ID);
    const s = getState();
    const p = s.proposals.find((x) => x.id === ID)!;
    expect(p.status).toBe('posted');
    const posting = s.postings.find((x) => x.id === p.postingId)!;
    const sum = (d: string) => posting.entries.filter((e) => e.direction === d).reduce((a, e) => a + e.amount, 0);
    expect(sum('debit')).toBe(105_000);
    expect(sum('debit')).toBe(sum('credit'));
    expect(s.receipts.wf1.length).toBe(before + 1);
    expect(await verifyChain(s.receipts.wf1)).toMatchObject({ ok: true });
  });

  it('approving twice, even concurrently, posts once (double click)', async () => {
    const postingsBefore = getState().postings.length;
    await Promise.all([actions.approveProposal(ID), actions.approveProposal(ID)]);
    await actions.approveProposal(ID);
    expect(getState().postings.length).toBe(postingsBefore + 1);
    expect(getState().proposals.find((x) => x.id === ID)!.status).toBe('posted');
  });

  it('rejecting needs a reason, records a receipt, and posts nothing', async () => {
    await expect(actions.rejectProposal(ID, '  ')).rejects.toThrow();
    const postingsBefore = getState().postings.length;
    await actions.rejectProposal(ID, 'Billing basis disputed');
    expect(getState().proposals.find((x) => x.id === ID)!.status).toBe('rejected');
    expect(getState().postings.length).toBe(postingsBefore);
    expect(await verifyChain(getState().receipts.wf1)).toMatchObject({ ok: true });
  });

  it('correcting a field recomputes the variance and keeps the chain valid', async () => {
    await actions.correctField(ID, 'tiers.1.rateBps', '100');
    const p = getState().proposals.find((x) => x.id === ID)!;
    expect(p.recompute.varianceCents).toBe(0);
    expect(p.fields.find((f) => f.path === 'tiers.1.rateBps')!.status).toBe('corrected');
    expect(await verifyChain(getState().receipts.wf1)).toMatchObject({ ok: true });
    await expect(actions.correctField(ID, 'tiers.1.rateBps', '7.5')).rejects.toThrow();
  });

  it('tampering with a receipt makes verify name exactly that receipt', async () => {
    await actions.approveProposal(ID);
    const target = getState().receipts.wf1[0].id;
    await actions.tamperReceipt(target);
    expect(await verifyChain(getState().receipts.wf1)).toMatchObject({ ok: false, brokenAt: target });
    resetState();
    expect(await verifyChain(getState().receipts.wf1)).toMatchObject({ ok: true });
  });
});

describe('demo proposals for the other workflows', () => {
  it('WF2 refund: 43/91 days of $12,000 is $5,670.33, so the 30/360 refund of $5,600.00 is short by $70.33', () => {
    const p = getState().proposals.find((x) => x.id === 'prop-wf2-001')!;
    expect(p.recompute.expectedCents).toBe(567_033);
    expect(p.recompute.varianceCents).toBe(7_033);
  });
  it('WF3 rebate: household of $3.0M is $6,000 a quarter; billed $7,125; $1,125 rebated 50/30/20 across accounts', () => {
    const p = getState().proposals.find((x) => x.id === 'prop-wf3-001')!;
    expect(p.recompute.expectedCents).toBe(600_000);
    expect(p.recompute.varianceCents).toBe(112_500);
    expect(p.recompute.allocation!.map((a) => a.cents)).toEqual([56_250, 33_750, 22_500]);
    const credits = p.proposedEntries.filter((e) => e.direction === 'credit').reduce((a, e) => a + e.cents, 0);
    expect(credits).toBe(p.proposedEntries.find((e) => e.direction === 'debit')!.cents);
  });
});

describe('workflow controls', () => {
  it('a kill switch blocks approval', async () => {
    await actions.setKillSwitch('wf1', true);
    await expect(actions.approveProposal(ID)).rejects.toThrow(/paused/i);
    expect(getState().proposals.find((x) => x.id === ID)!.status).toBe('pending');
  });
  it('canary rate is clamped to 0-100', async () => {
    await actions.setCanaryRate('wf1', 250);
    expect(getState().canaries.find((c) => c.workflowId === 'wf1')!.ratePct).toBe(100);
  });
});

describe('chat', () => {
  it('an unknown question gets a refused answer, never an empty stream', async () => {
    const events = [];
    for await (const e of actions.sendChat('what is the weather on mars')) events.push(e);
    expect(events.at(-1)!.type).toBe('refused');
  });
});

describe('persistence', () => {
  it('survives a reload and starts from the seed when storage is blocked', async () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
    await actions.approveProposal(ID);
    expect(loadState().proposals.find((x) => x.id === ID)!.status).toBe('posted');

    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } });
    expect(loadState().proposals.find((x) => x.id === ID)!.status).toBe('pending');
    await expect(actions.rejectProposal(ID, 'ok')).resolves.toBeUndefined();
  });
});
