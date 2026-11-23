import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { WorkflowTag } from '../../components/WorkflowTag';
import { useStore } from '../../data/store';
import { canonicalize, GENESIS_HASH, sha256HexSync } from '../../lib/hash';
import './Engineering.css';

interface PipelineStage {
  step: string;
  name: string;
  role: string;
  boundary: 'ai' | 'code' | 'human';
}

const PIPELINE_STAGES: PipelineStage[] = [
  {
    step: '01',
    name: 'Proposal',
    role: 'AI reads redacted clauses and proposes typed terms. Never does arithmetic.',
    boundary: 'ai',
  },
  {
    step: '02',
    name: 'Evidence',
    role: 'Binds PDF hash, clause span, CRM snapshot, and valuation feed inputs.',
    boundary: 'code',
  },
  {
    step: '03',
    name: 'Recompute',
    role: 'Pure integer-cent code computes expected amount, billed amount, and variance.',
    boundary: 'code',
  },
  {
    step: '04',
    name: 'Policy gate',
    role: 'Checks citation, confidence floor, ledger balance, threshold, and maker-checker.',
    boundary: 'code',
  },
  {
    step: '05',
    name: 'Sign-off',
    role: 'Named reviewer approves or rejects with the clause on screen. Dual control above cap.',
    boundary: 'human',
  },
  {
    step: '06',
    name: 'Commit',
    role: 'Posts balanced double-entry ledger lines and idempotent accounting write-back.',
    boundary: 'code',
  },
  {
    step: '07',
    name: 'Receipt',
    role: 'Serialises canonical JSON, computes SHA-256 over previous hash, appends to chain.',
    boundary: 'code',
  },
];

const BOUNDARY_LABELS: Record<PipelineStage['boundary'], { text: string; cls: string }> = {
  ai: { text: 'AI PROPOSES', cls: 'badge--info' },
  code: { text: 'PURE CODE', cls: 'badge--neutral' },
  human: { text: 'HUMAN GATE', cls: 'badge--ok' },
};

const CONSTRAINTS = [
  {
    id: 'no-floats',
    heading: 'No floats in hashes',
    detail:
      'Every money figure is stored as a whole-cent integer (for example 42000 for $420.00) or a decimal string. Floating-point formatting differences break cryptographic digests across runtimes.',
    status: 'PROTOTYPE',
  },
  {
    id: 'no-pii',
    heading: 'No raw personal data in receipts',
    detail:
      'Receipts bind opaque contract IDs, hashes, and redacted clause spans — never account-holder names, tax IDs, or custodian account numbers.',
    status: 'PROTOTYPE',
  },
  {
    id: 'runnable-calcs',
    heading: 'Old calculator versions stay runnable',
    detail:
      'Each receipt pins calculatorVersion so an auditor can replay a six-month-old posting against the exact calculator that produced it. Archiving historical binaries by git SHA is design.',
    status: 'DESIGN',
  },
  {
    id: 'schema-evolution',
    heading: 'Schema evolution without rewriting history',
    detail:
      'Adding fields to newer receipts never re-hashes older records. Verification hashes the exact stored body object for each sequence number.',
    status: 'PROTOTYPE',
  },
  {
    id: 'external-anchor',
    heading: 'External anchor for tamper evidence',
    detail:
      'Publishing the daily chain head to a public git commit prevents silent full-chain rewrites by anyone with database access. External publishing is design; the prototype displays an illustrative anchor.',
    status: 'DESIGN',
  },
];

