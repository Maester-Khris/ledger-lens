import { useState } from 'react';
import { Link } from 'react-router';
import { type ToolDecisionDto, type ToolInvocationDto, decideToolInvocation, documentPageUrl } from '../api';
import { toolLabel } from '../lib/toolLabels';
import { formatMinor } from '../lib/money';
import { formatUtc } from '../lib/time';
import { useDemoMode } from '../lib/useDemoMode';
import { StatusPill } from './StatusPill';
import { openDocumentFile } from '../lib/documentFile';
import './ApprovalCard.css';

interface ApprovalCardProps {
  invocation: ToolInvocationDto;
  onDecided?: (decision: ToolDecisionDto) => void;
}

export function ApprovalCard({ invocation, onDecided }: ApprovalCardProps) {
  const demoMode = useDemoMode();
  const [decision, setDecision] = useState<ToolDecisionDto | null>(invocation.decision);
  const [firstApprovedBy, setFirstApprovedBy] = useState<string | null>(invocation.first_approved_by ?? null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const entries = invocation.proposed_entries ?? [];
  const result =
    invocation.result_amount_minor !== null && invocation.result_currency
      ? formatMinor(invocation.result_amount_minor, invocation.result_currency)
      : '-';

  const documentId = typeof invocation.input.document_id === 'string' ? invocation.input.document_id : null;
  const asOf = typeof invocation.input.as_of === 'string' ? invocation.input.as_of : 'latest billing';

  const decide = async (choice: 'approved' | 'rejected') => {
    setSubmitting(true);
    setError(null);
    try {
      const recorded = await decideToolInvocation(invocation.id, choice);
      if ('awaiting_second_approval' in recorded) {
        setFirstApprovedBy(recorded.first_approved_by);
        return;
      }
      setDecision(recorded);
      onDecided?.(recorded);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The decision was not recorded');
    } finally {
      setSubmitting(false);
    }
  };

  const stateModifier =
    decision === null
      ? ''
      : decision.decision === 'approved'
        ? ' chat-proposal-card--approved'
        : ' chat-proposal-card--rejected';

  return (
    <article className={`chat-proposal-card${stateModifier}`}>
      <div className="chat-proposal-head">
        <div className="chat-proposal-title-group">
          <h3 className="chat-proposal-title">{toolLabel(invocation.tool_name)}</h3>
          <span className="badge badge--neutral approval-tool-badge">Governed · {invocation.tool_name}</span>
        </div>
        {decision === null ? (
          <StatusPill variant="warning" dot>{firstApprovedBy ? 'Awaiting second approver' : 'Awaiting sign-off'}</StatusPill>
        ) : (
          <StatusPill variant={decision.decision === 'approved' ? 'success' : 'neutral'} dot>
            {decision.decision === 'approved' ? 'Approved' : 'Rejected'}
          </StatusPill>
        )}
      </div>

      <div className="chat-meta-strip">
        <div className="chat-meta-cell">
          <span className="chat-meta-key">Proposed amount</span>
          <span className="chat-meta-val chat-meta-val--amount">{result}</span>
        </div>
        <div className="chat-meta-cell">
          <span className="chat-meta-key">Model</span>
          <span className="chat-meta-val">{invocation.model_id}</span>
        </div>
        <div className="chat-meta-cell">
          <span className="chat-meta-key">Session</span>
          <span className="chat-meta-val">{invocation.session_id}</span>
        </div>
        <div className="chat-meta-cell">
          <span className="chat-meta-key">Proposed</span>
          <span className="chat-meta-val">{formatUtc(invocation.created_at)}</span>
        </div>
      </div>

      <div className="chat-proposal-body">
        {invocation.sources.length > 0 && (
          <div className="chat-why-block">
            <span className="mono-label">Cited evidence</span>
            <div className="chat-why-doc">
              {invocation.document_title} · as of <span className="mono">{asOf}</span>
            </div>
            {invocation.sources.map((source) => (
              <div key={source.element_id} className="approval-source-item">
                <blockquote className="clause-box">{source.quote}</blockquote>
                {documentId !== null && invocation.document_version !== null ? (
                  <a
                    className="chat-citation-link"
                    target="_blank"
                    rel="noreferrer"
                    href={documentPageUrl(documentId, invocation.document_version, source.page)}
                    onClick={(e) => void openDocumentFile(e.currentTarget.href, e)}
                  >
                    p. {source.page}{source.section && ` · ${source.section}`}
                  </a>
                ) : (
                  <span className="chat-citation-link">p. {source.page}</span>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="chat-journal-block">
          <span className="mono-label">Proposed ledger entry</span>
          <div className="chat-journal-table-wrap">
            <table className="data-table data-table--responsive data-table--labeled">
              <thead>
                <tr>
                  <th>Account</th>
                  <th className="col-num">Debit</th>
                  <th className="col-num">Credit</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry, index) => (
                  <tr key={index}>
                    <td data-label="ACCOUNT" className="ledger-acct-name">{entry.account_name}</td>
                    <td data-label="DEBIT" className="num col-num">
                      {entry.direction === 'debit' ? formatMinor(entry.amount, entry.currency) : '-'}
                    </td>
                    <td data-label="CREDIT" className="num col-num">
                      {entry.direction === 'credit' ? formatMinor(entry.amount, entry.currency) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="chat-proposal-footer">
        {decision === null ? (
          <>
            <div className="chat-proposal-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={submitting}
                onClick={() => void decide('approved')}
              >
                {demoMode ? 'Approve (demo, not recorded)' : 'Approve and post'}
              </button>
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                disabled={submitting}
                onClick={() => void decide('rejected')}
              >
                Reject
              </button>
            </div>
            <span className="chat-proposal-note">
              {firstApprovedBy
                ? `First approval by ${firstApprovedBy}. This amount needs a second, different approver before it posts.`
                : demoMode
                  ? 'The ledger checks these entries; in this seeded demo nothing is written live.'
                  : 'The assistant only proposes. Signing off posts exactly these entries to the ledger once.'}
            </span>
          </>
        ) : decision.posting_id ? (
          <span className="approval-posted">
            Posted · <Link to={`/ledger?posting=${decision.posting_id}`} className="action-link">View in ledger →</Link>
          </span>
        ) : decision.decision === 'approved' && !decision.recorded ? (
          <span className="chat-proposal-note">Demo posting, not recorded. The ledger checked these entries; nothing was written.</span>
        ) : (
          <span className="chat-proposal-note">Rejected by {decision.decided_by}. Nothing was posted.</span>
        )}
        {error && (
          <span className="approval-error" role="alert">
            {error}
          </span>
        )}
      </div>
    </article>
  );
}
