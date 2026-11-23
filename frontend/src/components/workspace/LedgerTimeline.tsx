import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { type TimelineItemDto, getTimeline } from '../../api';
import { RefreshButton } from './RefreshButton';

const KIND_LABEL: Record<TimelineItemDto['kind'], string> = {
  ingested: 'Ingested', extracted: 'Extracted', reviewed: 'Reviewed',
  ai_proposed: 'AI proposed', decided: 'Decided', posted: 'Posted',
};

const KIND_BADGE: Record<TimelineItemDto['kind'], string> = {
  ingested: 'badge--neutral',
  extracted: 'badge--info',
  reviewed: 'badge--info',
  decided: 'badge--info',
  ai_proposed: 'badge--warn',
  posted: 'badge--ok',
};

interface LedgerTimelineProps {
  documentId: string;
  refreshKey: number;
}

function money(minor: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 100);
}

export function LedgerTimeline({ documentId, refreshKey }: LedgerTimelineProps) {
  const [items, setItems] = useState<TimelineItemDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setBusy(true);
    getTimeline(documentId)
      .then((r) => { setItems(r); setError(null); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the timeline'))
      .finally(() => setBusy(false));
  }, [documentId]);

  useEffect(load, [load, refreshKey]);

  return (
    <div>
      <div className="audit-rail-intro">
        <h2 className="section-heading">From contract to ledger</h2>
      </div>
      <RefreshButton onClick={load} busy={busy} />
      {error && <p className="ws-error" role="alert">{error}</p>}
      {!error && items === null && <p className="ws-empty">Loading…</p>}
      {items?.length === 0 && (
        <div className="audit-rail-empty">
          <p className="audit-rail-empty-text">Nothing has happened to this document yet.</p>
        </div>
      )}
      {items && items.length > 0 && (
        <ol className="timeline ws-timeline">
          {items.map((item, index) => (
            <li key={`${item.at}-${index}`} className={`timeline-item ws-timeline-item ws-timeline-item--${item.kind}`}>
              <div className="ws-event">
                <div className="ws-event__top">
                  <span className={`badge ${KIND_BADGE[item.kind]}`}>{KIND_LABEL[item.kind]}</span>
                  <time className="ws-event__time" dateTime={item.at}>{new Date(item.at).toLocaleString()}</time>
                </div>
                <div className="ws-event__title">{item.title}</div>
                {item.kind === 'decided' && item.detail.recorded === false && (
                  <div className="ws-reason">Demo decision, not recorded</div>
                )}
                {item.detail.entries && (
                  <details className="ws-entries">
                    <summary>Entries</summary>
                    <ul>
                      {item.detail.entries.map((e, i) => (
                        <li key={i} className="mono">
                          {e.direction === 'debit' ? 'Dr' : 'Cr'} {e.account} {money(e.amount_minor, e.currency)}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {item.links.ledger && (
                  <Link className="action-link" to={item.links.ledger}>
                    View in ledger →
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