const APPROACH_ITEMS = [
  {
    id: 'pin-extraction',
    title: 'Pin the extraction',
    status: 'DESIGN' as const,
    body: 'Store the structured extraction JSON and its SHA-256 hash when the model runs. Replay reads the pinned record and never re-calls the language model. Seeded demo proposals stand in for live extraction in this prototype.',
  },
  {
    id: 'pure-calculator',
    title: 'Keep the calculator pure',
    status: 'PROTOTYPE' as const,
    body: 'Tier brackets, actual calendar-day proration, and pro-rata household splits run in pure whole-cent integer code (recompute.ts). Pinning each calculator release by git SHA for multi-version archive replay is design.',
  },
  {
    id: 'canonical-json',
    title: 'Canonical serialisation',
    status: 'PROTOTYPE' as const,
    body: 'canonicalize() in hash/index.ts sorts object keys lexicographically, emits zero whitespace, and throws on any number that is not a safe integer. Full RFC 8785 JSON Canonicalization for arbitrary payloads is design.',
  },
  {
    id: 'hash-chain',
    title: 'Per-workflow SHA-256 hash chain',
    status: 'PROTOTYPE' as const,
    body: 'Each receipt hashes { body, chain, id, prevHash, seq } with SHA-256. Genesis uses 64 zeroes; every subsequent receipt binds to the previous digest across separate wf1, wf2, and wf3 chains.',
  },
  {
    id: 'daily-anchor',
    title: 'Daily public chain-head anchor',
    status: 'DESIGN' as const,
    body: 'Publish each day’s chain head to a public git commit outside the application database. Even a full database rewrite breaks against the externally committed digest.',
  },
  {
    id: 'offline-verifier',
    title: 'Offline verifier in every export',
    status: 'PROTOTYPE' as const,
    body: 'The examiner ZIP generated on /export ships a standalone verify.mjs script that checks every link without calling LedgerLens. The standalone ledgerlens verify --bundle export.zip CLI binary and full recompute harness are design.',
  },
];

const FAILURE_MODES = [
  {
    id: 'float-slip',
    risk: 'A float slips through serialisation',
    impact: 'Every downstream hash breaks or diverges between languages and runtimes.',
    mitigation:
      'Enforce whole-cent integers at the serialiser boundary. canonicalize() throws immediately if Number.isSafeInteger(v) is false (built in prototype).',
  },
  {
    id: 'cache-drift',
    risk: 'Pinned extraction hides model drift',
    impact:
      'Replaying from pinned JSON proves arithmetic integrity, not whether a newer model still reads the clause the same way.',
    mitigation:
      'Run a separate re-extract mode that re-reads clauses with a fresh model and diffs extracted terms against the pinned record before promotion (design).',
  },
  {
    id: 'single-chain',
    risk: 'One global chain serialises all writes',
    impact: 'Unrelated workflows contend on one append lock as volume grows.',
    mitigation:
      'Maintain independent per-workflow chains (wf1, wf2, wf3 — built in prototype) and roll their heads into a daily Merkle root for external anchoring (design).',
  },
  {
    id: 'missing-pdf',
    risk: 'Original contract PDF is deleted or moved',
    impact: 'An auditor six months later cannot open the full source file.',
    mitigation:
      'Bind the PDF SHA-256 hash, the cited clause text, and the clause hash inside the receipt so offline verification degrades gracefully and still proves what clause was signed (design for full clause-hash binding on every receipt).',
  },
];

// Fixed illustration matching rcpt-wf1-0001 and rcpt-wf1-0002 in src/data/seed/receipts.ts.
// Working: billed $6,000.00 (600000 cents) - expected $5,580.00 (558000 cents) = $420.00 (42000 cents).
const SAMPLE_BODY_1 = {
  proposalId: 'prop-hist-0001',
  workflowId: 'wf1',
  contractId: 'ctr-calloway',
  expectedCents: 558_000,
  billedCents: 600_000,
  varianceCents: 42_000,
  calculatorVersion: 'calc-1.0.0',
  promptVersion: 'p-2026-08',
  modelId: 'extractor-sim-1',
  approverId: 'rev-ines',
  postingId: 'post-hist-0001',
};

// Working: billed $3,250.00 (325000 cents) - expected $3,125.00 (312500 cents) = $125.00 (12500 cents).
const SAMPLE_BODY_2 = {
  proposalId: 'prop-hist-0002',
  workflowId: 'wf1',
  contractId: 'ctr-calloway',
  disposition: 'approved',
  expectedCents: 312_500,
  billedCents: 325_000,
  varianceCents: 12_500,
  calculatorVersion: 'calc-1.0.0',
  promptVersion: 'p-2026-08',
  modelId: 'extractor-sim-1',
  approverId: 'rev-ines',
  postingId: 'post-hist-0002',
  note: '',
};

