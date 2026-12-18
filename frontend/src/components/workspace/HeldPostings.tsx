import { useEffect, useState } from 'react';
import { listPostingProposals, decidePostingProposal } from '../../api';

interface HeldPostingsProps {
  refreshKey: number;
  onDecided: (approved: boolean) => void;
}

export function HeldPostings({ refreshKey, onDecided }: HeldPostingsProps) {
  const [proposals, setProposals] = useState<readonly import('../../api').PostingProposalDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingDecisions, setPendingDecisions] = useState<Set<string>>(new Set());

  useEffect(() => {
    setLoading(true);
    setError(null);
    listPostingProposals()
      .then((data) => {
        const pending = data.filter((p) => p.status === 'pending');
        setProposals(pending);
        setLoading(false);
      })
      .catch((e) => {
        setError(e.message);
        setLoading(false);
      });
  }, [refreshKey]);

  if (loading || error || proposals.length === 0) {
    return null;
  }

  const handleApprove = async (id: string) => {
    setPendingDecisions((prev) => new Set(prev).add(id));
    try {
      await decidePostingProposal(id, 'approved');
      onDecided(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPendingDecisions((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleReject = async (id: string) => {
    setPendingDecisions((prev) => new Set(prev).add(id));
    try {
      await decidePostingProposal(id, 'rejected');
      onDecided(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPendingDecisions((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const formatAmount = (amountMinor: number) => {
    return (amountMinor / 100).toLocaleString(undefined, { minimumFractionDigits: 2 });
  };

  return (
    <section className="card card--elevated" aria-label="Held for approval">
      <h2 className="card__heading">Held for a second approver</h2>
      <div className="data-table__wrapper">
        <table className="data-table">
          <thead>
            <tr>
              <th>KIND</th>
              <th>AMOUNT</th>
              <th>PROPOSED BY</th>
              <th>ACTION</th>
            </tr>
          </thead>
          <tbody>
            {proposals.map((proposal) => {
              const isPending = pendingDecisions.has(proposal.id);
              const showError = error !== null;
              return (
                <tr key={proposal.id}>
                  <td>{proposal.kind === 'posting' ? 'Posting' : 'Reversal'}</td>
                  <td>{formatAmount(proposal.amount_minor)}</td>
                  <td>{proposal.proposed_by}</td>
                  <td>
                    <div className="btn-group">
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={isPending}
                        onClick={() => handleApprove(proposal.id)}
                      >
                        Approve
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        disabled={isPending}
                        onClick={() => handleReject(proposal.id)}
                      >
                        Reject
                      </button>
                    </div>
                    {showError && (
                      <p className="ledger-error" role="alert">
                        {error}
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
