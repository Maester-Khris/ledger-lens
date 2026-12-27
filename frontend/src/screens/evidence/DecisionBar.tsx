import { useState } from 'react';
import { Link } from 'react-router';
import { StatusPill, type StatusVariant } from '../../components/StatusPill';
import { actions } from '../../data/store';
import type { Proposal, ProposalStatus, Workflow } from '../../data/types';

function proposalStatusVariant(status: ProposalStatus): StatusVariant {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'escalated':
      return 'accent';
    case 'posted':
      return 'success';
    case 'rejected':
      return 'error';
  }
}

function formatTimestamp(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

interface DecisionBarProps {
  proposal: Proposal;
  workflow?: Workflow;
  deciderName?: string;
}

export function DecisionBar({ proposal, workflow, deciderName }: DecisionBarProps) {
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isOpen = proposal.status === 'pending' || proposal.status === 'escalated';
  const canEscalate = proposal.status === 'pending';
  const killSwitchOn = workflow?.killSwitch ?? false;

  async function handleApprove() {
    if (!isOpen || busy || killSwitchOn) return;
    setBusy(true);
    setActionError(null);
    setRejectOpen(false);
    try {
      await actions.approveProposal(proposal.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Sign-off could not be recorded.');
    } finally {
      setBusy(false);
    }
  }

  function handleOpenReject() {
    if (!isOpen || busy) return;
    setActionError(null);
    setRejectError(null);
    setRejectOpen(true);
  }

  function handleCancelReject() {
    setRejectOpen(false);
    setRejectReason('');
    setRejectError(null);
  }

  async function handleConfirmReject() {
    if (!isOpen || busy) return;
    if (!rejectReason.trim()) {
      setRejectError('A reason is required to reject.');
      return;
    }
    setBusy(true);
    setRejectError(null);
    setActionError(null);
    try {
      await actions.rejectProposal(proposal.id, rejectReason.trim());
      setRejectOpen(false);
      setRejectReason('');
    } catch (err) {
      setRejectError(err instanceof Error ? err.message : 'Rejection could not be recorded.');
    } finally {
      setBusy(false);
    }
  }

  async function handleEscalate() {
    if (!canEscalate || busy) return;
    setBusy(true);
    setActionError(null);
    setRejectOpen(false);
    try {
      await actions.escalateProposal(proposal.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Escalation could not be recorded.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="decision-bar" aria-label="Proposal sign-off">
      <div className="decision-status">
        <span className="mono-label">
          {isOpen ? `Sign-off · writes ${proposal.workflowId.toUpperCase()} receipt` : 'Sign-off status'}
        </span>
        <span data-testid="decision-status">
          <StatusPill variant={proposalStatusVariant(proposal.status)} dot>
            {proposal.status}
          </StatusPill>
        </span>
      </div>

      <div className="decision-actions">
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={handleApprove}
          disabled={!isOpen || busy || killSwitchOn}
        >
          Approve
        </button>
        <button
          type="button"
          className="btn btn-danger-outline btn-sm"
          onClick={handleOpenReject}
          disabled={!isOpen || busy}
        >
          Reject
        </button>
        <button
          type="button"
          className="btn btn-info-outline btn-sm"
          onClick={handleEscalate}
          disabled={!canEscalate || busy}
        >
          Escalate
        </button>
      </div>

      {killSwitchOn && isOpen && (
        <p className="evidence-alert evidence-alert--warning decision-bar-extra" role="alert">
          Workflow is paused by its kill switch. Sign-off is disabled until resumed.
        </p>
      )}

      {actionError && (
        <p className="evidence-alert evidence-alert--error decision-bar-extra" role="alert">
          {actionError}
        </p>
      )}

      {rejectOpen && isOpen && (
        <div className="evidence-reject decision-bar-extra">
          <label htmlFor="evidence-reject-reason" className="form-label">
            Reason for rejection
          </label>
          <textarea
            id="evidence-reject-reason"
            data-testid="reject-reason"
            className="form-input evidence-reject__input"
            rows={2}
            value={rejectReason}
            onChange={(e) => {
              setRejectReason(e.target.value);
              if (rejectError) setRejectError(null);
            }}
            placeholder="Record why this proposal should not post..."
            disabled={busy}
          />
          {rejectError && (
            <p data-testid="reject-error" className="evidence-alert evidence-alert--error" role="alert">
              {rejectError}
            </p>
          )}
          <div className="evidence-reject__actions">
            <button
              type="button"
              data-testid="reject-confirm"
              className="btn btn-sm evidence-btn-danger-solid"
              onClick={handleConfirmReject}
              disabled={busy}
            >
              Confirm reject
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleCancelReject}
              disabled={busy}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {!isOpen && (
        <div className="evidence-decision-meta decision-bar-extra">
          <div>
            {proposal.status === 'posted' ? 'Signed off by ' : 'Decision recorded by '}
            <strong>{deciderName ?? proposal.decidedBy ?? 'Reviewer'}</strong>
            {proposal.decidedAt ? ` on ${formatTimestamp(proposal.decidedAt)}` : ''}
          </div>
          {proposal.reason && (
            <div className={proposal.status === 'rejected' ? 'rejection-reason' : 'evidence-decision-reason'}>
              Reason: {proposal.reason}
            </div>
          )}
          <div className="evidence-decision-links">
            {proposal.status === 'posted' && proposal.receiptId && (
              <Link
                to={`/receipts/${proposal.receiptId}`}
                data-testid="receipt-link"
                className="btn btn-secondary btn-sm"
              >
                View receipt ({proposal.receiptId})
              </Link>
            )}
            {proposal.status === 'posted' && proposal.postingId && (
              <Link to="/ledger" className="btn btn-secondary btn-sm">
                View in ledger
              </Link>
            )}
            {proposal.status === 'rejected' && proposal.receiptId && (
              <Link to={`/receipts/${proposal.receiptId}`} className="btn btn-secondary btn-sm">
                View receipt ({proposal.receiptId})
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
