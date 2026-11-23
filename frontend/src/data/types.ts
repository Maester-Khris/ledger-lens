/**
 * Data model for the static prototype. FROZEN after Phase 0: lanes consume these types and put anything they
 * need beyond them in the `extra` bag (or ask the orchestrator via REQUESTS.md).
 * Legacy DTOs used by the six original screens still live in `../api` and are re-used here by type import.
 * Money is always integer cents.
 */
import type {
  ChatEvent, Citation, DocumentDetail, PostingDto, ReviewItemDto, StatsDto, TermsDto, TimelineItemDto, ToolInvocationDto,
} from '../api';
import type { Tier } from '../lib/calc';
import type { Receipt } from '../lib/hash';

export type WorkflowId = 'wf1' | 'wf2' | 'wf3';
export type Extra = Record<string, unknown>;

/** Synthetic advisory agreement. A clause is a paragraph; highlights refer to paragraph ids. */
export interface Contract {
  id: string;
  title: string;
  client: string;
  advisor: string;
  effectiveDate: string; // ISO date
  pages: { number: number; paragraphs: { id: string; heading?: string; text: string }[] }[];
}

export type ProposalStatus = 'pending' | 'escalated' | 'posted' | 'rejected';

/** What the calculators need. `path`s in ExtractedField point into this object (e.g. `tiers.1.rateBps`). */
export type CalcInputs =
  | { kind: 'wf1'; aumCents: number; tiers: Tier[]; method: 'marginal' | 'cliff'; billedQuarterCents: number }
  | { kind: 'wf2'; prepaidCents: number; year: number; quarter: 1 | 2 | 3 | 4; daysRemaining: number; billedRefundCents: number }
  | {
      kind: 'wf3'; tiers: Tier[]; method: 'marginal' | 'cliff'; billedTotalQuarterCents: number;
      accounts: { id: string; name: string; aumCents: number }[];
    };

export interface ExtractedField {
  path: string; // dotted path into CalcInputs
  label: string;
  valueText: string;
  confidence: number; // 0-100
  status: 'accepted' | 'needs_review' | 'corrected';
  clauseParaId: string | null;
  contractPage: number | null;
}

export interface Recompute {
  expectedCents: number;
  billedCents: number;
  /** Amount owed to the client (credit, refund or rebate). Positive means the client was overcharged / underpaid. */
  varianceCents: number;
  trace: string[]; // human-readable arithmetic, one line per step
  allocation?: { accountId: string; cents: number }[]; // wf3 only
}

export interface ProposedEntry {
  accountId: string;
  accountName: string;
  direction: 'debit' | 'credit';
  cents: number;
}

export interface Proposal {
  id: string;
  workflowId: WorkflowId;
  contractId: string;
  clientName: string;
  title: string;
  status: ProposalStatus;
  createdAt: string;
  slaHours: number;
  confidence: number; // 0-100
  /** Seeded known-wrong proposal used to measure reviewer vigilance. Never posts. */
  isCanary: boolean;
  clauseParaId: string;
  inputs: CalcInputs;
  fields: ExtractedField[];
  recompute: Recompute;
  proposedEntries: ProposedEntry[];
  decidedBy?: string;
  decidedAt?: string;
  reason?: string;
  postingId?: string;
  receiptId?: string;
  extra?: Extra;
}

export interface Reviewer {
  id: string;
  name: string;
  role: string;
  decisions: { proposalId: string; canary: boolean; caught: boolean; decisionSeconds: number; at: string }[];
  extra?: Extra;
}

export interface CanaryConfig {
  workflowId: WorkflowId;
  ratePct: number;
  minCatchRatePct: number;
  throttled: boolean;
}

export interface WorkflowVersion {
  id: string;
  label: string; // e.g. "v1.4"
  calculatorVersion: string;
  promptVersion: string;
  modelId: string;
  releasedAt: string;
  state: 'live' | 'candidate' | 'retired';
  shadowDiff?: { replayed: number; wouldFlip: number; byFeeType: { feeType: string; flips: number }[] };
}

export interface Workflow {
  id: WorkflowId;
  name: string;
  trigger: string;
  rule: string;
  approverRole: string;
  states: string[];
  owner: string;
  killSwitch: boolean;
  versions: WorkflowVersion[];
  extra?: Extra;
}

export interface ExportScope { from: string; to: string; workflows: WorkflowId[] }
export interface ExportBundle { id: string; createdAt: string; scope: ExportScope; files: { path: string; content: string }[] }
export interface ExportRecord { id: string; createdAt: string; scope: ExportScope; fileCount: number; chainHeads: Record<string, string> }

export interface StatusSnapshot {
  uptimePct: number;
  extractionP50Ms: number;
  extractionP95Ms: number;
  deterministicPassPct: number;
  syncs: { name: string; label: string; ok: boolean; lastAt: string }[];
  lastCronAt: string;
  extra?: Extra;
}

export interface EvalReport {
  datasets: { id: string; label: string; cases: number; metrics: { name: string; value: number; unit: '%' }[]; note?: string }[];
  weaknesses: { title: string; value: string; fix: string; fixDate: string }[];
  extra?: Extra;
}

export interface ChangelogEntry { version: string; date: string; title: string; detail: string; evalDelta?: string }

/** Scripted chat: first script whose every keyword group has a match in the question wins. */
export interface ChatScript {
  id: string;
  keywordGroups: string[][]; // all groups must match; within a group any word matches
  answer: string;
  citations: Citation[];
  /** Optional hook name for an answer computed by calc instead of written text (resolved by the chat lane). */
  compute?: string;
}

export interface State {
  // legacy screens (shapes from ../api)
  documents: DocumentDetail[];
  postings: PostingDto[];
  invocations: ToolInvocationDto[];
  reviews: ReviewItemDto[];
  terms: Record<string, TermsDto>;
  timelines: Record<string, TimelineItemDto[]>;
  statsBase: Omit<StatsDto, 'reviews_pending' | 'approvals_pending' | 'generated_at'>;
  // new
  contracts: Contract[];
  proposals: Proposal[];
  receipts: Record<string, Receipt[]>; // chain name -> chain (chain name equals workflow id)
  reviewers: Reviewer[];
  canaries: CanaryConfig[];
  workflows: Workflow[];
  exports: ExportRecord[];
  status: StatusSnapshot;
  evals: EvalReport;
  changelog: ChangelogEntry[];
  chatScripts: ChatScript[];
  chatTurns: number;
}

/** A lane's seed: arrays are concatenated, records are merged, scalars/objects replace only when provided. */
export type SeedFragment = Partial<State>;

export type { ChatEvent };
