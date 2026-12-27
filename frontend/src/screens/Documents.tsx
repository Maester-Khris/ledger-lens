import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  type DocumentDetail,
  type DocumentEvent,
  type DocumentStatus,
  type DocumentSummary,
  type ToolInvocationDto,
  getDocument,
  listDocuments,
  listToolInvocations,
  uploadDocument,
} from '../api';
import { CopyButton } from '../components/CopyButton';
import { DocumentViewer } from '../components/DocumentViewer';
import { UploadIcon } from '../components/Icons';
import { type PipelineStep, pipelineSteps } from '../lib/documents';
import { selectableRow } from '../lib/rowSelect';
import { formatUtc, formatUtcFull } from '../lib/time';
import { useDemoMode } from '../lib/useDemoMode';
import './Documents.css';

const POLL_MS = 3000;
const USED_BY_LIMIT = 5;

type Filter = 'all' | DocumentStatus;

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All documents' },
  { id: 'ready', label: 'Indexed' },
  { id: 'processing', label: 'Processing' },
  { id: 'failed', label: 'Failed' },
];

function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function shortSha(sha: string): string {
  return `${sha.slice(0, 6)}…${sha.slice(-4)}`;
}

/** Per-stage elapsed seconds derived from consecutive ingestion events for proportional progress bars. */
function stageDurations(events: DocumentEvent[]): Map<string, number> {
  const durations = new Map<string, number>();
  events.forEach((event, index) => {
    if (index === 0) return;
    const seconds = (Date.parse(event.at) - Date.parse(events[index - 1].at)) / 1000;
    if (Number.isFinite(seconds) && seconds >= 0) durations.set(event.stage, seconds);
  });
  return durations;
}

interface StatusCellProps {
  doc: DocumentSummary;
}

function StatusCell({ doc }: StatusCellProps) {
  if (doc.status === 'ready') {
    return (
      <span className="badge badge--ok badge--pill doc-badge-upper">
        <span className="badge-dot" aria-hidden="true" />
        <span>Indexed</span>
      </span>
    );
  }
  if (doc.status === 'processing') {
    return (
      <span className="badge badge--info badge--pill doc-badge-upper">
        <span className="badge-dot" aria-hidden="true" />
        <span>Processing…</span>
      </span>
    );
  }
  return (
    <span className="doc-status-failed">
      <span className="badge badge--warn badge--pill doc-badge-upper">
        <span className="badge-dot" aria-hidden="true" />
        <span>Failed</span>
      </span>
      {doc.status_note && <span className="mono doc-status-note">{doc.status_note}</span>}
    </span>
  );
}

interface PipelineProps {
  steps: PipelineStep[];
  durations: Map<string, number>;
}

