import { type ReactNode, useEffect, useState } from 'react';
import { type TermFieldDto, type TermsDto, documentPageUrl, getTerms } from '../../api';
import { LockIcon } from '../Icons';
import { openDocumentFile } from '../../lib/documentFile';

const GROUPS: { id: string; label: string }[] = [
  { id: 'parties', label: 'Parties' },
  { id: 'fee_schedule', label: 'Fee schedule' },
  { id: 'billing_terms', label: 'Billing terms' },
  { id: 'term_and_law', label: 'Term and governing law' },
  { id: 'other', label: 'Other' },
];
const STATUS_LABEL: Record<TermFieldDto['status'], string> = {
  accepted: 'Accepted', confirmed: 'Confirmed', corrected: 'Corrected', rejected: 'Rejected', needs_review: 'Awaiting review',
};
const STATUS_BADGE: Record<TermFieldDto['status'], string> = {
  accepted: 'badge--ok',
  confirmed: 'badge--ok',
  corrected: 'badge--warn',
  needs_review: 'badge--warn',
  rejected: 'badge--danger',
};
const COMING_SOON_LABEL: Record<string, string> = {
  fee_schedule_history: 'Fee schedule version history', client_type: 'Client type', exceptions: 'Exceptions',
  referral_arrangements: 'Referral arrangements', expense_allocation: 'Expense allocation',
};

interface ContractProfileProps {
  documentId: string;
  onOpenPage?: (documentId: string, version: number, page: number) => void;
}

function display(value: unknown): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'object') {
    const band = value as { band_text?: string; rate_text?: string };
    if (band.band_text || band.rate_text) return [band.band_text, band.rate_text].filter(Boolean).join(' · ');
    return JSON.stringify(value);
  }
  return String(value);
}

// Presidio tokens (<PERSON_ab12…>) read as identifiers, so they are set in the mono code style.
function withTokens(text: string): ReactNode {
  return text.split(/(<[A-Z_]+_[0-9a-f]+>)/).map((part, i) => (
    i % 2 ? <span key={i} className="inline-code">{part}</span> : part
  ));
}

export function ContractProfile({ documentId, onOpenPage }: ContractProfileProps) {
  const [terms, setTerms] = useState<TermsDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTerms(null);
    setError(null);
    getTerms(documentId)
      .then(setTerms)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the terms'));
  }, [documentId]);

  if (error) return <p className="ws-error" role="alert">{error}</p>;
  if (!terms) return <p className="ws-empty">Loading the contract profile…</p>;
  if (!terms.extraction) return <p className="ws-empty">Not extracted yet.</p>;
  const fields = terms.extraction.fields;
  return (
    <div className="ws-profile">
      <div className="audit-rail-intro">
        <p className="inspector-muted-note">Every field traces to a page in the source agreement so proposals can be checked against the clause.</p>
      </div>
      {GROUPS.map((group) => {
        const rows = fields.filter((f) => f.group === group.id);
        if (rows.length === 0) return null;
        return (
          <section key={group.id} className="inspector-section">
            <h3 className="mono-label">{group.label}</h3>
            <dl className="ws-field-list">
              {rows.map((f) => (
                <div key={f.path} className="ws-field">
                  <dt className="ws-field__label">
                    <span>{f.label}</span>
                    <span className={`badge ${STATUS_BADGE[f.status]} badge--pill`}>
                      <span className="badge-dot" aria-hidden="true" />
                      <span>{STATUS_LABEL[f.status]}</span>
                    </span>
                  </dt>
                  <dd className="ws-field__value">
                    <span className="ws-field__value-text">{withTokens(display(f.value))}</span>
                    {f.reason && <p className="ws-field__reason">{f.reason}</p>}
                    {f.page !== null && (
                      onOpenPage ? (
                        <button
                          type="button"
                          className="clause-anchor-btn ws-field__page-btn"
                          onClick={() => onOpenPage(terms.document_id, terms.version, f.page as number)}
                        >
                          Page {f.page} →
                        </button>
                      ) : (
                        <a
                          className="clause-anchor-btn ws-field__page-btn"
                          href={documentPageUrl(terms.document_id, terms.version, f.page)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => void openDocumentFile(e.currentTarget.href, e)}
                        >
                          Page {f.page} →
                        </a>
                      )
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}

      <section className="inspector-section ws-muted" aria-disabled="true">
        <h3 className="mono-label">Next</h3>
        <ul>
          {terms.coming_soon.map((id) => (
            <li key={id}><LockIcon size={12} /> {COMING_SOON_LABEL[id] ?? id}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
