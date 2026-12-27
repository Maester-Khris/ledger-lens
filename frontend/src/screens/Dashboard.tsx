import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  type ConfigDto,
  type DocumentSummary,
  type PostingSourceDto,
  type StatsDto,
  getConfig,
  getStats,
  listDocuments,
  listPostings,
} from '../api';
import { type PostingView, toPostingView } from '../lib/postings';
import { evalScore, formatAgo, formatMs, formatPercent } from '../lib/stats';
import { formatUtc } from '../lib/time';
import './Dashboard.css';

const RECENT_POSTINGS = 5;
const CONTRACTS_SHOWN = 6;

interface DashboardData {
  stats: StatsDto;
  config: ConfigDto;
  documents: DocumentSummary[];
  postings: PostingView[];
  loadedAt: number;
}

const SOURCE_BADGE: Record<PostingSourceDto, string> = {
  ai_tool: 'badge--ok',
  api: 'badge--info',
  fee_run: 'badge--neutral',
  stress_test: 'badge--warn',
};

const DOC_BADGE: Record<DocumentSummary['status'], { cls: string; label: string }> = {
  ready: { cls: 'badge--ok', label: 'INDEXED' },
  processing: { cls: 'badge--warn', label: 'PROCESSING' },
  failed: { cls: 'badge--danger', label: 'FAILED' },
};

interface StatTileProps {
  label: string;
  value: string;
  detail: string;
  tone?: 'accent' | 'warn';
  muted?: boolean;
  to?: string;
}

