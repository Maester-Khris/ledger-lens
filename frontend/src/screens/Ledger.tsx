import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { type PostingPage, type PostingSourceDto, type ToolInvocationDto, listPostings, listToolInvocations, reversePosting } from '../api';
import { CopyButton } from '../components/CopyButton';
import { DemoPostings } from '../components/DemoPostings';
import { CheckIcon, LockIcon, SearchIcon } from '../components/Icons';
import { HeldPostings } from '../components/workspace/HeldPostings';
import { type PostingStatus, type PostingView, toPostingView } from '../lib/postings';
import { selectableRow } from '../lib/rowSelect';
import { formatUtc, formatUtcFull } from '../lib/time';
import { useDemoMode } from '../lib/useDemoMode';
import './Ledger.css';

const PAGE_SIZE = 50;

const SOURCE_FILTERS: Array<{ id: 'all' | PostingSourceDto; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'ai_tool', label: 'AI tool' },
  { id: 'fee_run', label: 'Fee run' },
  { id: 'api', label: 'API' },
];

const SOURCE_BADGE: Record<PostingSourceDto, { className: string; label: string }> = {
  ai_tool: { className: 'badge--ok', label: 'AI TOOL' },
  fee_run: { className: 'badge--neutral', label: 'FEE RUN' },
  api: { className: 'badge--info', label: 'API' },
  stress_test: { className: 'badge--warn', label: 'STRESS TEST' },
};

const STATUS_BADGE: Record<PostingStatus, { className: string; label: string }> = {
  posted: { className: 'badge--ok', label: 'POSTED' },
  reversed: { className: 'badge--neutral', label: 'REVERSED' },
  reversal: { className: 'badge--info', label: 'REVERSAL' },
};

interface ProvenanceProps {
  postingId: string;
}

function Provenance({ postingId }: ProvenanceProps) {
  const [invocations, setInvocations] = useState<ToolInvocationDto[] | null>(null);

  useEffect(() => {
    listToolInvocations({ postingId })
      .then(setInvocations)
      .catch(() => setInvocations([]));
  }, [postingId]);

  if (invocations === null) return <p className="inspector-muted-note">Loading provenance…</p>;
  const invocation = invocations[0];
  if (!invocation) return <p className="inspector-muted-note">No tool invocation is linked to this posting.</p>;
  return (
    <div className="kv-list">
      <div className="kv-row ledger-kv-row">
        <span className="kv-key">Tool</span>
        <span className="kv-val">{invocation.tool_name}</span>
      </div>
      <div className="kv-row ledger-kv-row">
        <span className="kv-key">Model</span>
        <span className="kv-val">{invocation.model_id}</span>
      </div>
      <div className="kv-row ledger-kv-row">
        <span className="kv-key">Prompt</span>
        <span className="kv-val">{invocation.prompt_version}</span>
      </div>
      <div className="kv-row ledger-kv-row">
        <span className="kv-key">Chat session</span>
        <Link to="/chat" className="kv-val text-link">{invocation.session_id}</Link>
      </div>
      <div className="kv-row ledger-kv-row">
        <span className="kv-key">Approved by</span>
        <span className="kv-val">
          {invocation.decision ? `${invocation.decision.decided_by} · ${formatUtc(invocation.decision.decided_at)}` : '-'}
        </span>
      </div>
    </div>
  );
}

interface ReverseActionProps {
  posting: PostingView;
  onReversed: (reversalId: string) => void;
  onHeld: () => void;
}