function Pipeline({ steps, durations }: PipelineProps) {
  const maxSeconds = Math.max(0, ...steps.map((step) => durations.get(step.stage) ?? 0));

  return (
    <ol className="pipeline-stepper doc-pipeline-list">
      {steps.map((step) => {
        const seconds = durations.get(step.stage);
        const pct = step.state === 'done' && step.duration !== null && seconds !== undefined && maxSeconds > 0
          ? Math.min(100, (seconds / maxSeconds) * 100)
          : null;
        const timeText = step.state === 'active' ? 'running' : step.state === 'failed' ? 'failed' : step.duration ?? '';
        return (
          <li key={step.stage} className="pipeline-step">
            <div className="pipeline-step-row">
              <span className="pipeline-step-left">
                <span className={`pipeline-check${step.state !== 'done' ? ` pipeline-check--${step.state}` : ''}`} aria-hidden="true">
                  {step.state === 'done' && (
                    <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                      <path d="M2.5 6.2l2.2 2.2 4.8-4.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                <span>{step.label}</span>
              </span>
              {timeText && (
                <span className="pipeline-step-time" title="Time since the previous step">
                  {timeText}
                </span>
              )}
            </div>
            {pct !== null && (
              <div className="pipeline-mini-track" aria-hidden="true">
                <div className="pipeline-mini-fill" style={{ width: `${pct.toFixed(1)}%` }} />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

interface UsedByProps {
  invocations: ToolInvocationDto[];
}

function UsedBy({ invocations }: UsedByProps) {
  if (invocations.length === 0) return <p className="inspector-muted-note">Not used by any tool invocation yet.</p>;
  return (
    <div className="doc-used-list">
      {invocations.slice(0, USED_BY_LIMIT).map((invocation) => (
        <div key={invocation.id} className="doc-used-item">
          <div className="doc-used-meta">
            <div className="mono doc-used-tool">{invocation.tool_name}</div>
            <div className="mono doc-used-ts">{formatUtc(invocation.created_at)}</div>
          </div>
          {invocation.decision?.posting_id ? (
            <Link to={`/ledger?posting=${invocation.decision.posting_id}`} className="action-link">View posting →</Link>
          ) : invocation.approval_required && invocation.decision === null ? (
            <Link to="/review#approvals" className="action-link">Awaiting approval →</Link>
          ) : (
            <span className="inspector-muted-note">{invocation.decision ? 'Rejected' : 'Lookup'}</span>
          )}
        </div>
      ))}
    </div>
  );
}

export function Documents() {
  const demoMode = useDemoMode();
  const [filter, setFilter] = useState<Filter>('all');
  const [summaries, setSummaries] = useState<DocumentSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DocumentDetail | undefined>();
  const [invocations, setInvocations] = useState<ToolInvocationDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!viewerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setViewerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewerOpen]);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      listDocuments()
        .then((rows) => {
          if (cancelled) return;
          setSummaries(rows);
          setError(null);
        })
        .catch((e: Error) => !cancelled && setError(e.message));
    void load();
    const timer = window.setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    listToolInvocations({ limit: 200 })
      .then(setInvocations)
      .catch(() => setInvocations([]));
  }, []);

  const currentId = selectedId ?? summaries[0]?.id ?? null;
  const current = summaries.find((s) => s.id === currentId);
  // Refetch detail only when selection or ingestion progress changes, not on every poll.
  const progressKey = current ? `${current.status}:${current.element_count}` : null;

  useEffect(() => {
    if (!currentId) return;
    getDocument(currentId)
      .then(setDetail)
      .catch((e: Error) => setError(e.message));
  }, [currentId, progressKey]);

  const rows = filter === 'all' ? summaries : summaries.filter((d) => d.status === filter);
  const count = (id: Filter) => (id === 'all' ? summaries.length : summaries.filter((d) => d.status === id).length);
  const indexedChunks = summaries.reduce((sum, d) => sum + (d.status === 'ready' ? d.element_count : 0), 0);
  const preview = detail && detail.id === currentId ? detail.preview : [];
  const usedBy = useMemo(() => (current ? invocations.filter((inv) => inv.input.document_id === current.id) : []), [invocations, current]);
  const durations = useMemo(() => (current ? stageDurations(current.events) : new Map<string, number>()), [current]);

  const onUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const { document_id } = await uploadDocument(file);
      setSelectedId(document_id);
      setSummaries(await listDocuments());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    }
  };

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Documents</h1>
          <p className="page-subtitle">
            Every uploaded contract and its ingestion pipeline - parse, tokenise, index, extract. Answers in Chat cite
            these chunks by page and section.
          </p>
          <p className="doc-page-note">
            Parser: Docling (local) · PII: Presidio tokens · Search: Postgres full-text + Pinecone · Embeddings:
            text-embedding-3-small
          </p>
        </div>
        {demoMode ? (
          <div className="doc-upload">
            <span className="mono doc-upload-note">Uploads are off in the public demo.</span>
          </div>
        ) : (
          <div className="doc-upload">
            <input
              ref={fileInput}
              type="file"
              accept="application/pdf"
              hidden
              onChange={(e) => void onUpload(e.target.files?.[0])}
            />
            <button type="button" className="btn btn-primary btn-sm" onClick={() => fileInput.current?.click()}>
              <UploadIcon size={14} /> Upload document
            </button>
            <span className="mono doc-upload-note">PDF with a text layer · scanned files are rejected</span>
            {error && (
              <span className="mono doc-upload-error" role="alert">
                {error}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="filter-bar">
        <div className="filter-pills">
          {FILTERS.map((f) => (
            <button
              type="button"
              key={f.id}
              aria-pressed={filter === f.id}
              className={`filter-pill${filter === f.id ? ' is-active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              <span>{f.label}</span>
              <span className="filter-pill-count">{count(f.id)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="master-detail">
        <section className="card card--elevated doc-table-card">
          <div className="table-wrap">
            <table className="data-table data-table--responsive data-table--labeled doc-table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th className="col-num">Pages</th>
                  <th className="col-num">Chunks</th>
                  <th>Uploaded</th>
                  <th className="col-num">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((doc) => (
                  <tr
                    key={doc.id}
                    data-testid={`document-${doc.id}`}
                    className={doc.id === currentId ? 'row-selected' : undefined}
                    {...selectableRow(doc.id === currentId, () => setSelectedId(doc.id))}
                  >
                    <td data-label="DOCUMENT">
                      <div className="doc-cell-title" title={doc.title}>
                        {doc.title}
                      </div>
                      {doc.description && <div className="doc-cell-sub">{doc.description}</div>}
                      <div className="doc-cell-id">{doc.id}</div>
                    </td>
                    <td data-label="PAGES" className="num col-num">{doc.page_count}</td>
                    <td data-label="CHUNKS" className="num col-num">{doc.element_count || '-'}</td>
                    <td data-label="UPLOADED" className="col-ts">{formatUtc(doc.uploaded_at)}</td>
                    <td data-label="STATUS" className="col-num">
                      <StatusCell doc={doc} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card-footer">
            <span className="mono-label">
              {summaries.length} documents · {indexedChunks} chunks indexed
            </span>
            <span className="mono-label">All timestamps UTC</span>
          </div>
        </section>

        <aside className="inspector-sticky doc-inspector">
          {current ? (
            <section className="card card--elevated inspector-card">
              <div className="inspector-head">
                <div className="inspector-head-row">
                  <span className="mono-label">Document</span>
                  <StatusCell doc={current} />
                </div>
                <h2 className="inspector-title">{current.title}</h2>
                <div className="inspector-id-chip">
                  <span>{current.id}</span>
                  <CopyButton value={current.id} />
                </div>
              </div>

              <div className="inspector-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setViewerOpen(true)}>
                  View document
                </button>
                <Link className="btn btn-secondary btn-sm" to={`/chat?document=${detail?.id || current.id}`}>
                  Ask about this document
                </Link>
              </div>

              <dl className="kv-list doc-kv-list">
                <div className="kv-row">
                  <dt className="kv-key">Pages</dt>
                  <dd className="kv-val">{current.page_count}</dd>
                </div>
                <div className="kv-row">
                  <dt className="kv-key">Chunks</dt>
                  <dd className="kv-val">{current.element_count || '-'}</dd>
                </div>
                <div className="kv-row">
                  <dt className="kv-key">Uploaded</dt>
                  <dd className="kv-val">{formatUtcFull(current.uploaded_at)}</dd>
                </div>
                <div className="kv-row">
                  <dt className="kv-key">Size</dt>
                  <dd className="kv-val">{formatBytes(current.byte_size)}</dd>
                </div>
                <div className="kv-row">
                  <dt className="kv-key">SHA-256</dt>
                  <dd className="kv-val doc-kv-inline">
                    <span>{shortSha(current.file_sha256)}</span>
                    <CopyButton value={current.file_sha256} />
                  </dd>
                </div>
              </dl>

              <div className="inspector-section">
                <span className="mono-label">Pipeline</span>
                <Pipeline steps={pipelineSteps(current.events, current.status)} durations={durations} />
                {current.status === 'failed' && current.status_note && (
                  <p className="inspector-muted-note">{current.status_note}</p>
                )}
              </div>

              <div className="inspector-section">
                <div className="inspector-section-head">
                  <span className="mono-label">Chunks</span>
                  <span className="badge badge--neutral">{current.element_count}</span>
                </div>
                {preview.length === 0 ? (
                  <p className="inspector-muted-note">No chunks indexed yet.</p>
                ) : (
                  <>
                    <div className="chunk-list">
                      {preview.map((c) => {
                        const sectionLabel = c.section_path.join(' › ') || c.kind;
                        const featured = sectionLabel.toLowerCase().includes('fee schedule');
                        return (
                          <article key={c.ordinal} className={`chunk-item${featured ? ' chunk-item--featured' : ''}`}>
                            <div className="chunk-ref">
                              p.{c.page_start} · {sectionLabel}
                            </div>
                            <p className="chunk-body">{c.text}</p>
                          </article>
                        );
                      })}
                    </div>
                    <p className="inspector-muted-note">
                      Showing the first {preview.length} of {current.element_count} chunks.
                    </p>
                  </>
                )}
              </div>

              <div className="inspector-section">
                <span className="mono-label">Used by</span>
                <UsedBy invocations={usedBy} />
              </div>
            </section>
          ) : (
            <section className="card card--elevated inspector-card">
              <div className="inspector-section">
                <p className="inspector-muted-note">Upload a contract to get started.</p>
              </div>
            </section>
          )}
        </aside>
      </div>

      {viewerOpen && current && (
        <div className="viewer-sheet" role="dialog" aria-modal="false" aria-label={`${current.title} viewer`}>
          <Suspense fallback={<p className="viewer-sheet__loading">Loading viewer…</p>}>
            <DocumentViewer
              documentId={current.id}
              version={current.version}
              title={current.title}
              onClose={() => setViewerOpen(false)}
            />
          </Suspense>
        </div>
      )}
    </>
  );
}