function StatTile({ label, value, detail, tone, muted, to }: StatTileProps) {
  const cardClass = [
    'kpi-card',
    tone === 'accent' ? 'kpi-card--accent' : '',
    tone === 'warn' ? 'kpi-card--warn' : '',
    muted ? 'kpi-card--muted' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const valueClass = `kpi-value${tone === 'accent' ? ' kpi-value--ok' : tone === 'warn' ? ' kpi-value--warn' : ''}`;
  const body = (
    <>
      <div className="kpi-label">{label}</div>
      <div className={valueClass}>{value}</div>
      <p className="kpi-desc">{detail}</p>
    </>
  );
  return to ? (
    <Link to={to} className={cardClass}>
      {body}
    </Link>
  ) : (
    <article className={cardClass} aria-disabled={muted || undefined}>
      {body}
    </article>
  );
}

interface QueueRowProps {
  count: number;
  label: string;
  detail: string;
  to: string;
  action: string;
}

function QueueRow({ count, label, detail, to, action }: QueueRowProps) {
  return (
    <div className="attention-row">
      <div className={`attention-count ${count === 0 ? 'attention-count--zero' : 'attention-count--warn'}`}>
        {count}
      </div>
      <div>
        <div className="attention-title">{label}</div>
        <p className="attention-desc">{detail}</p>
      </div>
      <Link to={to} className="action-link">
        {action} →
      </Link>
    </div>
  );
}

interface TelemetryRowProps {
  label: string;
  value: string;
  note?: string;
}

function TelemetryRow({ label, value, note }: TelemetryRowProps) {
  return (
    <div className="kv-row">
      <span className="kv-key">{label}</span>
      <div className="kv-val-group">
        <span className="kv-val">{value}</span>
        {note && <span className="kv-sub">{note}</span>}
      </div>
    </div>
  );
}

export function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getStats(), getConfig(), listDocuments(), listPostings({ limit: RECENT_POSTINGS })])
      .then(([stats, config, documents, page]) => {
        if (!cancelled) setData({ stats, config, documents, postings: page.items.map(toPostingView), loadedAt: Date.now() });
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const needs = data ? data.stats.reviews_pending + data.stats.approvals_pending + data.stats.documents.failed : 0;

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">What needs a person, how the corpus looks, and what posted recently.</p>
        </div>
        <Link to="/chat" className="btn btn-primary">
          Ask the assistant
        </Link>
      </div>

      {error && (
        <div className="card card-body dash-error" role="alert">
          <strong>Couldn't reach the API.</strong> {error}. Start the backend with{' '}
          <code className="inline-code">uvicorn app.main:app</code> and reload.
        </div>
      )}

      {!error && data === null && <p className="dash-loading">Loading…</p>}

      {data && (
        <>
          <section className="kpi-grid" aria-label="Corpus summary">
            <StatTile
              label="Documents indexed"
              value={`${data.stats.documents.indexed} / ${data.stats.documents.total}`}
              detail={`${data.stats.documents.indexed_chunks.toLocaleString('en-US')} chunks indexed`}
            />
            <StatTile
              label="Needs review"
              value={String(data.stats.reviews_pending + data.stats.approvals_pending)}
              detail={`${data.stats.reviews_pending} fields · ${data.stats.approvals_pending} corrections`}
              tone={data.stats.reviews_pending + data.stats.approvals_pending > 0 ? 'warn' : undefined}
              to="/review"
            />
            <StatTile
              label="Confidence drop-rate"
              value="-"
              detail="Rolling 7-day window · not tracked in this demo"
              muted
            />
            <StatTile
              label="Golden-set eval"
              value={data.stats.eval ? formatPercent(evalScore(data.stats.eval)) : '-'}
              detail={
                data.stats.eval
                  ? `${data.stats.eval.cases} cases · numbers ${formatPercent(data.stats.eval.numbers_ok)} · refusals ${formatPercent(data.stats.eval.refusal_ok)} · citations ${formatPercent(data.stats.eval.citation_hit)}`
                  : 'No golden-set run for the running configuration'
              }
              tone={data.stats.eval ? 'accent' : undefined}
              muted={!data.stats.eval}
            />
          </section>

          <div className="bento-split">
            <div className="bento-col">
              <section className="card attention-card">
                <div className="card-header">
                  <h2 className="section-heading">Needs a person</h2>
                  <span className={`badge ${needs > 0 ? 'badge--warn' : 'badge--neutral'}`}>
                    {needs} {needs === 1 ? 'item' : 'items'} waiting
                  </span>
                </div>

                <div className="attention-list">
                  <QueueRow
                    count={data.stats.reviews_pending}
                    label="extracted fields to review"
                    detail="Held back because the quote couldn't be grounded, a validator failed, the page was hard to read, or an independent re-reading disagreed."
                    to="/review"
                    action="Review fields"
                  />
                  <QueueRow
                    count={data.stats.approvals_pending}
                    label="fee corrections to approve"
                    detail="Billing reconciliation found a gap. Nothing posts to the ledger until someone approves it."
                    to="/review#approvals"
                    action="Review corrections"
                  />
                  <QueueRow
                    count={data.stats.documents.failed}
                    label="documents failed ingestion"
                    detail="Usually a scanned PDF without a text layer."
                    to="/documents"
                    action="Open documents"
                  />
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2 className="section-heading">Recent postings</h2>
                  <Link to="/ledger" className="action-link">
                    Open the ledger →
                  </Link>
                </div>

                {data.postings.length === 0 ? (
                  <div className="card-body">
                    <p className="page-subtitle">No postings yet. Approved corrections and fee runs will appear here.</p>
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table className="data-table data-table--responsive">
                      <thead>
                        <tr>
                          <th>Created</th>
                          <th>Description</th>
                          <th>Source</th>
                          <th className="col-num">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.postings.map((p) => (
                          <tr key={p.id}>
                            <td className="col-ts">{formatUtc(p.createdAt)}</td>
                            <td>
                              <Link to={`/ledger?posting=${p.id}`} className="table-desc-link">
                                {p.description}
                              </Link>
                            </td>
                            <td>
                              <span className={`badge ${SOURCE_BADGE[p.source]}`}>{p.source}</span>
                            </td>
                            <td className="num col-num">{p.amount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>

            <div className="bento-col">
              <section className="card dash-run-card">
                <div className="card-header">
                  <h2 className="section-heading">Run a governed decision</h2>
                </div>
                <div className="card-body">
                  <p className="dash-note">
                    Propose, recompute, pass the policy gate, sign and verify one decision in the playground. Seeded data, nothing is processed live.
                  </p>
                  <Link to="/playground" className="btn btn-primary">
                    Run a governed decision
                  </Link>
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2 className="section-heading">Corpus &amp; telemetry</h2>
                </div>

                <div className="kv-list">
                  <TelemetryRow
                    label="Documents"
                    value={`${data.stats.documents.total}`}
                    note={`${data.stats.documents.processing} processing · ${data.stats.documents.failed} failed`}
                  />
                  <TelemetryRow
                    label="Indexed chunks"
                    value={data.stats.documents.indexed_chunks.toLocaleString('en-US')}
                    note={data.config.vector_store}
                  />
                  <TelemetryRow
                    label="Embeddings"
                    value={data.config.embedding_model}
                    note={`${data.config.embedding_dimensions} dimensions`}
                  />
                  <TelemetryRow label="Chat model" value={data.config.chat_model} />
                  <TelemetryRow
                    label="Last ingestion"
                    value={data.stats.last_ingestion_at ? formatUtc(data.stats.last_ingestion_at) : '-'}
                    note={data.stats.last_ingestion_at ? formatAgo(data.stats.last_ingestion_at, data.loadedAt) : undefined}
                  />
                  <TelemetryRow
                    label="Answer latency (7 d)"
                    value={`p50 ${formatMs(data.stats.chat.latency_p50_ms)} · p95 ${formatMs(data.stats.chat.latency_p95_ms)}`}
                    note={`${data.stats.chat.turns_7d} chat turns`}
                  />
                  <TelemetryRow
                    label="Citation coverage"
                    value={data.stats.eval ? formatPercent(data.stats.eval.citation_hit) : '-'}
                    note="golden set"
                  />
                </div>
              </section>

              <section className="card">
                <div className="card-header">
                  <h2 className="section-heading">Contracts</h2>
                </div>

                {data.documents.length === 0 ? (
                  <div className="card-body">
                    <p className="page-subtitle">
                      No contracts yet. <Link to="/documents" className="text-link">Upload one</Link> to start.
                    </p>
                  </div>
                ) : (
                  <div>
                    {data.documents.slice(0, CONTRACTS_SHOWN).map((doc) => {
                      const badge = DOC_BADGE[doc.status];
                      return (
                        <Link key={doc.id} to="/documents" className="contract-row" title={doc.title}>
                          <span>{doc.title}</span>
                          <span className={`badge ${badge.cls}`}>{badge.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}

                <div className="card-footer">
                  <Link to="/documents" className="action-link">
                    All documents →
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      <footer className="app-footer-bar">
        <Link to="/" className="app-topbar-link">
          ← Back home
        </Link>
      </footer>
    </>
  );
}
