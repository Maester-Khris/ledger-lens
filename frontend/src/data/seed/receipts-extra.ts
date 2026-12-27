/**
 * What each receipt binds beyond its own hashed body, keyed by receipt id: sign-off time, the agreement PDF hash,
 * the clause span, prompt and model hashes, the event payload (WF2), the household graph (WF3) and the accounting
 * object written in the QuickBooks Sandbox. Also the seeded daily anchor for each chain head.
 *
 * Nothing here changes a receipt body or hash. The values are seeded and synthetic: each hash is the SHA-256 of a
 * short descriptive string, so a value is stable between runs and the same input always gives the same hash.
 * Receipts created at run time (by approving a proposal) get the same fields from `extraFor`, derived on the spot.
 */
import { sha256HexSync, type Receipt } from '../../lib/hash';
import { recompute } from '../recompute';
import type { Contract, Proposal } from '../types';
import { ortegaContract, vanceContract, contract as calloway } from './core-min';
import { historicalProposals } from './historical-proposals';
import { receipts } from './receipts';

export type QboKind = 'JournalEntry' | 'CreditMemo' | 'RefundReceipt';

export interface ReceiptExtra {
  /** Time of the human sign-off, ISO UTC. */
  at: string;
  /** SHA-256 of the agreement PDF the clause was read from. */
  pdfSha256: string;
  clause: { paraId: string; heading: string; page: number; startChar: number; endChar: number; textSha256: string } | null;
  promptHash: string;
  modelHash: string;
  /** WF2: hash of the termination event payload (HubSpot Sandbox). */
  eventPayloadHash?: string;
  /** WF3: hash of the frozen household association graph for the period. */
  householdGraphHash?: string;
  /** The QuickBooks Sandbox object(s) written on approval. Null when nothing was posted. */
  qbo: { kind: QboKind; ids: string[] } | null;
}

export interface ChainAnchor {
  chain: string;
  /** Date of the daily publish, ISO date. */
  date: string;
  /** Short commit reference of the publish. */
  commitSha: string;
  receiptId: string;
  headHash: string;
  receiptCount: number;
}

const CONTRACTS: Contract[] = [calloway, vanceContract, ortegaContract];

/** Sign-off times for the 12 seeded receipts, in chain order. */
const SEEDED_AT: Record<string, string> = {
  'rcpt-wf1-0001': '2026-08-14T15:00:00Z',
  'rcpt-wf1-0002': '2026-08-21T10:20:00Z',
  'rcpt-wf1-0003': '2026-09-03T14:05:00Z',
  'rcpt-wf1-0004': '2026-09-24T11:30:00Z',
  'rcpt-wf1-0005': '2026-09-24T11:42:00Z',
  'rcpt-wf2-0001': '2026-08-18T09:42:00Z',
  'rcpt-wf2-0002': '2026-08-21T11:25:00Z',
  'rcpt-wf2-0003': '2026-08-25T14:48:00Z',
  'rcpt-wf3-0001': '2026-08-20T10:41:00Z',
  'rcpt-wf3-0002': '2026-09-02T09:58:00Z',
  'rcpt-wf3-0003': '2026-09-16T13:36:00Z',
  'rcpt-wf3-0004': '2026-10-08T11:44:00Z',
};

const str = (v: unknown, fallback: string): string => (typeof v === 'string' && v ? v : fallback);

function qboNumber(receipt: Receipt, offset = 0): string {
  return String(1000 + (parseInt(receipt.hash.slice(0, 6), 16) % 9000) + offset);
}

/** Build the extra fields for one receipt from its proposal and agreement. */
export function buildExtra(receipt: Receipt, proposal: Proposal | undefined, agreement: Contract | undefined, at: string): ReceiptExtra {
  const body = receipt.body;
  const workflowId = str(body.workflowId, proposal?.workflowId ?? receipt.chain);
  const contractId = str(body.contractId, agreement?.id ?? 'unknown');
  const paraId = str(body.clauseParaId, proposal?.clauseParaId ?? '');
  let clause: ReceiptExtra['clause'] = null;
  if (agreement) {
    for (const pg of agreement.pages) {
      const para = pg.paragraphs.find((p) => p.id === paraId);
      if (para) {
        clause = {
          paraId: para.id, heading: para.heading ?? para.id, page: pg.number, startChar: 0, endChar: para.text.length,
          textSha256: sha256HexSync(`clause:${para.text}`),
        };
      }
    }
  }
  const rejected = body.disposition === 'rejected';
  const extra: ReceiptExtra = {
    at,
    pdfSha256: sha256HexSync(`pdf:${contractId}:v1`),
    clause,
    promptHash: sha256HexSync(`prompt:${str(body.promptVersion, 'p-2026-08')}`),
    modelHash: sha256HexSync(`model:${str(body.modelId, 'extractor-sim-1')}`),
    qbo: null,
  };
  if (workflowId === 'wf2') {
    extra.eventPayloadHash = sha256HexSync(`hubspot-sandbox:deal.propertyChange:dealstage=closedlost:${str(body.proposalId, receipt.id)}`);
  }
  if (workflowId === 'wf3' && proposal?.inputs.kind === 'wf3') {
    const ids = proposal.inputs.accounts.map((a) => `${a.id}:${a.aumCents}`).sort().join('|');
    extra.householdGraphHash = sha256HexSync(`household-graph:${contractId}:${proposal.createdAt.slice(0, 7)}:${ids}`);
  }
  if (!rejected && body.disposition !== 'corrected') {
    if (workflowId === 'wf2') extra.qbo = { kind: 'RefundReceipt', ids: [qboNumber(receipt)] };
    else if (workflowId === 'wf3' && proposal) {
      const alloc = recompute(proposal.inputs).allocation ?? [];
      const ids = alloc.filter((a) => a.cents > 0).map((a, i) => `${qboNumber(receipt, i)} (${a.accountId})`);
      extra.qbo = { kind: 'CreditMemo', ids: ids.length ? ids : [qboNumber(receipt)] };
    } else extra.qbo = { kind: 'JournalEntry', ids: [qboNumber(receipt)] };
  }
  return extra;
}

/** Extras for the seeded receipts, keyed by receipt id. */
export const receiptExtras: Record<string, ReceiptExtra> = (() => {
  const out: Record<string, ReceiptExtra> = {};
  for (const chain of Object.values(receipts.receipts ?? {})) {
    for (const r of chain) {
      const proposal = historicalProposals.find((p) => p.id === r.body.proposalId);
      const agreement = CONTRACTS.find((c) => c.id === r.body.contractId);
      out[r.id] = buildExtra(r, proposal, agreement, SEEDED_AT[r.id] ?? '2026-08-14T15:00:00Z');
    }
  }
  return out;
})();

/** The seeded extras for a receipt, or fields derived from the live proposal for a receipt made at run time. */
export function extraFor(receipt: Receipt, proposal: Proposal | undefined, agreement: Contract | undefined): ReceiptExtra {
  return receiptExtras[receipt.id] ?? buildExtra(receipt, proposal, agreement, proposal?.decidedAt ?? '2026-11-20T12:00:00Z');
}

/** Seeded daily anchor for each chain: the head at the last publish, and its commit reference. */
export const chainAnchors: Record<string, ChainAnchor> = Object.fromEntries(
  Object.entries(receipts.receipts ?? {}).map(([chain, list]) => {
    const head = list[list.length - 1];
    return [chain, {
      chain, date: '2026-11-20', commitSha: sha256HexSync(`anchor:${chain}:${head.hash}`).slice(0, 7),
      receiptId: head.id, headHash: head.hash, receiptCount: list.length,
    }];
  }),
);
