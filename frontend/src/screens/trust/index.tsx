import { Link } from 'react-router';
import { useStore } from '../../data/store';

const KNOWN_LIMITS = [
  {
    heading: 'Workflow scope',
    detail:
      'Proven on US SEC advisory-fee workflows: fee-schedule correction, prepaid-fee refund on termination, and household tier-breakpoint rebate. Performance fees and carried interest are out of scope.',
  },
  {
    heading: 'Mandatory Human Gate',
    detail:
      'No AI proposal posts to the ledger or writes back to accounting software on its own. A named reviewer must sign off with the cited clause on screen.',
  },
  {
    heading: 'Unseen contract layouts',
    detail:
      'Fee addenda or multi-column tables below extraction confidence are flagged as unconfirmed fields for manual verification during review. Hard-blocking approval while any field remains unconfirmed is tracked as a next fix.',
  },
  {
    heading: 'False-premise chat questions',
    detail:
      'On the Corpus-wide chat (277 cases) dataset, chat refuses 55.0% of false-premise prompts. The planned pre-answer premise check is tracked with a target fix date on /evals.',
  },
  {
    heading: 'Seeded prototype and sandbox feeds',
    detail:
      'This interface is a static prototype running on seeded demo data. Nothing here is processed live; Plaid, HubSpot, and QuickBooks feeds are illustrative sandbox fixtures over synthetic US advisory agreements.',
  },
];

