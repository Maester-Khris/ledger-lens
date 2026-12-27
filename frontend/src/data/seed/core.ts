import { CHAT_SCRIPTS } from '../contracts/chat';
import { DOCUMENTS, TERMS, TIMELINES, anomalies, buildLedgerHistory, pendingInvocations } from '../contracts/history';
import { NEW_CONTRACTS } from '../contracts/synthetic';
import type { SeedFragment } from '../types';

/**
 * Lane-owned seed for the original five screens: 12 documents (3 are the workflow contracts from the core seed, 9 are
 * generated), 40+ postings, three pending chat approvals, five extraction anomalies and the scripted chat answers.
 */
const history = buildLedgerHistory();
const chunks = DOCUMENTS.reduce((n, d) => n + d.element_count, 0);

export const core: SeedFragment = {
  contracts: NEW_CONTRACTS,
  documents: DOCUMENTS,
  terms: TERMS,
  timelines: TIMELINES,
  postings: history.postings,
  invocations: [...pendingInvocations(), ...history.invocations],
  reviews: anomalies(),
  statsBase: {
    documents: { total: DOCUMENTS.length, indexed: DOCUMENTS.length, processing: 0, failed: 0, indexed_chunks: chunks },
    last_ingestion_at: '2026-11-19T16:20:00Z',
    chat: { turns_7d: 38, latency_p50_ms: 2100, latency_p95_ms: 4800 },
    eval: { config_hash: 'a41c9e07', chat_model: 'chat-sim-1', cases: 49, numbers_ok: 26 / 28, refusal_ok: 1, citation_hit: 1 },
    confidence_drop_rate: 0.031,
  },
  chatScripts: CHAT_SCRIPTS,
};
