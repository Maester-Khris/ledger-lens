import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { WorkflowTag, type WorkflowTagId } from '../../components/WorkflowTag';
import { chainAnchors, extraFor } from '../../data/seed/receipts-extra';
import { useStore } from '../../data/store';
import { householdForReceipt } from '../../data/scope';
import { useScope } from '../../lib/scope';
import { verifyChain, type Receipt } from '../../lib/hash';
import { formatUtc } from '../../lib/time';
import './ReceiptsList.css';

const CHAIN_ORDER: WorkflowTagId[] = ['wf1', 'wf2', 'wf3'];

type ChainResult = { chain: Receipt[]; ok: boolean; checked: number; brokenAt?: string };

const shortHash = (h: string): string => `${h.slice(0, 12)}...`;

const DISPOSITION_BADGE: Record<string, { className: string; label: string }> = {
  approved: { className: 'badge--ok', label: 'Approved' },
  rejected: { className: 'badge--neutral', label: 'Rejected' },
  corrected: { className: 'badge--info', label: 'Corrected' },
};

function dispositionOf(r: Receipt): string {
  return typeof r.body.disposition === 'string' ? r.body.disposition : 'approved';
}

export function ReceiptsList() {
  const receipts = useStore((s) => s.receipts);
  const proposals = useStore((s) => s.proposals);
  const contracts = useStore((s) => s.contracts);
  const reviewers = useStore((s) => s.reviewers);
  const scope = useScope();
  const { inScope } = scope;
  const [results, setResults] = useState<Record<string, ChainResult>>({});
  const [busy, setBusy] = useState(false);
  const [ran, setRan] = useState(false);

  // A receipt is in scope through its proposal's household. A chain with no receipt in scope is hidden.
  // The chain itself stays whole: its hashes link every receipt, so the head and the check always use the full chain.
  const inScopeIds = useMemo(() => {
    const out: Record<string, Set<string>> = {};
    for (const id of CHAIN_ORDER) {
      out[id] = new Set((receipts[id] ?? []).filter((r) => inScope(householdForReceipt(r, { proposals })?.id ?? null)).map((r) => r.id));
    }
    return out;
  }, [receipts, proposals, inScope]);
  const chains = useMemo(() => CHAIN_ORDER.filter((id) => (receipts[id]?.length ?? 0) > 0 && inScopeIds[id].size > 0), [receipts, inScopeIds]);
  const total = chains.reduce((n, id) => n + receipts[id].length, 0);

  async function verifyAll() {
    setBusy(true);
    try {
      const next: Record<string, ChainResult> = {};
      for (const id of chains) next[id] = { chain: receipts[id], ...(await verifyChain(receipts[id])) };
      setResults(next);
      setRan(true);
    } finally {
      setBusy(false);
    }
  }

  // A result only counts while it describes the chain as it is now (a tamper replaces the chain).
  const live = (id: string): ChainResult | null => (results[id] && results[id].chain === receipts[id] ? results[id] : null);
  const verifiedCount = chains.filter((id) => live(id)).length;
  const broken = chains.map((id) => ({ id, r: live(id) })).find((x) => x.r && !x.r.ok);
  const allOk = ran && verifiedCount === chains.length && !broken;
  const summaryClass = !ran || verifiedCount === 0
    ? 'badge badge--neutral badge--pill'
    : allOk ? 'badge badge--ok badge--pill' : 'badge badge--danger badge--pill';
  const summaryText = !ran || verifiedCount === 0
    ? 'Not verified yet'
    : broken ? `Broken at ${broken.r?.brokenAt} in chain ${broken.id}`
    : allOk ? `All ${chains.length} chains intact, ${total} receipts` : 'Chains changed since the last check. Run Verify all again.';

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Receipts</h1>
          <p className="page-subtitle">
            Every sign-off writes a receipt that links to the one before it by hash. There is one chain per workflow. Verify all re-computes
            every hash and every link. Seeded demo data. Nothing here is processed live.
          </p>
          <p className="mono-label" data-testid="page-scope-line">Showing: {scope.label}</p>
        </div>
        <div className="receipt-header-actions">
          <span data-testid="verify-all-result" role="status" className={summaryClass}>
            <span className="badge-dot" aria-hidden="true" />
            <span>{summaryText}</span>
          </span>
          <button type="button" className="btn btn-primary" data-testid="verify-all" onClick={verifyAll} disabled={busy}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 2l5 2v3.8c0 3-2.1 5.1-5 6.2-2.9-1.1-5-3.2-5-6.2V4l5-2z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
              <path d="M5.6 8.2l1.6 1.6 3.2-3.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>Verify all</span>
          </button>
        </div>
      </div>

      <section className="card rl-tamper-note">
        <p>
          Want to see a break caught? Open any receipt, change one stored value in Developer tools, then run Verify. The check names the first
          receipt whose hash no longer matches.
        </p>
        <Link to="/receipts/rcpt-wf1-0001" className="action-link" data-testid="tamper-demo-link">Open the tamper demo on rcpt-wf1-0001 →</Link>
      </section>

      {chains.length === 0 ? (
        <section className="card card-body" data-testid="receipts-empty">
          <p>No receipts for {scope.selected?.name ?? `the ${scope.visibleIds.length} households you can access`} yet. A receipt is written when a person signs off a proposal.</p>
        </section>
      ) : null}

      {chains.map((id) => {
        const chain = receipts[id];
        const head = chain[chain.length - 1];
        const res = live(id);
        const anchor = chainAnchors[id];
        const anchored = anchor ? chain.find((r) => r.id === anchor.receiptId) : undefined;
        const anchorOk = !!anchored && anchored.hash === anchor.headHash;
        const sinceAnchor = anchor ? Math.max(0, chain.length - anchor.receiptCount) : 0;
        const badgeClass = res ? (res.ok ? 'badge badge--ok badge--pill' : 'badge badge--danger badge--pill') : 'badge badge--neutral badge--pill';
        return (
          <section key={id} className="card card--elevated" data-testid={`chain-${id}`}>
            <div className="card-header rl-chain-head">
              <div className="rl-chain-title">
                <WorkflowTag id={id} full />
                <span className="rl-chain-count mono">
                  {inScopeIds[id].size === chain.length
                    ? `${chain.length} ${chain.length === 1 ? 'receipt' : 'receipts'}`
                    : `${inScopeIds[id].size} of ${chain.length} receipts in this scope`}
                </span>
              </div>
              <span data-testid={`chain-result-${id}`} role="status" className={badgeClass}>
                <span className="badge-dot" aria-hidden="true" />
                <span>
                  {res ? (res.ok ? `Chain intact, ${res.checked} receipts` : `Broken at ${res.brokenAt}`) : 'Not verified yet'}
                </span>
              </span>
            </div>

            <div className="table-wrap">
              <table className="data-table rl-table">
                <thead>
                  <tr>
                    <th scope="col">Receipt</th>
                    <th scope="col" className="col-num">Seq</th>
                    <th scope="col">Signed</th>
                    <th scope="col">Decision</th>
                    <th scope="col">Hash</th>
                    <th scope="col">Approver</th>
                  </tr>
                </thead>
                <tbody>
                  {chain.filter((r) => inScopeIds[id].has(r.id)).map((r) => {
                    const proposal = proposals.find((p) => p.id === r.body.proposalId);
                    const agreement = contracts.find((c) => c.id === r.body.contractId);
                    const at = extraFor(r, proposal, agreement).at;
                    const approverId = typeof r.body.approverId === 'string' ? r.body.approverId : '';
                    const approver = reviewers.find((v) => v.id === approverId)?.name ?? (approverId || 'Unknown');
                    const d = DISPOSITION_BADGE[dispositionOf(r)] ?? DISPOSITION_BADGE.approved;
                    const isBroken = res && !res.ok && res.brokenAt === r.id;
                    return (
                      <tr key={r.id} className={isBroken ? 'rl-row--broken' : undefined}>
                        <td><Link to={`/receipts/${r.id}`} className="text-link mono">{r.id}</Link></td>
                        <td className="num col-num">{r.seq}</td>
                        <td className="col-ts">{formatUtc(at)}</td>
                        <td><span className={`badge ${d.className}`}>{d.label}</span></td>
                        <td><code className="rl-hash" title={r.hash}>{shortHash(r.hash)}</code></td>
                        <td>{approver}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="rl-foot">
              <div className="rl-foot-block">
                <span className="mono-label">Chain head hash</span>
                <code className="hash-digest" data-testid={`chain-head-${id}`}>{head.hash}</code>
              </div>
              {anchor ? (
                <div className="rl-foot-block" data-testid={`anchor-${id}`}>
                  <span className="mono-label">External anchor (seeded)</span>
                  <p className="rl-anchor-text">
                    Chain head published daily to a public repository. Last publish {anchor.date}, commit <code className="rl-hash">{anchor.commitSha}</code>,
                    head at {anchor.receiptId}.
                  </p>
                  <span className={`badge ${anchorOk ? 'badge--ok' : 'badge--danger'}`}>
                    {anchorOk
                      ? sinceAnchor > 0 ? `Matches the published head; ${sinceAnchor} newer ${sinceAnchor === 1 ? 'receipt' : 'receipts'} not yet published` : 'Matches the published head'
                      : 'Differs from the published head'}
                  </span>
                </div>
              ) : null}
            </div>
          </section>
        );
      })}
    </>
  );
}
