import { useState } from 'react';
import {
  type ReviewDecision,
  type ReviewItemDto,
  cropUrl,
  submitReview,
} from '../api';
import { StatusPill } from '../components/StatusPill';
import {
  bandRows,
  canTakeVerifier,
  diffParts,
  flagReason,
  formatValue,
  parseCorrection,
  reviewReasons,
  takeBlockedReason,
  verifierCorrection,
} from '../lib/review';

export interface FieldReviewCardProps {
  item: ReviewItemDto;
  selected: boolean;
  onSelect: () => void;
  onDone: () => void;
}

function verifierColumnLabel(item: ReviewItemDto): string {
  const v = item.verification;
  if (!v) return 'Verifier';
  if (v.layer === 'vision') {
    return v.verifier ? `Vision check (${v.verifier})` : 'Vision check';
  }
  if (v.layer === 'ocr_local') {
    return 'Local OCR check';
  }
  return v.verifier ? `${v.layer} (${v.verifier})` : v.layer;
}

export function DiffCard({ item, selected, onSelect, onDone }: FieldReviewCardProps) {
  const [correcting, setCorrecting] = useState(false);
  const [draft, setDraft] = useState(formatValue(item.value));
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canTake = canTakeVerifier(item);
  const reasonText = flagReason(item);

  const send = async (decision: ReviewDecision, correctedOverride?: unknown) => {
    const corrected = decision === 'corrected'
      ? (correctedOverride !== undefined ? correctedOverride : parseCorrection(draft))
      : null;
    if (decision === 'corrected' && corrected === undefined) {
      setError('Enter the corrected value.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await submitReview({
        run_id: item.run_id,
        field_path: item.field_path,
        decision,
        corrected_value: corrected ?? null,
        reason: reason.trim() || null,
      });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The decision was not recorded');
      setSubmitting(false);
    }
  };

  const isFeeTable = item.field_path === 'fee_tiers';
  const rows = isFeeTable ? bandRows(item) : [];
  const verifierLabel = verifierColumnLabel(item);

  const extractedStr = formatValue(item.value);
  const readVal = item.verification?.read_value;
  const readStr = readVal !== null && readVal !== undefined ? formatValue(readVal) : null;
  const blockedReason = takeBlockedReason(item);

  return (
    <article className={`proposal-card review-field-card${selected ? ' review-field-card--selected' : ''}`}>
      <div className="proposal-top">
        <div className="proposal-id-group">
          <span className="badge badge--neutral">{item.field_path}</span>
          {item.field_class && <span className="badge badge--info">Class {item.field_class}</span>}
          <span className="review-field-doc">
            {item.document_title} · v{item.version}
            {item.page !== null && ` · p.${item.page}`}
          </span>
        </div>
        <div className="proposal-meta-group">
          <StatusPill variant="warning" dot>Needs review</StatusPill>
          <button type="button" className="btn btn-secondary btn-sm" aria-pressed={selected} onClick={onSelect}>
            {selected ? 'Showing' : `Show ${item.page !== null ? `page ${item.page}` : 'document'}`}
          </button>
        </div>
      </div>

      <div className="review-field-body">
        {reasonText && <p className="review-diff-reason">{reasonText}</p>}

        <div className="diff-card__comparison">
          <div className="diff-card__column">
            <span className="mono-label">Extracted</span>
            <div className="diff-card__value mono">
              {isFeeTable ? (
                <table className="diff-card__table">
                  <thead>
                    <tr>
                      <th>Band</th>
                      <th>Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.index} className={row.changed ? 'diff-card__row--changed' : undefined}>
                        <td>{row.extracted ? row.extracted.band_text : '—'}</td>
                        <td>{row.extracted ? row.extracted.rate_text : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : readStr !== null ? (
                <div className="diff-card__text">
                  {diffParts(extractedStr, readStr).map((part, idx) =>
                    part.changed ? <mark key={idx}>{part.text}</mark> : <span key={idx}>{part.text}</span>
                  )}
                </div>
              ) : (
                <div className="diff-card__text">{extractedStr}</div>
              )}
            </div>
          </div>

          <div className="diff-card__column">
            <span className="mono-label">{verifierLabel}</span>
            <div className="diff-card__value mono">
              {isFeeTable ? (
                <table className="diff-card__table">
                  <thead>
                    <tr>
                      <th>Band</th>
                      <th>Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.index} className={row.changed ? 'diff-card__row--changed' : undefined}>
                        <td>{row.read ? row.read.band_text : '—'}</td>
                        <td>{row.read ? row.read.rate_text : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : readStr !== null ? (
                <div className="diff-card__text">
                  {diffParts(readStr, extractedStr).map((part, idx) =>
                    part.changed ? <mark key={idx}>{part.text}</mark> : <span key={idx}>{part.text}</span>
                  )}
                </div>
              ) : (
                <div className="diff-card__text diff-card__text--empty">
                  {item.verification?.outcome === 'unreadable'
                    ? 'Could not read'
                    : item.verification?.outcome === 'error'
                      ? 'Verification error'
                      : '—'}
                </div>
              )}
            </div>
          </div>
        </div>

        {item.verification && (
          <div className="diff-card__evidence">
            <div className="diff-card__evidence-head">
              <span className="mono-label">Cited evidence</span>
              <button type="button" className="action-link review-open-link" onClick={onSelect}>
                Open contract
              </button>
            </div>
            <img
              src={cropUrl(item.verification.crop_url)}
              alt={`Cited evidence for ${item.field_path}`}
              loading="lazy"
              className="diff-card__crop"
            />
          </div>
        )}
      </div>

      <div className="proposal-footer">
        {correcting && (
          <div className="review-correct-form">
            <label className="form-field">
              <span className="form-label">Corrected value</span>
              <input className="form-input" value={draft} onChange={(event) => setDraft(event.target.value)} />
            </label>
            <label className="form-field">
              <span className="form-label">Reason (optional)</span>
              <input className="form-input review-reason-input" value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
          </div>
        )}

        <div className="proposal-actions">
          {correcting ? (
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={submitting}
                onClick={() => void send('corrected')}
              >
                Save correction
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={submitting}
                onClick={() => setCorrecting(false)}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={submitting}
                onClick={() => void send('confirmed')}
              >
                Keep extracted
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={submitting || !canTake}
                onClick={() => void send('corrected', verifierCorrection(item))}
              >
                Take verifier's
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={submitting}
                onClick={() => setCorrecting(true)}
              >
                Type the value
              </button>
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                disabled={submitting}
                onClick={() => void send('rejected')}
              >
                Reject
              </button>
            </>
          )}
        </div>

        {!correcting && blockedReason && <span className="review-diff-note">{blockedReason}</span>}
        {error && (
          <span className="review-card-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </article>
  );
}

export function FieldReviewCard({ item, selected, onSelect, onDone }: FieldReviewCardProps) {
  const [correcting, setCorrecting] = useState(false);
  const [draft, setDraft] = useState(formatValue(item.value));
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (decision: ReviewDecision) => {
    const corrected = decision === 'corrected' ? parseCorrection(draft) : null;
    if (decision === 'corrected' && corrected === undefined) {
      setError('Enter the corrected value.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await submitReview({
        run_id: item.run_id,
        field_path: item.field_path,
        decision,
        corrected_value: corrected ?? null,
        reason: reason.trim() || null,
      });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The decision was not recorded');
      setSubmitting(false);
    }
  };

  return (
    <article className={`proposal-card review-field-card${selected ? ' review-field-card--selected' : ''}`}>
      <div className="proposal-top">
        <div className="proposal-id-group">
          <span className="badge badge--neutral">{item.field_path}</span>
          <span className="review-field-doc">
            {item.document_title} · v{item.version}
            {item.page !== null && ` · p.${item.page}`}
          </span>
        </div>
        <div className="proposal-meta-group">
          <StatusPill variant="warning" dot>Needs review</StatusPill>
          <button type="button" className="btn btn-secondary btn-sm" aria-pressed={selected} onClick={onSelect}>
            {selected ? 'Showing' : `Show ${item.page !== null ? `page ${item.page}` : 'document'}`}
          </button>
        </div>
      </div>

      <div className="review-field-body">
        <dl className="review-field-facts">
          <dt className="mono-label">Extracted value</dt>
          <dd className="mono">{formatValue(item.value)}</dd>
          <dt className="mono-label">Quote</dt>
          <dd className="clause-box">“{item.quote}”</dd>
        </dl>

        <ul className="review-field-reasons">
          {reviewReasons(item).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>

      <div className="proposal-footer">
        {correcting && (
          <div className="review-correct-form">
            <label className="form-field">
              <span className="form-label">Corrected value</span>
              <input className="form-input" value={draft} onChange={(event) => setDraft(event.target.value)} />
            </label>
            <label className="form-field">
              <span className="form-label">Reason (optional)</span>
              <input className="form-input review-reason-input" value={reason} onChange={(event) => setReason(event.target.value)} />
            </label>
          </div>
        )}

        <div className="proposal-actions">
          {correcting ? (
            <>
              <button type="button" className="btn btn-primary btn-sm" disabled={submitting} onClick={() => void send('corrected')}>
                Save correction
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={submitting} onClick={() => setCorrecting(false)}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-primary btn-sm" disabled={submitting} onClick={() => void send('confirmed')}>
                Confirm value
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={submitting} onClick={() => setCorrecting(true)}>
                Correct
              </button>
              <button type="button" className="btn btn-danger-outline btn-sm" disabled={submitting} onClick={() => void send('rejected')}>
                Reject
              </button>
            </>
          )}
        </div>

        {error && (
          <span className="review-card-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </article>
  );
}
