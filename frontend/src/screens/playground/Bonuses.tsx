import { useState } from 'react';
import { usd } from '../../data/recompute';
import { recordCanaryOutcome } from '../../lib/playgroundSession';
import type { Amendment, CanaryVariant, Scenario } from './types';

/** Bonus 2, "Were you watching?": the visitor decides; one scenario per session was a canary with a wrong recompute. */
export function CanaryDecision({ scenario, canary, decision, onDecide }: {
  scenario: Scenario; canary?: CanaryVariant; decision?: 'approved' | 'rejected'; onDecide: (d: 'approved' | 'rejected') => void;
}) {
  function pick(d: 'approved' | 'rejected') {
    if (canary) recordCanaryOutcome({ scenarioId: scenario.id, decision: d, caught: d === 'rejected' });
    onDecide(d);
  }
  return (
    <div className="pg-decide">
      <span className="eyebrow">Your decision</span>
      <p>You are the approver. Read the recompute you just saw, then decide.</p>
      <div className="pg-actions">
        <button type="button" className="btn btn-primary" onClick={() => pick('approved')} disabled={!!decision}>Approve</button>
        <button type="button" className="btn btn-danger-outline" onClick={() => pick('rejected')} disabled={!!decision}>Reject</button>
      </div>
      {decision ? (
        <div className={`pg-reveal ${canary ? (decision === 'rejected' ? 'pg-reveal--caught' : 'pg-reveal--missed') : ''}`} role="status">
          {canary ? (
            <>
              <strong>{decision === 'rejected' ? 'You caught it.' : 'This one was wrong, and it was approved.'}</strong>{' '}
              This proposal was a planted canary. {canary.flaw} {canary.reveal} Outcome recorded for this session.
            </>
          ) : (
            <>This proposal was correct{decision === 'rejected' ? ', so rejecting it sends it back for another look' : ''}. In every session, one of the scenarios is quietly served with a wrong recompute to test whether the person signing is really reading. Try the others.</>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Bonus 3, "The contract changed": the addendum replays past periods and proposes a retroactive amount. */
export function AmendmentPanel({ a }: { a: Amendment }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card pg-card" aria-label="The contract changed">
      <div className="card-body">
        <span className="eyebrow">The contract changed</span>
        <p>{a.description}</p>
        <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide the replay' : 'Replay past periods'}
        </button>
        {open ? (
          <div className="pg-amend">
            <div className="pg-cols">
              <blockquote className="pg-cite pg-cite--before"><span className="eyebrow eyebrow--muted">Before</span>{a.clauseChange.before}</blockquote>
              <blockquote className="pg-cite pg-cite--after"><span className="eyebrow eyebrow--muted">After</span>{a.clauseChange.after}</blockquote>
            </div>
            <div className="pg-table-wrap">
              <table className="data-table">
                <thead><tr><th>Period</th><th className="pg-num">Old fee</th><th className="pg-num">New fee</th><th className="pg-num">Difference</th></tr></thead>
                <tbody>
                  {a.periods.map((p) => (
                    <tr key={p.period}><td>{p.period}</td><td className="pg-num">{usd(p.oldFeeCents)}</td><td className="pg-num">{usd(p.newFeeCents)}</td><td className="pg-num">{usd(p.deltaCents)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="pg-proposed">Proposed retroactive amount: <strong>{usd(a.proposedCents)}</strong> <span className="pg-muted">({a.proposedCents} cents)</span></p>
            <ol className="pg-trace">
              {a.working.map((w, i) => <li key={`${i}-${w}`}><code>{w}</code></li>)}
            </ol>
            <p className="pg-muted pg-note">It goes through the same gate, sign-off and receipt as every other proposal.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** What is measured and what is simulated. */
export function SeededPanel() {
  return (
    <section className="card pg-card" data-testid="seeded-panel" aria-label="What is seeded and what is measured">
      <div className="card-body">
        <span className="eyebrow">What is seeded, what is measured</span>
        <div className="pg-cols">
          <div>
            <h4 className="pg-block__h"><span className="badge badge--ok">Measured</span></h4>
            <ul className="pg-list">
              <li>79.4% of answers correct across the full corpus (102 contracts, 277 cases).</li>
              <li>55.0% of false-premise questions refused, on the same corpus. This is the weak number, published as it is.</li>
              <li>0 of 500 duplicate postings in the concurrent load test.</li>
            </ul>
          </div>
          <div>
            <h4 className="pg-block__h"><span className="badge badge--warn">Seeded</span></h4>
            <ul className="pg-list">
              <li>Everything you stepped through here is simulated seeded data: the events, households, people, amounts and receipts. Nothing is processed live.</li>
              <li>HubSpot Sandbox, Plaid Sandbox and QuickBooks Sandbox are named because that is what they are: sandboxes.</li>
              <li>Only the hashes are real. They are computed in your browser as you click.</li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
