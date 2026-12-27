import { useEffect, useMemo, useState } from 'react';
import { canonicalize, sha256Hex, type Receipt } from '../../lib/hash';
import type { ScenarioStep } from './types';

type ReceiptStep = Extract<ScenarioStep, { kind: 'receipt' }>;

const hashOf = (r: Pick<Receipt, 'chain' | 'id' | 'seq' | 'body' | 'prevHash'>) =>
  sha256Hex(canonicalize({ chain: r.chain, id: r.id, seq: r.seq, body: r.body, prevHash: r.prevHash }));

/** Builds this receipt and the next one in the chain, hashing at runtime. */
async function build(step: ReceiptStep, body: Record<string, string | number>): Promise<Receipt[]> {
  const ours = { chain: step.chain, id: step.receiptId, seq: step.seq, body, prevHash: step.prevHash };
  const oursHash = await hashOf(ours);
  const next = { chain: step.chain, id: `${step.chain}-next`, seq: step.seq + 1, body: { note: 'next decision on this chain' }, prevHash: oursHash };
  return [{ ...ours, hash: oursHash }, { ...next, hash: await hashOf(next) }];
}

/** Flips one character of the first text value, so one byte differs. */
function flipByte(body: Record<string, string | number>): { body: Record<string, string | number>; key: string } {
  const key = ['qbo_object_id', ...Object.keys(body)].find((k) => typeof body[k] === 'string' && (body[k] as string).length > 0) ?? '';
  const v = String(body[key]);
  const last = v.slice(-1);
  const flipped = last === '0' ? '1' : '0';
  return { body: { ...body, [key]: v.slice(0, -1) + flipped }, key };
}

type Result = { ok: boolean; text: string };

export function ReceiptPanel({ step, bodyOverride }: { step: ReceiptStep; bodyOverride?: Record<string, string | number> }) {
  const original = useMemo(() => ({ ...step.body, ...(bodyOverride ?? {}) }), [step, bodyOverride]);
  const [sealed, setSealed] = useState<Receipt[]>([]);
  const [tamperKey, setTamperKey] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    let live = true;
    setTamperKey(null);
    setResult(null);
    build(step, original).then((c) => { if (live) setSealed(c); });
    return () => { live = false; };
  }, [step, original]);

  // What is shown and verified: the sealed chain with the visitor's edit applied to the body, hashes left as recorded.
  const shown = useMemo(() => {
    if (!tamperKey || sealed.length === 0) return sealed;
    const edited = flipByte(original).body;
    return sealed.map((r, i) => (i === 0 ? { ...r, body: edited } : r));
  }, [sealed, tamperKey, original]);

  async function verify() {
    let prev = step.prevHash;
    let checked = 0;
    for (const r of shown) {
      checked++;
      const recomputed = await hashOf(r);
      if (r.prevHash !== prev || recomputed !== r.hash) {
        setResult({
          ok: false,
          text: `Broken at receipt ${r.id}: it was changed after it was sealed. Recomputed ${recomputed.slice(0, 12)}…, recorded ${r.hash.slice(0, 12)}… (mismatch). ${checked} receipts examined.`,
        });
        return;
      }
      prev = r.hash;
    }
    setResult({ ok: true, text: `Chain intact: ${checked} receipts recomputed, every hash matches and every link holds.` });
  }

  const ours = shown[0];
  const changed = tamperKey ? flipByte(original).key : null;

  return (
    <div>
      <div className="pg-receipt">
        <div className="pg-receipt__head">
          <strong>{step.receiptId}</strong>
          <span className="badge badge--neutral">chain {step.chain} · seq {step.seq}</span>
        </div>
        <div className="kv-row"><span className="kv-key">prevHash</span><code className="hash-digest pg-hash">{step.prevHash.slice(0, 16)}…</code></div>
        {ours ? Object.entries(ours.body).map(([k, v]) => (
          <div key={k} className={`kv-row${k === changed ? ' pg-row--changed' : ''}`}>
            <span className="kv-key">{k}</span>
            <span className="kv-val pg-break"><code>{String(v)}</code></span>
          </div>
        )) : <p className="pg-muted">Sealing…</p>}
        <div className="kv-row"><span className="kv-key">hash</span><code className="hash-digest pg-hash">{ours ? ours.hash.slice(0, 16) + '…' : '…'}</code></div>
        <p className="pg-muted pg-note">Hashes are computed in your browser with SHA-256 over the receipt as written. The next receipt on the chain points back to this one.</p>
      </div>

      <div className="pg-break-it">
        <span className="eyebrow">Break it yourself</span>
        <p>Change one character of this receipt, then verify. The check names the receipt that no longer matches.</p>
        <div className="pg-actions">
          <button type="button" className="btn btn-secondary" data-testid="verify-receipt" onClick={() => void verify()} disabled={sealed.length === 0}>
            Verify chain
          </button>
          <button type="button" className="btn btn-danger-outline" data-testid="tamper-receipt"
            onClick={() => { setTamperKey('x'); setResult(null); }} disabled={sealed.length === 0 || tamperKey !== null}>
            Change one byte
          </button>
          {tamperKey ? (
            <button type="button" className="btn btn-ghost" onClick={() => { setTamperKey(null); setResult(null); }}>Restore</button>
          ) : null}
        </div>
        <div className={`pg-result${result ? (result.ok ? ' pg-result--ok' : ' pg-result--bad') : ''}`} data-testid="verify-result" role="status" aria-live="polite">
          {result ? result.text : 'Not verified yet.'}
        </div>
      </div>
    </div>
  );
}