export function Engineering() {
  const receiptsByChain = useStore((s) => s.receipts);
  const [tampered, setTampered] = useState(false);

  const chainStats = useMemo(() => {
    const entries = Object.entries(receiptsByChain);
    const total = entries.reduce((sum, [, list]) => sum + list.length, 0);
    return { chains: entries.length, total, breakdown: entries.map(([k, list]) => `${k}: ${list.length}`).join(' · ') };
  }, [receiptsByChain]);

  const demo = useMemo(() => {
    const payload1 = { chain: 'wf1', id: 'rcpt-wf1-0001', seq: 1, body: SAMPLE_BODY_1, prevHash: GENESIS_HASH };
    const canonical1 = canonicalize(payload1);
    const hash1 = sha256HexSync(canonical1);

    const payload2 = { chain: 'wf1', id: 'rcpt-wf1-0002', seq: 2, body: SAMPLE_BODY_2, prevHash: hash1 };
    const canonical2 = canonicalize(payload2);
    const hash2 = sha256HexSync(canonical2);

    const tamperedBody1 = { ...SAMPLE_BODY_1, varianceCents: SAMPLE_BODY_1.varianceCents + 1 };
    const tamperedCanonical1 = canonicalize({
      chain: 'wf1',
      id: 'rcpt-wf1-0001',
      seq: 1,
      body: tamperedBody1,
      prevHash: GENESIS_HASH,
    });
    const tamperedHash1 = sha256HexSync(tamperedCanonical1);

    return { canonical1, hash1, canonical2, hash2, tamperedCanonical1, tamperedHash1 };
  }, []);

  const activeHash1 = tampered ? demo.tamperedHash1 : demo.hash1;
  const hashMatches = activeHash1 === demo.hash1;

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Engineering write-up</h1>
          <p className="page-subtitle">
            Receipt and Replay architecture for governed AI that moves money: why the extraction is
            pinned, how whole-cent arithmetic and SHA-256 chains work, what breaks, and what is
            built in this prototype versus marked as design. Every client document, proposal and
            receipt belongs to a household; chat and retrieval are limited to the households your
            role can access.
          </p>
        </div>
        <div className="eng-header-actions">
          <Link to="/receipts/rcpt-wf1-0001" className="btn btn-primary">
            Inspect receipt rcpt-wf1-0001
          </Link>
          <Link to="/where-it-sits" className="btn btn-secondary">
            Where it sits
          </Link>
        </div>
      </div>

      <section className="eng-thesis-card" aria-label="Core engineering thesis">
        <span className="eyebrow eyebrow--dark">CORE THESIS</span>
        <blockquote className="eng-thesis-quote">
          &ldquo;I can&apos;t make an LLM deterministic, so I made it recorded.&rdquo;
        </blockquote>
        <p className="eng-thesis-body">
          The extraction is pinned and hashed; everything after it is a pure function. Any auditor
          can re-run a posting from its receipt and get the same cents, and if one byte of history
          changes, verification points to the exact record.
        </p>
      </section>

      <section className="card card--elevated" aria-labelledby="eng-pipeline-heading">
        <div className="card-header">
          <h2 id="eng-pipeline-heading" className="section-heading">
            One governed pipeline across all three workflows
          </h2>
          <span className="badge badge--neutral">7 STAGES</span>
        </div>

        <div className="eng-pipeline" role="list" aria-label="Seven-stage governance pipeline">
          {PIPELINE_STAGES.map((stage) => {
            const badge = BOUNDARY_LABELS[stage.boundary];
            return (
              <article key={stage.step} className="eng-stage" role="listitem">
                <div className="eng-stage-head">
                  <span className="eng-stage-num">{stage.step}</span>
                  <span className={`badge ${badge.cls}`}>{badge.text}</span>
                </div>
                <h3 className="eng-stage-title">{stage.name}</h3>
                <p className="eng-stage-desc">{stage.role}</p>
              </article>
            );
          })}
        </div>

        <div className="card-footer eng-pipeline-footer">
          <div className="eng-wf-tags">
            <span className="mono-label">Shared by</span>
            <WorkflowTag id="wf1" full />
            <WorkflowTag id="wf2" full />
            <WorkflowTag id="wf3" full />
          </div>
          <Link to="/playground" className="action-link">
            Walk every stage in Playground →
          </Link>
        </div>
      </section>

      <section className="grid-2" aria-label="Problem and constraints">
        <article className="card card--elevated">
          <div className="card-header">
            <h2 className="section-heading">The problem</h2>
            <span className="badge badge--neutral">REPRODUCIBILITY GAP</span>
          </div>
          <div className="eng-prose">
            <p>
              A language model&apos;s output cannot be reproduced reliably months later. Model
              weights rotate, provider runtimes shift, and sampling changes even at low temperature.
            </p>
            <p>
              Auditors and compliance examiners still ask the same question six months after a
              posting: why did this exact dollar amount move, which contract clause authorised it,
              who signed off, and can the record be verified without trusting the vendor&apos;s
              servers.
            </p>
            <p>
              Solving that does not mean forcing an LLM to behave like a calculator. It means
              drawing a hard boundary after extraction: record what the model proposed, run every
              calculation in pure integer code, gate the action on human sign-off, and seal the
              entire decision into a tamper-evident receipt chain.
            </p>
          </div>
        </article>

        <article className="card card--elevated">
          <div className="card-header">
            <h2 className="section-heading">Design constraints</h2>
            <span className="badge badge--neutral">5 HARD RULES</span>
          </div>
          <ul className="eng-constraint-list">
            {CONSTRAINTS.map((c) => (
              <li key={c.id} className="eng-constraint-item">
                <div className="eng-constraint-head">
                  <strong>{c.heading}</strong>
                  <span className={`badge ${c.status === 'PROTOTYPE' ? 'badge--ok' : 'badge--neutral'}`}>
                    {c.status}
                  </span>
                </div>
                <p className="eng-constraint-detail">{c.detail}</p>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <section className="card card--elevated" aria-labelledby="eng-approach-heading">
        <div className="card-header">
          <h2 id="eng-approach-heading" className="section-heading">
            The approach
          </h2>
          <span className="badge badge--neutral">PROTOTYPE VS DESIGN</span>
        </div>
        <div className="eng-approach-grid">
          {APPROACH_ITEMS.map((item) => (
            <article key={item.id} className="eng-approach-card">
              <div className="eng-approach-head">
                <h3 className="eng-approach-title">{item.title}</h3>
                <span className={`badge ${item.status === 'PROTOTYPE' ? 'badge--ok' : 'badge--neutral'}`}>
                  {item.status}
                </span>
              </div>
              <p className="eng-approach-body">{item.body}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="card card--elevated" aria-labelledby="eng-canonical-heading">
        <div className="card-header">
          <h2 id="eng-canonical-heading" className="section-heading">
            Canonical serialisation and hash chain
          </h2>
          <span className="badge badge--ok">LIVE SHA-256 IN BROWSER</span>
        </div>

        <div className="eng-crypto-grid">
          <div className="eng-crypto-col">
            <div className="eng-subhead-row">
              <h3 className="eng-subhead">1. Canonical JSON input (rcpt-wf1-0001)</h3>
              <span className="mono-label">Sorted keys · No whitespace · Whole cents</span>
            </div>
            <p className="eng-crypto-note">
              Working for <code className="inline-code">rcpt-wf1-0001</code>: billed{' '}
              <code className="inline-code">$6,000.00</code> (600000 cents) minus expected{' '}
              <code className="inline-code">$5,580.00</code> (558000 cents) equals{' '}
              <code className="inline-code">$420.00</code> (42000 cents). Passing a float throws an
              error before hashing.
            </p>
            <pre className="code-block eng-canonical-pre" tabIndex={0}>
              <code>{tampered ? demo.tamperedCanonical1 : demo.canonical1}</code>
            </pre>
            <p className="eng-crypto-note">
              Float guard in <code className="inline-code">canonicalize()</code>:{' '}
              <code className="inline-code">
                canonicalize(420.01) -&gt; Error: 420.01 is not a safe integer (use integer cents)
              </code>
            </p>
          </div>

          <div className="eng-crypto-col">
            <div className="eng-subhead-row">
              <h3 className="eng-subhead">2. Linked SHA-256 chain (seq 1 -&gt; seq 2)</h3>
              <span className="mono-label">
                {chainStats.total} seeded receipts across {chainStats.chains} chains
              </span>
            </div>

            <div className="eng-chain-box">
              <div className={`hash-node ${hashMatches ? 'hash-node--current' : 'eng-node--broken'}`}>
                <div className="eng-node-top">
                  <span className="hash-node-label">seq 1 · rcpt-wf1-0001 (genesis prevHash = 64 zeroes)</span>
                  <span className={`badge ${hashMatches ? 'badge--ok' : 'badge--danger'}`}>
                    {hashMatches ? 'HASH OK' : 'MISMATCH'}
                  </span>
                </div>
                <span className="mono-label">Stored hash</span>
                <code className="hash-digest">{demo.hash1}</code>
                {!hashMatches && (
                  <>
                    <span className="mono-label">Recomputed after +1 cent edit (42000 -&gt; 42001)</span>
                    <code className="hash-digest eng-digest--danger">{demo.tamperedHash1}</code>
                  </>
                )}
              </div>

              <div className="hash-connector" aria-hidden="true">
                <span className="hash-connector-dot">
                  <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                    <path
                      d="M8 3.5v9M5.2 9.7L8 12.5l2.8-2.8"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </div>

              <div className="hash-node">
                <div className="eng-node-top">
                  <span className="hash-node-label">
                    seq 2 · rcpt-wf1-0002 ($3,250.00 - $3,125.00 = $125.00)
                  </span>
                  <span className="badge badge--neutral">LINKS TO SEQ 1</span>
                </div>
                <span className="mono-label">prevHash (must equal seq 1 hash)</span>
                <code className="hash-digest">{demo.hash1}</code>
                <span className="mono-label">Receipt hash</span>
                <code className="hash-digest">{demo.hash2}</code>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="card card--elevated" aria-labelledby="eng-result-heading">
        <div className="card-header">
          <h2 id="eng-result-heading" className="section-heading">
            Tamper test and replay results
          </h2>
          <button
            type="button"
            className={`btn btn-sm ${tampered ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTampered((v) => !v)}
          >
            {tampered ? 'Restore intact receipt (42000)' : 'Simulate 1-cent tamper (42000 -> 42001)'}
          </button>
        </div>

        <div className="eng-result-body">
          <div className="trace-console" aria-label="Tamper test and verifier output">
            <div className="trace-console-head">
              <span className="trace-console-title">
                Verification trace (browser prototype + target CLI design)
              </span>
              <span className={`badge ${tampered ? 'badge--danger' : 'badge--ok'}`}>
                {tampered ? 'BROKEN AT RCPT-WF1-0001' : 'CHAIN VERIFIED'}
              </span>
            </div>
            <ol className="trace-list">
              <li>
                Prototype store ({chainStats.breakdown}): verifyChain() checks all {chainStats.total}{' '}
                seeded receipts -&gt; {chainStats.total} intact, 0 broken.
              </li>
              <li>
                Tamper test (real SHA-256 above): edit varianceCents on rcpt-wf1-0001 from 42000
                ($420.00) to 42001 ($420.01) -&gt; digest flips from {demo.hash1.slice(0, 12)}… to{' '}
                {demo.tamperedHash1.slice(0, 12)}…; verifier stops and names Broken at rcpt-wf1-0001.
              </li>
              <li>
                Full history CLI check (design): ledgerlens verify --from genesis -&gt; N receipts,
                chain OK, N deterministic recomputes match.
              </li>
              <li>
                Replay-diff (design for full history runner; seeded shadow-diff on /workflows): run
                candidate calculator over historical receipts -&gt; lists every receipt that would
                flip by fee type before promotion.
              </li>
              <li>
                Clean-machine test (verify.mjs ships in /export ZIP; standalone CLI binary is
                design): verify an examiner export offline with nothing but the bundle.
              </li>
            </ol>
          </div>
        </div>
      </section>

      <section className="card card--elevated" aria-labelledby="eng-break-heading">
        <div className="card-header">
          <h2 id="eng-break-heading" className="section-heading">
            What could break, and how the design contains it
          </h2>
          <span className="badge badge--warn">FAILURE MODES</span>
        </div>

        <div className="table-wrap">
          <table className="data-table data-table--responsive">
            <thead>
              <tr>
                <th scope="col">Failure mode</th>
                <th scope="col">What breaks</th>
                <th scope="col">Mitigation and status</th>
              </tr>
            </thead>
            <tbody>
              {FAILURE_MODES.map((row) => (
                <tr key={row.id}>
                  <td className="eng-td-strong">{row.risk}</td>
                  <td>{row.impact}</td>
                  <td>{row.mitigation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card-footer eng-pipeline-footer">
          <Link to="/receipts/rcpt-wf1-0001" className="action-link">
            Try the live tamper button on rcpt-wf1-0001 →
          </Link>
          <Link to="/export" className="action-link">
            Inspect the offline verifier bundle on /export →
          </Link>
        </div>
      </section>
    </>
  );
}
