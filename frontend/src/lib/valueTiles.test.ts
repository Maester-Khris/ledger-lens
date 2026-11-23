import { describe, expect, it } from 'vitest';
import { seedState } from '../data/seed';
import { formatDuration, valueSummary } from './valueTiles';

const s = seedState;

describe('valueSummary on the fresh seed', () => {
  const v = valueSummary(s.postings, s.proposals, s.invocations, s.reviewers);
  it('has non-zero figures for every tile', () => {
    expect(v.found).toBeGreaterThan(0);
    expect(v.recoveredCents).toBeGreaterThan(0);
    expect(v.pending).toBeGreaterThan(0);
    expect(v.medianDecisionSeconds).toBeGreaterThan(0);
  });
  it('does not count reversed corrections as recovered', () => {
    const reversed = s.postings.filter((p) => p.reversed_by_posting_id);
    expect(reversed.length).toBeGreaterThan(0);
    const all = valueSummary(s.postings.map((p) => ({ ...p, reversed_by_posting_id: null })), s.proposals, s.invocations, s.reviewers);
    expect(all.recoveredCents).toBeGreaterThan(v.recoveredCents);
  });
});

describe('formatDuration', () => {
  it('reads as seconds or minutes and seconds', () => {
    expect(formatDuration(42)).toBe('42s');
    expect(formatDuration(205)).toBe('3m 25s');
    expect(formatDuration(null)).toBe('-');
  });
});