export function TrustPage() {
  const status = useStore((s) => s.status);

  return (
    <main>
      <section className="pub-banner">
        <div className="pub-container">
          <div className="pub-banner-inner">
            <div className="pub-banner-top">
              <h1 className="pub-banner-title">Trust and governance controls</h1>
              <span className="pub-banner-pill">ZERO RAW PII EGRESS</span>
            </div>
            <p className="pub-banner-lead">
              How LedgerLens governs AI actions that move money: the PII boundary, the Policy Gate,
              the Human Gate, idempotent write-backs, and current prototype limits.
            </p>
            <p className="pub-banner-lead">
              {/* Client and household scoping: one plain line, as the brief asks. */}
              Every client document, proposal and receipt belongs to a household; chat and retrieval are limited to the households your role can access.
            </p>
            <div className="pub-banner-callout">
              <strong>What raw data leaves the system: none.</strong> Account-holder names, tax IDs,
              account numbers, and holdings stay inside the local boundary. Only redacted clause text
              leaves for AI extraction. Code computes every amount in whole cents locally, and a
              person signs off before anything posts.
            </div>
          </div>
        </div>
      </section>

      <div className="pub-container">
        <div className="pub-main">
          <section className="card card--elevated">
            <div className="card-header">
              <h2 className="section-heading">Named controls: PII boundary, Policy Gate, and Human Gate</h2>
            </div>

            <div className="boundary-flow" role="region" aria-label="Governance controls and PII redaction boundary diagram">
              <article className="boundary-stage boundary-stage--vault">
                <span className="eyebrow eyebrow--dark">1. LOCAL VAULT</span>
                <h3 className="boundary-stage-title">Source agreements &amp; holdings</h3>
                <ul className="boundary-bullets">
                  <li>Advisory agreements and household links</li>
                  <li>Account-holder names, TIN/SSN, custodian account IDs</li>
                  <li>Billable AUM snapshots and billed history</li>
                </ul>
                <div className="boundary-stage-foot">
                  <span className="badge badge--dark">NEVER SENT RAW</span>
                </div>
              </article>

              <div className="boundary-gate" aria-label="PII redaction gate">
                <span className="boundary-gate-label">PII BOUNDARY</span>
                <p className="boundary-gate-desc">
                  Replaces names, IDs, and account numbers with opaque tokens
                </p>
                <span className="boundary-gate-flow" aria-hidden="true">
                  Redacted clauses only -&gt;
                </span>
              </div>

              <article className="boundary-stage boundary-stage--ext">
                <span className="eyebrow">2. AI PROPOSAL STEP</span>
                <h3 className="boundary-stage-title">Clause extractor (AI proposes)</h3>
                <ul className="boundary-bullets">
                  <li>Receives redacted clause text and page spans only</li>
                  <li>Proposes typed rates, breakpoints, and day-count basis</li>
                  <li>Never computes amounts or writes to a ledger</li>
                </ul>
                <div className="boundary-stage-foot">
                  <span className="badge badge--info">NO PII · NO MATH</span>
                </div>
              </article>

              <div className="boundary-gate" aria-label="Policy Gate">
                <span className="boundary-gate-label">POLICY GATE</span>
                <p className="boundary-gate-desc">
                  Validates schema, checks workflow rules, and re-binds local IDs
                </p>
                <span className="boundary-gate-flow" aria-hidden="true">
                  Checked proposal -&gt;
                </span>
              </div>

              <article className="boundary-stage boundary-stage--core">
                <span className="eyebrow">3. HUMAN GATE &amp; RECEIPT</span>
                <h3 className="boundary-stage-title">Code computes, Human Gate signs, receipt proves</h3>
                <ul className="boundary-bullets">
                  <li>Whole-cent code computes the amount and balanced entry</li>
                  <li>Human Gate: named reviewer approves or rejects with the cited clause on screen</li>
                  <li>Writes an append-only ledger entry and SHA-256 hash-chained receipt</li>
                </ul>
                <div className="boundary-stage-foot">
                  <span className="badge badge--ok">TAMPER-EVIDENT</span>
                </div>
              </article>
            </div>
          </section>

          <section className="card card--elevated">
            <div className="card-header">
              <h2 className="section-heading">Idempotent write-back, retries, and regulatory mapping</h2>
            </div>

            <div className="trust-prose">
              <p>
                Every signed-off proposal carries an idempotency key (
                <code className="inline-code">proposal:&lt;id&gt;</code>) and checks the target record&apos;s{' '}
                <code className="inline-code">SyncToken</code> before writing a QuickBooks{' '}
                <code className="inline-code">CreditMemo</code>,{' '}
                <code className="inline-code">JournalEntry</code>, or{' '}
                <code className="inline-code">RefundReceipt</code>. Re-clicking approve or replaying a
                delivery returns the existing posting and receipt ID rather than posting twice.
              </p>
              <p>
                Outbound syncs retry transient HTTP 429 and 5xx errors with bounded exponential
                backoff and jitter, moving persistent failures to a dead-letter queue after five attempts
                without altering the committed ledger. Inbound HubSpot webhooks require HMAC-SHA256
                verification and a five-minute replay window before queuing a workflow. Policy Gate
                checks, named Human Gate sign-off, pinned model/prompt/calculator versions, and offline
                receipt verification (ledgerlens verify) map to SEC Division of Examinations
                advisory-fee risk alerts and federal model-risk governance guidance such as SR 26-2.
              </p>
            </div>
          </section>

          <section className="card card--elevated">
            <div className="card-header">
              <h2 className="section-heading">Connected integrations (illustrative sandbox)</h2>
              <span className="badge badge--neutral">SEEDED SANDBOX</span>
            </div>

            <div className="integration-grid">
              {status.syncs.map((sync) => (
                <article className="integration-card" key={sync.name}>
                  <div className="integration-card-head">
                    <h3 className="integration-card-title">{sync.name}</h3>
                    <span className="badge badge--neutral">SANDBOX</span>
                  </div>
                  <p className="integration-card-desc">{sync.label}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="card card--elevated">
            <div className="card-header">
              <h2 className="section-heading">Known limits</h2>
            </div>

            <ul className="limit-list">
              {KNOWN_LIMITS.map((item) => (
                <li className="limit-item" key={item.heading}>
                  <span className="limit-marker" aria-hidden="true">
                    <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                      <circle cx="6" cy="6" r="2.2" fill="currentColor" />
                    </svg>
                  </span>
                  <div>
                    <strong>{item.heading}:</strong> {item.detail}
                  </div>
                </li>
              ))}
            </ul>

            <div className="card-footer">
              <Link to="/evals" className="action-link">
                <span>Inspect how the AI part is measured on /evals</span>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M3.5 8h9M9 4.5L12.5 8 9 11.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
