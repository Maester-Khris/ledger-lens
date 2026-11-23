/**
 * Playground contract between the data lane (scenarios.ts) and the UI lane (index.tsx + components).
 * Money is integer cents. Every number must be arithmetically exact. Hashes are computed at runtime by the UI
 * with src/lib/hash.ts, so the tamper demo is honest: the data only supplies the receipt body.
 */
export type ScenarioId = 'wf1-tier' | 'wf2-refund' | 'wf3-rebate' | 'blocked';

export interface Person { name: string; role: string }
export interface Row { k: string; v: string }
export interface GateCheck { name: string; passed: boolean; detail: string }
export interface ClauseParagraph { id: string; heading?: string; text: string; highlighted?: boolean }
export interface FieldRead { label: string; value: string; confidence: number; belowFloor: boolean }

interface StepBase { id: string; title: string; /** One plain sentence a non-expert can follow. */ explain: string }

export type ScenarioStep = StepBase & (
  | { kind: 'event'; source: string; eventType: string; hmac: { verified: boolean; algorithm: string }; rawPayload: string;
      normalised: { type: string; external_id: string; effective_at: string; source: string; raw_hash: string } }
  | { kind: 'data'; crm: { label: string; rows: Row[]; hash: string }; valuation: { label: string; rows: Row[]; hash: string } }
  | { kind: 'document'; contractTitle: string; page: number; paragraphs: ClauseParagraph[]; fields: FieldRead[]; floorPct: number }
  | { kind: 'recompute'; trace: string[]; expectedCents: number; billedCents: number; varianceCents: number; note?: string }
  | { kind: 'gate'; checks: GateCheck[]; outcome: 'pass' | 'blocked'; routedTo?: string }
  | { kind: 'signoff'; initiator: Person; approver: Person; second?: Person; dualControl: boolean; thresholdCents?: number }
  | { kind: 'writeback'; qbo: { object: 'CreditMemo' | 'RefundReceipt' | 'JournalEntry'; id: string; idempotencyKey: string; amountCents: number };
      crm: { taskId: string; noteId: string; taskText: string; noteText: string }; note: string }
  | { kind: 'receipt'; receiptId: string; chain: string; seq: number; prevHash: string; body: Record<string, string | number> }
);

/** A deliberately wrong variant of a scenario. One scenario per session is secretly served as its canary. */
export interface CanaryVariant {
  flaw: string;            // what is wrong, in one sentence
  wrongTrace: string[];    // the recompute lines shown instead
  wrongVarianceCents: number;
  reveal: string;          // text shown after the visitor decides
}

export interface Amendment {
  description: string;
  clauseChange: { before: string; after: string };
  periods: { period: string; oldFeeCents: number; newFeeCents: number; deltaCents: number }[];
  proposedCents: number;
  working: string[];
}

export interface ChatTurn { question: string; answer: string; citation?: { page: number; paraId: string; text: string } }

export interface Scenario {
  id: ScenarioId;
  label: string;
  workflowId?: 'wf1' | 'wf2' | 'wf3'; // absent for "blocked"
  trigger: string;
  summary: string;
  steps: ScenarioStep[];
  chat: ChatTurn[];        // three per workflow, code-computed answers with a clause citation
  canary?: CanaryVariant;
  amendment?: Amendment;
}
