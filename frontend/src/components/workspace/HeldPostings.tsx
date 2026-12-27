import { useEffect, useState } from 'react';
import { type PostingProposalDto, decidePostingProposal, listPostingProposals } from '../../api';

interface HeldPostingsProps {
  refreshKey: number;
  onDecided: (approved: boolean) => void;
}

const amount = (minor: number) => (minor / 100).toLocaleString(undefined, { minimumFractionDigits: 2 });

export function HeldPostings({ refreshKey, onDecided }: HeldPostingsProps) {
  const [proposals, setProposals] = useState<PostingProposalDto[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // A failed load (403 for anyone but billing_ops, or any other error) leaves the list empty, so the panel renders nothing.
  useEffect(() => {
    listPostingProposals()
      .then((all) => setProposals(all.filter((p) => p.status === 'pending')))
      .catch(() => setProposals([]));
  }, [refreshKey]);

  const decide = async (id: string, decision: 'approved' | 'rejected') => {
    setBusyId(id);
    setErrors((current) => ({ ...current, [id]: '' }));
    try {
      await decidePostingProposal(id, decision);
      onDecided(decision === 'approved');
    } catch (e) {
      setErrors((current) => ({ ...current, [id]: e instanceof Error ? e.message : 'The decision was not recorded' }));
    } finally {
      setBusyId(null);
    }
  };

  if (proposals.length === 0) return null;
  return (
    <section className="card card--elevated" aria-label="Held for approval">
      <h2>Held for a second approver</h2>
      <table className="data-table">
        <thead>
          <tr><th>KIND</th><th>AMOUNT</th><th>PROPOSED BY</th><th>ACTION</th></tr>
        </thead>
        <tbody>
          {proposals.map((p) => (
            <tr key={p.id}>
              <td>{p.kind === 'posting' ? 'Posting' : 'Reversal'}</td>
              <td>{amount(p.amount_minor)}</td>
              <td>{p.proposed_by}</td>
              <td>
                <button type="button" className="btn btn-primary btn-sm" disabled={busyId === p.id} onClick={() => void decide(p.id, 'approved')}>
                  Approve
                </button>{' '}
                <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === p.id} onClick={() => void decide(p.id, 'rejected')}>
                  Reject
                </button>
                {errors[p.id] && <p className="ledger-error" role="alert">{errors[p.id]}</p>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
