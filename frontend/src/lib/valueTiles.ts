import type { PostingDto, ToolInvocationDto } from '../api';
import type { Proposal, Reviewer } from '../data/types';

export interface ValueSummary {
  /** Corrections the AI found: everything that was proposed and then posted, plus what is still waiting. */
  found: number;
  /** Dollars returned to clients by corrections that are posted and not reversed, in cents. */
  recoveredCents: number;
  pending: number;
  /** Median seconds from a proposal to its decision, or null when nothing has been decided. */
  medianDecisionSeconds: number | null;
}

const isOpen = (p: Proposal): boolean => p.status === 'pending' || p.status === 'escalated';

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

const debitTotal = (p: PostingDto): number => p.entries.filter((e) => e.direction === 'debit').reduce((a, e) => a + e.amount, 0);

/** Pure function of store state, so the dashboard tiles move the moment a proposal is approved. */
export function valueSummary(
  postings: PostingDto[], proposals: Proposal[], invocations: ToolInvocationDto[], reviewers: Reviewer[],
): ValueSummary {
  const corrections = postings.filter((p) => p.source === 'ai_tool' && !p.reverses_posting_id);
  const recoveredCents = corrections.filter((p) => !p.reversed_by_posting_id).reduce((a, p) => a + debitTotal(p), 0);
  const openProposals = proposals.filter((p) => isOpen(p) && !p.isCanary).length;
  const openInvocations = invocations.filter((i) => i.approval_required && i.decision === null).length;
  const decided = invocations
    .filter((i) => i.decision)
    .map((i) => (Date.parse((i.decision as NonNullable<typeof i.decision>).decided_at) - Date.parse(i.created_at)) / 1000)
    .filter((s) => Number.isFinite(s) && s >= 0);
  const reviewerSeconds = reviewers.flatMap((r) => r.decisions.map((d) => d.decisionSeconds));
  return {
    found: corrections.length + openProposals + openInvocations,
    recoveredCents,
    pending: openProposals + openInvocations,
    medianDecisionSeconds: median([...decided, ...reviewerSeconds]),
  };
}

/** "3m 25s", "42s". */
export function formatDuration(seconds: number | null): string {
  if (seconds === null) return '-';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  return `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`;
}
