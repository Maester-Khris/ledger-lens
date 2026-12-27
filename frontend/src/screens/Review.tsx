import { Suspense, useCallback, useEffect, useState } from 'react';
import {
  type DocumentSummary,
  type ReviewItemDto,
  type ToolInvocationDto,
  listDocuments,
  listReviews,
  listToolInvocations,
} from '../api';
import { ApprovalCard } from '../components/ApprovalCard';
import { DocumentViewer } from '../components/DocumentViewer';
import { Pager } from '../components/Pager';
import { paginate } from '../lib/paginate';
import {
  type ViewerTarget,
  approvalTarget,
  fieldTarget,
} from '../lib/review';
import { useScope } from '../lib/scope';
import { DiffCard, FieldReviewCard } from './ReviewParts';
import './Review.css';

export { DiffCard };

const PAGE_SIZE = 5;

type QueueFilter = 'all' | 'anomalies' | 'approvals';

const FILTERS: { id: QueueFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'anomalies', label: 'Extraction anomalies' },
  { id: 'approvals', label: 'Fee corrections' },
];

export function Review() {
  const scope = useScope();
  const [items, setItems] = useState<ReviewItemDto[] | null>(null);
  const [approvals, setApprovals] = useState<ToolInvocationDto[] | null>(null);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fieldPage, setFieldPage] = useState(1);
  const [approvalPage, setApprovalPage] = useState(1);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<QueueFilter>('all');

  const load = useCallback(() => {
    Promise.all([listReviews(), listToolInvocations({ pending: true }), listDocuments()])
      .then(([reviewItems, pending, docs]) => {
        setItems(reviewItems);
        setApprovals(pending);
        setDocuments(docs);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const fields = paginate(items ?? [], fieldPage, PAGE_SIZE);
  const corrections = paginate(approvals ?? [], approvalPage, PAGE_SIZE);

  // Everything the viewer can show, in list order; the first one is shown until the reviewer picks another.
  const targets: ViewerTarget[] = [
    ...(items ?? []).map(fieldTarget),
    ...(approvals ?? []).flatMap((invocation) => approvalTarget(invocation, documents) ?? []),
  ];
  const selected = targets.find((t) => t.key === selectedKey) ?? targets[0] ?? null;

  const showAnomalies = activeFilter === 'all' || activeFilter === 'anomalies';
  const showApprovals = activeFilter === 'all' || activeFilter === 'approvals';
  const totalCount = (items?.length ?? 0) + (approvals?.length ?? 0);
  const visibleCount = (showAnomalies ? (items?.length ?? 0) : 0) + (showApprovals ? (approvals?.length ?? 0) : 0);

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Review</h1>
          <p className="page-subtitle">
            Every AI decision that reaches this screen is logged in the audit trail. Decisions are recorded append-only
            with your name and the time - nothing reaches the assistant or the ledger until someone decides.
          </p>
          <p className="mono-label" data-testid="page-scope-line">Showing: {scope.label}</p>
        </div>

        <div className="header-metrics">
          <div className="header-metric">
            <span className="mono-label">Extraction anomalies</span>
            <span className="header-metric-val">{items?.length ?? '…'}</span>
          </div>
          <div className="header-metric header-metric--highlight">
            <span className="mono-label">Awaiting sign-off</span>
            <span className="header-metric-val">{approvals?.length ?? '…'}</span>
          </div>
        </div>
      </div>

      <div className="filter-bar">
        <div className="filter-pills" role="group" aria-label="Filter queue">
          {FILTERS.map((filter) => {
            const active = activeFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                className={`filter-pill${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => setActiveFilter(filter.id)}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
        <div className="filter-count">
          {items === null && approvals === null ? 'Loading…' : `Showing ${visibleCount} of ${totalCount} items`}
        </div>
      </div>

      {error && (
        <p className="review-error" role="alert">
          {error}
        </p>
      )}

      <div className="review-panes">
        <div className="review-list-pane">
          {showAnomalies && (
            <section className="review-section">
              <div className="review-section-head">
                <h2 className="section-heading">Extraction anomaly queue ({items?.length ?? '…'})</h2>
                <p className="review-hint">
                  Held back because the quote couldn't be grounded, a validator failed, the page was hard to read, or an
                  independent re-reading disagreed.
                </p>
              </div>
              {items === null ? (
                <div className="card card-body">
                  <p className="review-queue-empty">Loading…</p>
                </div>
              ) : items.length === 0 ? (
                <div className="card card-body">
                  <p className="review-queue-empty">
                    No fields are waiting. Every extracted field is either accepted or decided.
                  </p>
                </div>
              ) : (
                <>
                  <div className="queue-list">
                    {fields.items.map((item) => {
                      const target = fieldTarget(item);
                      return item.verification ? (
                        <DiffCard
                          key={target.key}
                          item={item}
                          selected={selected?.key === target.key}
                          onSelect={() => setSelectedKey(target.key)}
                          onDone={load}
                        />
                      ) : (
                        <FieldReviewCard
                          key={target.key}
                          item={item}
                          selected={selected?.key === target.key}
                          onSelect={() => setSelectedKey(target.key)}
                          onDone={load}
                        />
                      );
                    })}
                  </div>
                  <Pager page={fields.page} pageCount={fields.pageCount} onChange={setFieldPage} label="Fields pages" />
                </>
              )}
            </section>
          )}

          {showApprovals && (
            <section className="review-section" id="approvals">
              <div className="review-section-head">
                <h2 className="section-heading">Fee corrections to approve ({approvals?.length ?? '…'})</h2>
                <p className="review-hint">
                  Proposed when billing reconciliation finds a gap between the contract and what's billed. Approving
                  posts exactly the entries shown.
                </p>
              </div>
              {approvals === null ? (
                <div className="card card-body">
                  <p className="review-queue-empty">Loading…</p>
                </div>
              ) : approvals.length === 0 ? (
                <div className="card card-body">
                  <p className="review-queue-empty">
                    No corrections are waiting. Ask the assistant to reconcile a contract with billing.
                  </p>
                </div>
              ) : (
                <>
                  <div className="queue-list">
                    {corrections.items.map((invocation) => {
                      const target = approvalTarget(invocation, documents);
                      const isSelected = Boolean(target && selected?.key === target.key);
                      return (
                        <div
                          key={invocation.id}
                          className={`review-approval${isSelected ? ' review-approval--selected' : ''}`}
                        >
                          {target && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm review-approval-show"
                              aria-pressed={isSelected}
                              onClick={() => setSelectedKey(target.key)}
                            >
                              {isSelected ? 'Showing contract' : 'Show contract'}
                            </button>
                          )}
                          <ApprovalCard invocation={invocation} />
                        </div>
                      );
                    })}
                  </div>
                  <Pager
                    page={corrections.page}
                    pageCount={corrections.pageCount}
                    onChange={setApprovalPage}
                    label="Corrections pages"
                  />
                </>
              )}
            </section>
          )}
        </div>

        <aside className="review-viewer-pane card card--elevated" aria-label="Document viewer">
          {selected ? (
            <Suspense fallback={<div className="card-body"><p className="review-queue-empty">Loading viewer…</p></div>}>
              <DocumentViewer
                documentId={selected.documentId}
                version={selected.version}
                page={selected.page}
                title={selected.title}
              />
            </Suspense>
          ) : (
            <div className="card-body">
              <p className="review-queue-empty">Nothing to show - the review queue is empty.</p>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
