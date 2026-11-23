import type { Reviewer, WorkflowId } from '../../data/types';

export type ReviewerDecision = Reviewer['decisions'][number];

export interface CatchRateSummary {
  seen: number;
  caught: number;
  missed: number;
  ratePct: number | null;
}

export interface ReviewerStats {
  totalDecisions: number;
  canariesSeen: number;
  canariesCaught: number;
  missedCanaries: number;
  catchRatePct: number | null;
  medianDecisionSeconds: number | null;
  longestApproveStreak: number;
  throttled: boolean;
}

export const REFERENCE_NOW_ISO = '2026-11-20T23:59:59Z';
export const WINDOW_DAYS = 30;
const MS_PER_DAY = 86_400_000;

/** Return decisions falling within the trailing `days` window ending at `asOfIso` (inclusive). */
export function filterLastDays(
  decisions: readonly ReviewerDecision[],
  days: number = WINDOW_DAYS,
  asOfIso: string = REFERENCE_NOW_ISO,
): ReviewerDecision[] {
  const asOfMs = Date.parse(asOfIso);
  if (Number.isNaN(asOfMs)) return [...decisions];
  const cutoffMs = asOfMs - days * MS_PER_DAY;
  return decisions.filter((d) => {
    const t = Date.parse(d.at);
    return !Number.isNaN(t) && t >= cutoffMs && t <= asOfMs;
  });
}

/** Count canaries seen, caught, missed, and rounded catch percentage (null when no canaries were seen). */
export function computeCatchRate(decisions: readonly ReviewerDecision[]): CatchRateSummary {
  const canaries = decisions.filter((d) => d.canary);
  const seen = canaries.length;
  const caught = canaries.filter((d) => d.caught).length;
  const missed = seen - caught;
  const ratePct = seen === 0 ? null : Math.round((caught / seen) * 100);
  return { seen, caught, missed, ratePct };
}

/** Median decision duration in whole seconds (null when empty). */
export function computeMedianDecisionSeconds(decisions: readonly ReviewerDecision[]): number | null {
  if (decisions.length === 0) return null;
  const sorted = decisions.map((d) => d.decisionSeconds).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]);
  return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * Longest consecutive run of approvals without catching a flagged item, in chronological order.
 * Any decision with `caught: true` breaks the streak; approvals (`caught: false`, including missed canaries) extend it.
 */
export function computeLongestApproveStreak(decisions: readonly ReviewerDecision[]): number {
  if (decisions.length === 0) return 0;
  const ordered = decisions
    .map((decision, index) => {
      const parsed = Date.parse(decision.at);
      return { decision, index, ts: Number.isNaN(parsed) ? 0 : parsed };
    })
    .sort((a, b) => a.ts - b.ts || a.index - b.index);

  let best = 0;
  let current = 0;
  for (const item of ordered) {
    if (item.decision.caught) {
      current = 0;
    } else {
      current += 1;
      if (current > best) best = current;
    }
  }
  return best;
}

/** True when the reviewer has seen at least one canary and their catch rate is strictly below the threshold. */
export function isThrottled(catchRatePct: number | null, minCatchRatePct: number): boolean {
  return catchRatePct !== null && catchRatePct < minCatchRatePct;
}

/** Extract a workflow id (`wf1`, `wf2`, `wf3`) from a proposal id when present. */
export function workflowIdFromProposalId(proposalId: string): WorkflowId | null {
  const match = /(wf[123])/.exec(proposalId.toLowerCase());
  return match ? (match[1] as WorkflowId) : null;
}

/** Determine the primary workflow a reviewer is evaluated against. */
export function workflowIdForReviewer(reviewer: Reviewer): WorkflowId {
  const fromExtra = reviewer.extra?.workflowId;
  if (fromExtra === 'wf1' || fromExtra === 'wf2' || fromExtra === 'wf3') {
    return fromExtra;
  }
  const counts: Record<WorkflowId, number> = { wf1: 0, wf2: 0, wf3: 0 };
  for (const d of reviewer.decisions) {
    const wf = workflowIdFromProposalId(d.proposalId);
    if (wf) counts[wf] += 1;
  }
  let best: WorkflowId = 'wf1';
  let bestCount = counts.wf1;
  for (const wf of ['wf2', 'wf3'] as const) {
    if (counts[wf] > bestCount) {
      best = wf;
      bestCount = counts[wf];
    }
  }
  return best;
}

/** Latest decision timestamp across all reviewers, floored at `fallbackIso`. */
export function latestDecisionIso(
  reviewers: readonly Reviewer[],
  fallbackIso: string = REFERENCE_NOW_ISO,
): string {
  const fallbackMs = Date.parse(fallbackIso);
  let maxMs = Number.isNaN(fallbackMs) ? Date.parse(REFERENCE_NOW_ISO) : fallbackMs;
  for (const reviewer of reviewers) {
    for (const d of reviewer.decisions) {
      const t = Date.parse(d.at);
      if (!Number.isNaN(t) && t > maxMs) maxMs = t;
    }
  }
  return new Date(maxMs).toISOString();
}

/** Compute all 30-day vigilance metrics for one reviewer from their raw decision log. */
export function computeReviewerStats(
  decisions: readonly ReviewerDecision[],
  minCatchRatePct: number,
  options?: { windowDays?: number; asOfIso?: string },
): ReviewerStats {
  const windowDays = options?.windowDays ?? WINDOW_DAYS;
  const asOfIso = options?.asOfIso ?? REFERENCE_NOW_ISO;
  const recent = filterLastDays(decisions, windowDays, asOfIso);
  const catchRate = computeCatchRate(recent);
  const medianDecisionSeconds = computeMedianDecisionSeconds(recent);
  const longestApproveStreak = computeLongestApproveStreak(recent);
  return {
    totalDecisions: recent.length,
    canariesSeen: catchRate.seen,
    canariesCaught: catchRate.caught,
    missedCanaries: catchRate.missed,
    catchRatePct: catchRate.ratePct,
    medianDecisionSeconds,
    longestApproveStreak,
    throttled: isThrottled(catchRate.ratePct, minCatchRatePct),
  };
}

/** Format a whole-second duration for compact table display. */
export function formatDurationSeconds(seconds: number | null): string {
  if (seconds === null) return '-';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}