function ReverseAction({ posting, onReversed, onHeld }: ReverseActionProps) {
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [held, setHeld] = useState(false);

  const reverse = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const reversal = await reversePosting(posting.id);
      if ('proposal_id' in reversal) {
        setHeld(true);
        onHeld();
      }
      else onReversed(reversal.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The reversal was not posted');
    } finally {
      setSubmitting(false);
    }
  };

  if (held) {
    return <p className="inspector-muted-note ledger-actions-note" role="status">Waiting for a second billing user to approve this reversal.</p>;
  }
  if (!confirming) {
    return (
      <>
        <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setConfirming(true)}>
          Reverse posting
        </button>
        <p className="inspector-muted-note ledger-actions-note">
          Creates a compensating posting. The original stays in the ledger.
        </p>
      </>
    );
  }
  return (
    <>
      <div className="ledger-confirm-row">
        <button type="button" className="btn btn-primary btn-sm" disabled={submitting} onClick={() => void reverse()}>
          {submitting ? 'Posting reversal…' : 'Confirm reversal'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={submitting} onClick={() => setConfirming(false)}>
          Cancel
        </button>
      </div>
      {error && (
        <p className="ledger-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function Ledger() {
  const demoMode = useDemoMode();
  const [searchParams] = useSearchParams();
  const [postings, setPostings] = useState<PostingView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get('posting'));
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | PostingSourceDto>('all');
  const [includeStress, setIncludeStress] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [heldVersion, setHeldVersion] = useState(0);

  const fetchPage = useCallback(
    (cursor?: string) =>
      listPostings({ source: sourceFilter === 'all' ? undefined : sourceFilter, includeStress, limit: PAGE_SIZE, cursor }),
    [sourceFilter, includeStress],
  );

  const showPage = (page: PostingPage, append: boolean) => {
    const views = page.items.map(toPostingView);
    setPostings((current) => (append ? [...current, ...views] : views));
    setNextCursor(page.next_cursor);
    setError(null);
  };

  const showError = (e: unknown) => setError(e instanceof Error ? e.message : 'Could not load postings');

  // Callers flag `loading` from the event that caused the fetch; the effect only sets state once data arrives.
  const load = (cursor?: string) =>
    fetchPage(cursor)
      .then((page) => showPage(page, cursor !== undefined))
      .catch(showError)
      .finally(() => setLoading(false));

  useEffect(() => {
    let cancelled = false; // A filter change mid-flight must not let the older response win.
    fetchPage()
      .then((page) => !cancelled && showPage(page, false))
      .catch((e: unknown) => !cancelled && showError(e))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fetchPage]);

  const q = query.trim().toLowerCase();
  const rows = postings.filter(
    (p) => !q || [p.id, p.idempotencyKey, p.description].some((field) => field.toLowerCase().includes(q)),
  );
  const selected = postings.find((p) => p.id === selectedId) ?? rows[0];

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <div className="ledger-title-row">
            <h1 className="page-title">Postings</h1>
            <span className="badge badge--neutral badge--pill">
              <LockIcon size={11} />
              <span>Append-only</span>
            </span>
          </div>
          <p className="page-subtitle">
            Every journal entry in the double-entry ledger. Postings are never edited - a correction is a compensating
            reversal.
          </p>
        </div>
      </div>

      {demoMode && <DemoPostings />}

      <div className="ledger-toolbar">
        <div className="ledger-filter-groups">
          <div className="filter-pills" role="group" aria-label="Filter by source">
            {SOURCE_FILTERS.map((f) => (
              <button
                type="button"
                key={f.id}
                aria-pressed={sourceFilter === f.id}
                className={`filter-pill${sourceFilter === f.id ? ' is-active' : ''}`}
                onClick={() => {
                  setLoading(true);
                  setSourceFilter(f.id);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="ledger-filter-divider" aria-hidden="true" />
          <label className="ledger-checkbox">
            <input
              type="checkbox"
              checked={includeStress}
              onChange={(event) => {
                setLoading(true);
                setIncludeStress(event.target.checked);
              }}
            />
            Include stress-test postings
          </label>
        </div>

        <div className="ledger-toolbar-right">
          <div className="ledger-search">
            <SearchIcon size={14} />
            <input
              type="text"
              aria-label="Filter postings"
              placeholder="Filter by posting ID, idempotency key, or description…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <span className="filter-count">{rows.length} postings</span>
        </div>
      </div>

      {error && (
        <p className="ledger-error" role="alert">
          {error}
        </p>
      )}

      {!demoMode && (
        <HeldPostings
          refreshKey={heldVersion}
          onDecided={(approved) => {
            setHeldVersion((v) => v + 1);
            if (approved) void load();
          }}
        />
      )}

      <div className="master-detail">
        <section className="card card--elevated">
          <div className="table-wrap">
            <table className="data-table data-table--responsive data-table--labeled">
              <thead>
                <tr>
                  <th>POSTING</th>
                  <th>DESCRIPTION</th>
                  <th className="col-num">AMOUNT</th>
                  <th>CREATED</th>
                  <th className="col-num">SOURCE</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((posting) => {
                  const statusBadge = STATUS_BADGE[posting.status];
                  const sourceBadge = SOURCE_BADGE[posting.source];
                  const isSelected = posting.id === selected?.id;
                  const rowClass = [
                    'ledger-row',
                    isSelected ? 'row-selected' : '',
                    posting.status === 'reversed' ? 'ledger-row--reversed' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <tr
                      key={posting.id}
                      className={rowClass}
                      {...selectableRow(isSelected, () => setSelectedId(posting.id))}
                    >
                      <td data-label="POSTING" className="ledger-id">{posting.id.slice(0, 8)}</td>
                      <td data-label="DESCRIPTION">
                        <div className="ledger-desc-main">{posting.description}</div>
                        <div className="ledger-idem" title={posting.idempotencyKey}>
                          {posting.idempotencyKey}
                        </div>
                      </td>
                      <td data-label="AMOUNT" className="col-num">
                        <div className="ledger-amount-stack">
                          <span
                            className={`ledger-amount-val${
                              posting.status === 'reversed' ? ' ledger-amount-val--reversed' : ''
                            }`}
                          >
                            {posting.amount}
                          </span>
                          <span className={`badge ${statusBadge.className}`}>{statusBadge.label}</span>
                        </div>
                      </td>
                      <td data-label="CREATED" className="col-ts">{formatUtc(posting.createdAt)}</td>
                      <td data-label="SOURCE" className="col-num">
                        <span className={`badge ${sourceBadge.className}`}>{sourceBadge.label}</span>
                      </td>
                    </tr>
                  );
                })}
                {!loading && rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="ledger-empty">
                      No postings match. Approve a fee correction in Review, or post through the API.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="card-footer ledger-card-footer">
            <span className="mono-label">
              {loading ? 'Loading…' : `Showing ${rows.length} postings`}
              {nextCursor && !loading && (
                <>
                  {' · '}
                  <button
                    type="button"
                    className="action-link ledger-link-btn"
                    onClick={() => {
                      setLoading(true);
                      void load(nextCursor);
                    }}
                  >
                    Load more
                  </button>
                </>
              )}
            </span>
            <span className="ledger-footer-verify">
              <CheckIcon size={13} />
              <span>Every posting balances - debits = credits enforced by a database constraint</span>
            </span>
          </div>
        </section>

        <aside className="inspector-sticky">
          {selected ? (
            <section className="card card--elevated inspector-card">
              <div className="inspector-head">
                <div className="inspector-head-row">
                  <div className="inspector-id-chip">
                    <span>POSTING</span>
                    <span>{selected.id}</span>
                    <CopyButton value={selected.id} />
                  </div>
                  <span className="badge badge--neutral">IMMUTABLE</span>
                </div>

                <h2 className="inspector-title">{selected.description}</h2>

                <div className="ledger-inspector-hero">
                  <div
                    className={`ledger-inspector-amount${
                      selected.status === 'reversed' ? ' ledger-amount-val--reversed' : ''
                    }`}
                  >
                    {selected.amount}
                  </div>
                  <div className="ledger-inspector-status-row">
                    <span className={`badge ${STATUS_BADGE[selected.status].className} badge--pill`}>
                      <span className="badge-dot" aria-hidden="true" />
                      <span>{STATUS_BADGE[selected.status].label}</span>
                    </span>
                    <span className="col-ts mono">Created {formatUtcFull(selected.createdAt)}</span>
                  </div>
                </div>
              </div>

              <div className="inspector-section">
                <div className="inspector-section-head">
                  <span className="mono-label">Journal entries</span>
                  <span className={`badge ${selected.balanced ? 'badge--ok' : 'badge--danger'} badge--pill`}>
                    <span className="badge-dot" aria-hidden="true" />
                    <span>{selected.balanced ? 'BALANCED' : 'UNBALANCED'}</span>
                  </span>
                </div>

                <div className="chat-journal-table-wrap">
                  <table className="data-table data-table--responsive data-table--labeled">
                    <thead>
                      <tr>
                        <th>ACCOUNT</th>
                        <th className="col-num">DEBIT</th>
                        <th className="col-num">CREDIT</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.lines.map((line, index) => (
                        <tr key={index}>
                          <td data-label="ACCOUNT" className="ledger-acct-name">{line.account}</td>
                          <td data-label="DEBIT" className="num col-num">{line.debit ?? '-'}</td>
                          <td data-label="CREDIT" className="num col-num">{line.credit ?? '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>Total</td>
                        <td data-label="DEBIT" className="num col-num">{selected.debitTotal}</td>
                        <td data-label="CREDIT" className="num col-num">{selected.creditTotal}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="inspector-section">
                <span className="mono-label">Idempotency</span>
                <div className="idem-box">
                  <span>{selected.idempotencyKey}</span>
                  <CopyButton value={selected.idempotencyKey} />
                </div>
                <p className="inspector-muted-note">
                  Replaying this key returns this same posting. Same key with a different payload is rejected (409).
                </p>
              </div>

              {selected.source === 'ai_tool' && (
                <div className="inspector-section">
                  <span className="mono-label">AI provenance</span>
                  <Provenance postingId={selected.id} />
                </div>
              )}

              <div className="inspector-actions ledger-inspector-actions">
                {selected.reversedBy ? (
                  <button
                    type="button"
                    className="action-link ledger-link-btn"
                    onClick={() => setSelectedId(selected.reversedBy)}
                  >
                    Reversed by {selected.reversedBy.slice(0, 8)} →
                  </button>
                ) : selected.status === 'reversal' ? (
                  <Link
                    to={`/ledger?posting=${selected.reverses}`}
                    className="action-link"
                    onClick={() => setSelectedId(selected.reverses)}
                  >
                    Reverses {selected.reverses?.slice(0, 8)} →
                  </Link>
                ) : demoMode ? (
                  <p className="inspector-muted-note ledger-actions-note">
                    Reversals are off in the public demo: the ledger is append-only, so a public reversal would stay forever.
                  </p>
                ) : (
                  <ReverseAction
                    key={selected.id}
                    posting={selected}
                    onHeld={() => setHeldVersion((v) => v + 1)}
                    onReversed={(reversalId) => {
                      setSelectedId(reversalId);
                      void load();
                    }}
                  />
                )}
              </div>
            </section>
          ) : (
            <section className="card card--elevated inspector-card">
              <div className="inspector-section">
                <p className="inspector-muted-note">{loading ? 'Loading…' : 'Select a posting to see its journal entries.'}</p>
              </div>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
