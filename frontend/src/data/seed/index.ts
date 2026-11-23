/**
 * Seed assembly. Each lane owns exactly one fragment file and the import line for it below is added by the
 * orchestrator in Phase 0 (empty fragments), so lanes never edit this file.
 */
import type { DocumentDetail, TermsDto } from '../../api';
import type { SeedFragment, State } from '../types';
import { coreMin } from './core-min';
import { core } from './core';
import { review } from './review';
import { evidence } from './evidence';
import { assurance } from './assurance';
import { receipts } from './receipts';
import { workflows } from './workflows';
import { pub } from './public';
import { historicalProposalsFragment } from './historical-proposals';

const NOW = '2026-11-20T12:00:00Z';

const doc: DocumentDetail = {
  id: 'doc-calloway', document_key: 'calloway-iaa', title: 'Investment Advisory Agreement - Calloway Household',
  source_url: null, version: 1, version_id: 'docv-calloway-1', page_count: 3, byte_size: 184_320,
  file_sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  uploaded_at: '2026-08-02T10:00:00Z', element_count: 9, status: 'ready', status_note: null, description: null, events: [], preview: [],
};
const terms: TermsDto = {
  document_id: doc.id, title: doc.title, version: 1, extraction: null, household: null, coming_soon: [],
  billing_schedule: {
    version: 1, method: 'marginal', valid_from: '2024-01-15',
    tiers: [{ up_to_minor: 100_000_000, rate_bps: '100' }, { up_to_minor: null, rate_bps: '70' }],
  },
};

/** Base state: every collection exists and is empty (or neutral) so fragments only add. */
export const emptyState: State = {
  documents: [doc], postings: [], invocations: [], reviews: [], terms: { [doc.id]: terms }, timelines: { [doc.id]: [] },
  statsBase: {
    documents: { total: 1, indexed: 1, processing: 0, failed: 0, indexed_chunks: 9 },
    last_ingestion_at: '2026-08-02T10:00:00Z',
    chat: { turns_7d: 0, latency_p50_ms: null, latency_p95_ms: null },
    eval: null, confidence_drop_rate: null,
  },
  contracts: [], proposals: [], receipts: {}, reviewers: [], canaries: [], workflows: [], exports: [],
  status: { uptimePct: 100, extractionP50Ms: 0, extractionP95Ms: 0, deterministicPassPct: 100, syncs: [], lastCronAt: NOW },
  evals: { datasets: [], weaknesses: [] },
  changelog: [], chatScripts: [], chatTurns: 0,
};

/** Concatenate; an item whose `id` (or `workflowId`) already exists replaces the earlier one in place. */
function mergeById(cur: unknown[], add: unknown[]): unknown[] {
  const keyOf = (x: unknown): string | undefined => {
    const o = x as { id?: string; workflowId?: string } | null;
    return o && typeof o === 'object' ? (o.id ?? o.workflowId) : undefined;
  };
  const out = [...cur];
  for (const item of add) {
    const k = keyOf(item);
    const at = k === undefined ? -1 : out.findIndex((x) => keyOf(x) === k);
    if (at >= 0) out[at] = item;
    else out.push(item);
  }
  return out;
}

export function mergeSeed(base: State, fragments: SeedFragment[]): State {
  const out = structuredClone(base) as unknown as Record<string, unknown>;
  for (const f of fragments) {
    for (const [key, value] of Object.entries(f)) {
      const cur = out[key];
      if (Array.isArray(cur) && Array.isArray(value)) out[key] = mergeById(cur, value);
      else if (cur && value && typeof cur === 'object' && typeof value === 'object' && !Array.isArray(cur)) {
        out[key] = { ...(cur as object), ...(value as object) };
      } else if (value !== undefined) out[key] = value;
    }
  }
  return out as unknown as State;
}

export const seedState: State = mergeSeed(emptyState, [coreMin, core, review, evidence, assurance, receipts, workflows, pub, historicalProposalsFragment]);
