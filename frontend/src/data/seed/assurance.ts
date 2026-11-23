import type { CanaryConfig, Reviewer, SeedFragment, WorkflowId } from '../types';

interface ReviewerPlan {
  id: string;
  slug: string;
  name: string;
  role: string;
  workflowId: WorkflowId;
  count: number;
  /** 0-based chronological indices that are canaries, mapped to whether the reviewer caught them. */
  canaries: Record<number, boolean>;
  /** Deterministic sequence of decision durations in seconds. */
  secondsPattern: readonly number[];
  /** Small minute offset so timestamps differ across reviewers. */
  minuteOffset: number;
}

const WINDOW_START_MS = Date.parse('2026-10-22T14:00:00Z');
const WINDOW_END_MS = Date.parse('2026-11-20T11:00:00Z');

function buildReviewer(plan: ReviewerPlan): Reviewer {
  const decisions: Reviewer['decisions'] = [];
  const span = WINDOW_END_MS - WINDOW_START_MS;
  const denom = Math.max(1, plan.count - 1);

  for (let i = 0; i < plan.count; i += 1) {
    const offsetMs = Math.round((span * i) / denom) + plan.minuteOffset * 60_000;
    const canary = i in plan.canaries;
    const caught = canary ? plan.canaries[i] : false;
    decisions.push({
      proposalId: `prop-${plan.workflowId}-${plan.slug}-${String(i + 1).padStart(3, '0')}`,
      canary,
      caught,
      decisionSeconds: plan.secondsPattern[i % plan.secondsPattern.length],
      at: new Date(WINDOW_START_MS + offsetMs).toISOString(),
    });
  }

  return {
    id: plan.id,
    name: plan.name,
    role: plan.role,
    decisions,
    extra: { workflowId: plan.workflowId },
  };
}

const PLANS: readonly ReviewerPlan[] = [
  {
    id: 'rev-ines',
    slug: 'ines',
    name: 'Ines Park',
    role: 'Billing Controller',
    workflowId: 'wf1',
    count: 44,
    canaries: { 5: true, 12: true, 19: true, 27: true, 34: true, 41: true },
    secondsPattern: [34, 41, 46, 52, 39, 48, 44, 57, 36, 43, 50],
    minuteOffset: 0,
  },
  {
    id: 'rev-marcus',
    slug: 'marcus',
    name: 'Marcus Webb',
    role: 'Chief Compliance Officer',
    workflowId: 'wf2',
    count: 36,
    canaries: { 4: true, 11: true, 18: true, 26: true, 33: true },
    secondsPattern: [42, 51, 58, 49, 64, 54, 47, 61, 53],
    minuteOffset: 15,
  },
  {
    id: 'rev-priya',
    slug: 'priya',
    name: 'Priya Nair',
    role: 'Compliance Officer',
    workflowId: 'wf3',
    count: 33,
    canaries: { 4: true, 11: false, 18: true, 24: true, 30: true },
    secondsPattern: [31, 38, 44, 49, 36, 42, 53, 40, 47, 35, 45],
    minuteOffset: 30,
  },
  {
    id: 'rev-tom',
    slug: 'tom',
    name: 'Tom Callahan',
    role: 'Finance Lead',
    workflowId: 'wf1',
    count: 54,
    canaries: { 6: true, 14: false, 21: false, 28: false, 35: false, 42: true, 49: false },
    secondsPattern: [6, 8, 9, 7, 11, 8, 10, 7, 9],
    minuteOffset: 45,
  },
];

const REVIEWERS: Reviewer[] = PLANS.map(buildReviewer);

const CANARIES: CanaryConfig[] = [
  { workflowId: 'wf2', ratePct: 5, minCatchRatePct: 80, throttled: false },
  { workflowId: 'wf3', ratePct: 5, minCatchRatePct: 80, throttled: false },
];

/** Lane-owned seed fragment for Reviewer Assurance. Replaces rev-ines in place and adds wf2/wf3 canaries. */
export const assurance: SeedFragment = {
  reviewers: REVIEWERS,
  canaries: CANARIES,
};
