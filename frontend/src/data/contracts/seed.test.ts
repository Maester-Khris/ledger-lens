import { describe, expect, it } from 'vitest';
import { seedState } from '../seed';

function match(q: string): string | undefined {
  const lower = q.toLowerCase();
  return seedState.chatScripts.find((s) => s.keywordGroups.every((g) => g.some((w) => lower.includes(w.toLowerCase()))))?.id;
}

const QUESTIONS: [string, string][] = [
  ['What is the blended rate for this household at $2.4M AUM?', 'wf1-blended'],
  ['Which clause defines the household aggregation rule?', 'wf1-household-clause'],
  ['Why was this account charged 100 bps when the contract says 85 bps above $1M?', 'wf1-charged'],
  ['Does this agreement allow pro-rata refund of prepaid quarterly fees on mid-quarter termination?', 'wf2-allowed'],
  ['Which day-count basis governs termination refunds - actual calendar days or 30/360?', 'wf2-daycount'],
  ['For a May 18 termination on a $12,000 Q2 prepaid fee, what is the exact unearned refund?', 'wf2-exact'],
  ['Which tier applied in Q2 for this household?', 'wf3-tier'],
  ["When did the spouse's account join the household?", 'wf3-spouse'],
  ['Why is the Q1 rebate zero?', 'wf3-zero'],
  ['How many days of notice are needed to terminate the Calloway agreement?', 'calloway-notice'],
  ['What assets are excluded from billable assets?', 'calloway-excluded'],
  ['Is the Okafor Retirement Plan fee calculated on a cliff or marginal basis?', 'okafor-cliff'],
  ['What is the Pemberton Foundation fee at $12M?', 'pemberton-fee'],
  ['Is the Nakamura Family LP billed in advance or in arrears?', 'nakamura-timing'],
  ['Which law governs the Hartwell agreement?', 'hartwell-law'],
];

describe('seeded chat', () => {
  it.each(QUESTIONS)('%s -> %s', (q, id) => expect(match(q)).toBe(id));
  it('does not answer off-corpus questions', () => expect(match('Who won the 2018 world cup?')).toBeUndefined());
  it('computes the numbers it quotes', () => {
    const by = (id: string) => seedState.chatScripts.find((s) => s.id === id)?.answer ?? '';
    expect(by('wf1-blended')).toContain('82.5 bps');
    expect(by('wf2-exact')).toContain('$5,670.33');
    expect(by('wf3-zero')).toContain('$0.00');
  });
  it('cites a clause on every answer', () => {
    for (const s of seedState.chatScripts) {
      expect(s.citations.length).toBeGreaterThan(0);
      for (const c of s.citations) expect(c.quote && c.quote.length).toBeGreaterThan(10);
    }
  });
});

describe('seeded corpus and ledger', () => {
  it('has 12 documents, each with a contract, terms and a timeline', () => {
    expect(seedState.documents).toHaveLength(12);
    for (const d of seedState.documents) {
      expect(seedState.contracts.some((c) => c.id === d.document_key)).toBe(true);
      expect(seedState.terms[d.id]).toBeTruthy();
      expect(seedState.timelines[d.id].length).toBeGreaterThan(0);
    }
  });
  it('has a fee clause on page 2 of the nine generated agreements', () => {
    for (let n = 1; n <= 9; n += 1) {
      const c = seedState.contracts.find((x) => x.id === `ctr-doc-0${n}`);
      expect(c?.pages.find((p) => p.number === 2)?.paragraphs.some((p) => p.id === 'p2-fees')).toBe(true);
    }
  });
  it('has 40+ postings, all balanced, including reversals and every source', () => {
    const p = seedState.postings;
    expect(p.length).toBeGreaterThanOrEqual(40);
    for (const x of p) {
      const sum = (d: 'debit' | 'credit') => x.entries.filter((e) => e.direction === d).reduce((a, e) => a + e.amount, 0);
      expect(sum('debit')).toBe(sum('credit'));
    }
    expect(p.filter((x) => x.reversed_by_posting_id).length).toBeGreaterThanOrEqual(2);
    expect(new Set(p.map((x) => x.source))).toEqual(new Set(['fee_run', 'ai_tool', 'api']));
    expect(new Set(p.map((x) => x.id)).size).toBe(p.length);
    for (const x of p) expect(x.entries[0].amount).toBeGreaterThan(0);
    for (const i of seedState.invocations) expect(i.result_amount_minor).toBeGreaterThan(0);
  });
  it('has three pending approvals and five anomalies without crop images', () => {
    expect(seedState.invocations.filter((i) => i.approval_required && !i.decision)).toHaveLength(3);
    expect(seedState.reviews).toHaveLength(5);
    expect(seedState.reviews.every((r) => r.verification?.crop_url === '')).toBe(true);
  });
  it('shows per-step ingestion durations that are short, not batch offsets', () => {
    for (const d of seedState.documents) {
      for (let i = 1; i < d.events.length; i += 1) expect(Date.parse(d.events[i].at) - Date.parse(d.events[i - 1].at)).toBeLessThan(60_000);
    }
  });
});
