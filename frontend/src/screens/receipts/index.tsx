import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Money } from '../../components/shared/Money';
import { actions, resetState, useStore } from '../../data/store';
import { recompute } from '../../data/recompute';
import { chainAnchors, extraFor } from '../../data/seed/receipts-extra';
import { formatUtcFull } from '../../lib/time';
import { verifyChain, type Receipt } from '../../lib/hash';
import './Receipts.css';

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : null);

export function ReceiptReplay() {
  const { id = '' } = useParams();
  const allReceipts = useStore((s) => s.receipts);
  const proposals = useStore((s) => s.proposals);
  const contracts = useStore((s) => s.contracts);
  const reviewers = useStore((s) => s.reviewers);
  const [verified, setVerified] = useState<{ chain: Receipt[]; ok: boolean; checked: number; brokenAt?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [tampering, setTampering] = useState(false);

  const found = useMemo(() => {
    for (const [name, chain] of Object.entries(allReceipts)) {
      const at = chain.findIndex((r) => r.id === id);
      if (at >= 0) return { name, chain, at, receipt: chain[at] };
    }
    return null;
  }, [allReceipts, id]);

  if (!found) {
    return (
      <>
        <div className="app-page-header">
          <div className="app-page-header-copy">
            <h1 className="page-title">Receipt not found</h1>
            <p className="page-subtitle">No receipt with id {id} exists in this ledger.</p>
          </div>
        </div>
        <div>
          <Link to="/ledger" className="text-link">Back to the ledger</Link>
        </div>
      </>
    );
  }

  const { name, chain, at, receipt } = found;
  const body = receipt.body;
  const proposal = proposals.find((p) => p.id === body.proposalId);
  const replay = proposal ? recompute(proposal.inputs) : null;
  const rows: { label: string; key: 'expectedCents' | 'billedCents' | 'varianceCents' }[] = [
    { label: 'Expected', key: 'expectedCents' },
    { label: 'Billed', key: 'billedCents' },
    { label: 'Owed to client', key: 'varianceCents' },
  ];
  const agreement = contracts.find((c) => c.id === body.contractId);
  const extra = extraFor(receipt, proposal, agreement);
  const approverId = typeof body.approverId === 'string' ? body.approverId : '';
  const approver = reviewers.find((v) => v.id === approverId);
  const disposition = typeof body.disposition === 'string' ? body.disposition : 'approved';
  const anchor = chainAnchors[name];
  const anchored = anchor ? chain.find((r) => r.id === anchor.receiptId) : undefined;
  const anchorOk = !!anchored && anchored.hash === anchor.headHash;
  const inPublishedHead = anchor ? at < anchor.receiptCount : false;
  const qboText = extra.qbo
    ? `QuickBooks Sandbox ${extra.qbo.kind} ${extra.qbo.ids.join(', ')}`
    : disposition === 'rejected'
      ? 'None. This proposal was rejected, so nothing was posted.'
      : 'None. This receipt records a correction to an input; the posting is recorded at sign-off.';
  const binds: { key: string; label: string; value: string; mono?: boolean }[] = [
    { key: 'at', label: 'Signed', value: formatUtcFull(extra.at) },
    { key: 'approver', label: 'Approver', value: approver ? `${approver.name}, ${approver.role}` : approverId || 'Unknown' },
    { key: 'disposition', label: 'Decision', value: disposition },
    { key: 'pdf', label: 'Agreement PDF hash (SHA-256)', value: extra.pdfSha256, mono: true },
    {
      key: 'clause', label: 'Clause span',
      value: extra.clause ? `${extra.clause.heading}, page ${extra.clause.page}, characters ${extra.clause.startChar} to ${extra.clause.endChar}` : 'Not recorded',
    },
    ...(extra.clause ? [{ key: 'clauseHash', label: 'Clause text hash (SHA-256)', value: extra.clause.textSha256, mono: true }] : []),
    { key: 'prompt', label: `Prompt hash (${typeof body.promptVersion === 'string' ? body.promptVersion : 'p-2026-08'})`, value: extra.promptHash, mono: true },
    { key: 'model', label: `Model hash (${typeof body.modelId === 'string' ? body.modelId : 'extractor-sim-1'})`, value: extra.modelHash, mono: true },
    ...(extra.eventPayloadHash ? [{ key: 'event', label: 'Termination event payload hash (HubSpot Sandbox)', value: extra.eventPayloadHash, mono: true }] : []),
    ...(extra.householdGraphHash ? [{ key: 'graph', label: 'Household graph hash (frozen for the period)', value: extra.householdGraphHash, mono: true }] : []),
    { key: 'qbo', label: 'Accounting object', value: qboText },
    { key: 'prev', label: 'Previous receipt hash', value: receipt.prevHash, mono: true },
  ];
  const result = verified && verified.chain === chain ? verified : null;
  const isGenesis = at === 0 || /^0+$/.test(receipt.prevHash);
  const verifyBadgeClass = result
    ? (result.ok ? 'badge badge--ok badge--pill' : 'badge badge--danger badge--pill')
    : 'badge badge--neutral badge--pill';

  async function tamper() {
    setTampering(true);
    try {
      await actions.tamperReceipt(receipt.id);
    } finally {
      setTampering(false);
    }
  }

  async function verify() {
    setBusy(true);
    try {
      const r = await verifyChain(chain);
      setVerified({ chain, ...r });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Receipt {receipt.id}</h1>
          <p className="page-subtitle mono">
            This is the record of one AI decision and the human sign-off behind it. Chain {name}, receipt {at + 1} of {chain.length}. Run Verify to check every hash link, or replay the math below.
          </p>
        </div>
        <div className="receipt-header-actions">
          <Link to="/receipts" className="action-link">All receipts</Link>
          <span
            data-testid="verify-result"
            role="status"
            className={verifyBadgeClass}
          >
            <span className="badge-dot" aria-hidden="true" />
            <span>
              {result ? (result.ok ? `Chain verified: ${result.checked} receipts` : `Broken at ${result.brokenAt}`) : 'Not verified yet'}
            </span>
          </span>
          <button type="button" className="btn btn-primary" onClick={verify} disabled={busy || tampering}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 2l5 2v3.8c0 3-2.1 5.1-5 6.2-2.9-1.1-5-3.2-5-6.2V4l5-2z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M5.6 8.2l1.6 1.6 3.2-3.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Verify</span>
          </button>
        </div>
      </div>

      <div className="receipt-grid">
        <section className="card card--elevated">
          <div className="card-header">
            <h2 className="section-heading">Hash link</h2>
            {(at > 0 || at < chain.length - 1) && (
              <nav className="receipt-nav" aria-label="Neighbouring receipts">
                {at > 0 && (
                  <Link to={`/receipts/${chain[at - 1].id}`} className="action-link">
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M12.5 8h-9M7 4.5L3.5 8 7 11.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>Previous receipt</span>
                  </Link>
                )}
                {at < chain.length - 1 && (
                  <Link to={`/receipts/${chain[at + 1].id}`} className="action-link">
                    <span>Next receipt</span>
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M3.5 8h9M9 4.5L12.5 8 9 11.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </Link>
                )}
              </nav>
            )}
          </div>

          <div className="hash-chain">
            <div className={`hash-node${isGenesis ? ' hash-node--genesis' : ''}`}>
              <span className="hash-node-label">Previous hash</span>
              <code className="hash-digest">{receipt.prevHash}</code>
            </div>

            <div className="hash-connector" aria-hidden="true">
              <span className="hash-connector-dot">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                  <path d="M8 3.5v9M5.2 9.7L8 12.5l2.8-2.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </div>

            <div className="hash-node hash-node--current">
              <span className="hash-node-label">This receipt hash</span>
              <code className="hash-digest">{receipt.hash}</code>
            </div>
          </div>
        </section>

        <section className="card card--elevated">
          <div className="card-header">
            <h2 className="section-heading">Recompute worksheet</h2>
          </div>

          <div className="worksheet-list">
            {rows.map((r) => {
              const v = num(body[r.key]);
              return (
                <div
                  key={r.key}
                  className={`worksheet-row${r.key === 'varianceCents' ? ' worksheet-row--owed' : ''}`}
                >
                  <span className="worksheet-key">{r.label}</span>
                  <span className="worksheet-val">{v === null ? 'n/a' : <Money cents={v} />}</span>
                </div>
              );
            })}
          </div>

          {proposal && replay ? (
            <ol className="receipt-trace">
              {replay.trace.map((line, i) => <li key={i}>{line}</li>)}
            </ol>
          ) : (
            <p className="worksheet-note">The proposal inputs for this receipt are not stored here. The amounts above come from the receipt.</p>
          )}
        </section>
      </div>

      <div className="receipt-grid">
        <section className="card card--elevated" data-testid="receipt-binds">
          <div className="card-header">
            <h2 className="section-heading">What this receipt binds</h2>
          </div>
          <dl className="rc-binds">
            {binds.map((b) => (
              <div key={b.key} className="rc-binds-row">
                <dt>{b.label}</dt>
                <dd className={b.mono ? 'rc-binds-hash' : undefined}>{b.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="card card--elevated" data-testid="receipt-anchor">
          <div className="card-header">
            <h2 className="section-heading">External anchor</h2>
            <span className="mono-label">Seeded</span>
          </div>
          {anchor ? (
            <div className="rc-anchor">
              <p>
                The head of chain {name} is published once a day to a public repository, so a rewrite of history would no longer match the
                published copy. Last publish {anchor.date}, commit <code className="rc-anchor-sha">{anchor.commitSha}</code>, head at {anchor.receiptId}.
              </p>
              <span className={`badge ${anchorOk ? 'badge--ok' : 'badge--danger'}`}>
                {anchorOk ? 'Chain head matches the published head' : 'Chain head differs from the published head'}
              </span>
              <p className="rc-anchor-note">
                {inPublishedHead
                  ? `This receipt is position ${at + 1} of ${anchor.receiptCount} in the published chain.`
                  : 'This receipt was signed after the last publish. The next daily publish will include it.'}
              </p>
            </div>
          ) : (
            <p className="worksheet-note">No anchor is seeded for this chain.</p>
          )}
        </section>
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="section-heading">Replay</h2>
        </div>
        {replay ? (
          <div className="table-wrap">
            <table className="data-table receipt-replay-table" data-testid="replay-diff">
              <thead>
                <tr>
                  <th scope="col">Amount</th>
                  <th scope="col" className="col-num">Receipt</th>
                  <th scope="col" className="col-num">Recomputed now</th>
                  <th scope="col" className="col-num">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const was = num(body[r.key]);
                  const now = replay[r.key];
                  const same = was === now;
                  return (
                    <tr key={r.key}>
                      <th scope="row">{r.label}</th>
                      <td className="num col-num">{was === null ? 'n/a' : <Money cents={was} />}</td>
                      <td className="num col-num"><Money cents={now} /></td>
                      <td className="col-num">
                        <span className={`badge ${same ? 'badge--ok' : 'badge--danger'}`}>{same ? 'Matches' : 'Differs'}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="replay-body">
            <span className="replay-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4L3 6.2" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M3 3.2v3h3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <p>Replay reruns the calculator from the proposal inputs, which are not stored for this receipt.</p>
          </div>
        )}
      </section>

      <section className="card receipt-json-card">
        <div className="card-header">
          <h2 className="section-heading">Receipt JSON</h2>
        </div>
        <div className="receipt-json-wrap">
          <pre className="receipt-json-pre" tabIndex={0}><code>{JSON.stringify(receipt, null, 2)}</code></pre>
        </div>
      </section>

      {/* data-testid stays on <details> so clicking it hits <summary> when closed (matching e2e). */}
      <details className="dev-disclosure" data-testid="dev-tools">
        <summary className="dev-disclosure-summary">
          <svg className="dev-disclosure-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M6 4l4 4-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Developer tools</span>
        </summary>
        <div className="dev-disclosure-body">
          <p className="dev-disclosure-note">Seeded demo check: change a stored value without re-hashing it, then run Verify to see the hash chain catch the break.</p>
          <div className="dev-disclosure-actions">
            <button type="button" className="btn btn-secondary" disabled={tampering} onClick={tamper}>
              Tamper with this receipt
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => resetState()}>Reset ledger state</button>
          </div>
        </div>
      </details>
    </>
  );
}
