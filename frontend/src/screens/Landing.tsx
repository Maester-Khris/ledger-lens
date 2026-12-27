import { Link } from 'react-router';
import { BrandMark } from '../components/BrandMark';
import { IntegrationsStrip, WorkflowsBand } from './LandingWorkflows';
import './Landing.css';

const REPO_URL = 'https://github.com/Maester-Khris/ledger-lens';
// The reports are on preview and not yet on main; switch to main after the next release.
const REPORTS_URL = `${REPO_URL}/tree/preview/backend/reports`;

const LOOP = ['Proposal', 'Recompute', 'Policy gate', 'Sign-off', 'Receipt', 'Verify'];

const CORE_FEATURES = [
  {
    eyebrow: 'The governance layer',
    title: 'Proposal to verified receipt',
    body: 'The AI proposes, code recomputes in whole cents, a policy gate checks it, a person signs with the evidence on screen, and the receipt is chained and verified.',
  },
  {
    eyebrow: 'Change control',
    title: 'Changes are compared first',
    body: 'Each workflow pins model, prompt and calculator versions, and shadow-runs a candidate against live before it is promoted.',
  },
  {
    eyebrow: 'Examiner export',
    title: 'Check it without trusting us',
    body: 'An export bundle carries the receipts and the verifier, so `ledgerlens verify` can check it offline.',
  },
];

/** The governance loop as one strip. */
function GovernanceLoop() {
  return (
    <div className="lp-loop" aria-label="The governance loop">
      <ol className="lp-loop-steps">
        {LOOP.map((step, i) => (
          <li key={step} className="lp-loop-step">
            <span className="lp-loop-num">{i + 1}</span>
            <span className="lp-loop-name">{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

const GUARANTEES = [
  { label: 'The AI only proposes', text: 'Every amount comes from tested calculators in whole cents. The model proposes terms; code computes the amount.' },
  { label: 'Every number cites a clause', text: 'An answer or proposal cites the page and paragraph that support it, and flags what it cannot confirm for review.' },
  { label: 'A person signs before posting', text: 'Nothing reaches the ledger until a reviewer signs off with the evidence on screen. A mistake is undone with a reversal, never an edit.' },
  { label: 'The record proves itself', text: 'Each decision writes a receipt chained to the one before it. Change one value and ledgerlens verify names the broken record.' },
];

// tone: 'ok' is a clean result, 'warn' one that is not perfect on every run. Every figure is labelled by the dataset it came from.
const PROOF: { claim: string; measured: string; tone: 'ok' | 'warn'; dataset: string; source: string; date: string }[] = [
  {
    claim: 'Duplicate postings under 500 concurrent requests',
    measured: '0 of 500',
    tone: 'ok',
    dataset: 'Load test',
    source: 'reports/concurrency.json',
    date: '2026-09-23',
  },
  {
    claim: 'Answerable questions answered with a citation and the right numbers',
    measured: '28 of 28 with a citation, 26 of 28 with the right numbers',
    tone: 'warn',
    dataset: 'Golden set, 49 questions',
    source: 'reports/eval-820a555c46c3-01730acc.json',
    date: '2026-10-23',
  },
  {
    claim: 'Unanswerable questions refused or sent back for clarification',
    measured: '21 of 21',
    tone: 'ok',
    dataset: 'Golden set, 49 questions',
    source: 'reports/eval-820a555c46c3-01730acc.json',
    date: '2026-10-23',
  },
  {
    claim: 'Answers correct across the whole corpus',
    measured: '79.4% (95% interval 72.8 to 84.8%), 175 answerable cases',
    tone: 'warn',
    dataset: 'Full corpus, 102 contracts, 277 cases',
    source: 'reports/eval-final/2026-10-23-chat-eval/report.json',
    date: '2026-10-23',
  },
  {
    claim: 'Unanswerable questions refused across the corpus',
    measured: '80.3% (70.0 to 87.7%), 76 cases; false premises 55.0% (34.2 to 74.2%), 20 cases',
    tone: 'warn',
    dataset: 'Full corpus, 102 contracts, 277 cases',
    source: 'reports/eval-final/2026-10-23-chat-eval/report.json',
    date: '2026-10-23',
  },
  {
    claim: 'The passage that holds the answer reached the model',
    measured: '83.4% (77.2 to 88.2%), 175 cases',
    tone: 'warn',
    dataset: 'Full corpus, 102 contracts, 277 cases',
    source: 'reports/eval-final/2026-10-23-chat-eval/report.json',
    date: '2026-10-23',
  },
];

const DATA_HANDLING = [
  'Names, emails, phone and account numbers are replaced with tokens before any text reaches a model.',
  'The model never supplies an amount: tools take document ids and code computes every amount in whole cents.',
  'Every AI action is logged with its tool, model, prompt version, calculator version, inputs and approver.',
  'The ledger is append-only and every posting balances.',
  'Parsing and tokenization run locally, with Docling and Presidio.',
  'Search vectors are stored in Pinecone (AWS us-east-1).',
  'Answers and extraction use OpenAI GPT-4.1, pinned to a dated snapshot.',
  'Search embeddings use OpenAI text-embedding-3-small.',
];

const LIMITS = [
  'One demo tenant, one reviewer seat. Not for sale; nothing here is processed live.',
  'Workflow comparisons run against the seeded billing schedule in effect, not against live invoices.',
  'An agreement layout the system has not seen is flagged for manual review, not guessed.',
  'Agreements are synthetic or public EDGAR filings. There is no client data.',
  'Guests are identified for attribution, not authenticated.',
  'In the public demo, approvals are checked by the ledger but not recorded.',
];

const PUBLIC_CARDS = [
  { to: '/evals', title: 'Evals', figure: '79.4% / 55.0%', text: 'How the AI part is measured, by dataset. The weak numbers stay in, each with a dated fix.' },
  { to: '/trust', title: 'Trust', figure: 'No raw PII', text: 'Tokenised PII boundary, policy and human gates, idempotent write-backs, and known limits.' },
];

/** Links to the public transparency pages without importing the stub store. */
function PublicPages() {
  return (
    <section className="proof-strip-wrap" aria-label="Public pages">
      <div className="pub-container">
        <div className="proof-grid lp-proof-grid">
          {PUBLIC_CARDS.map((c) => (
            <Link key={c.to} to={c.to} className="proof-card">
              <div className="proof-card-top">
                <span className="eyebrow">{c.title}</span>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4.5 11.5l7-7M6 4.5h5.5V10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="proof-card-value">{c.figure}</div>
              <p className="proof-card-desc">{c.text}</p>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Landing() {
  return (
    <>
      <header className="pub-header pub-header--dark">
        <div className="pub-header-inner">
          <Link to="/" className="brand">
            <BrandMark />
            <span>LedgerLens</span>
          </Link>

          <nav className="pub-nav" aria-label="Pages">
            <a href="#core-features" className="pub-nav-link">Core features</a>
            <a href="#how-it-works" className="pub-nav-link">Workflows</a>
            <Link to="/evals" className="pub-nav-link">Evals</Link>
            <Link to="/trust" className="pub-nav-link">Trust</Link>
            <Link to="/status" className="pub-nav-link">Status</Link>
            <Link to="/changelog" className="pub-nav-link">Changelog</Link>
          </nav>

          <Link to="/dashboard" className="btn btn-on-dark btn-sm">
            Open the demo
          </Link>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="pub-container">
            <div className="lp-hero">
              <div className="lp-hero-copy">
                <div className="hero-eyebrow">
                  <span className="status-dot-live" aria-hidden="true" />
                  <span>GOVERNED AI FOR FINANCIAL ACTIONS, PROVEN ON ADVISORY-FEE BILLING</span>
                </div>
                <h1 className="display-h1 hero-title">Governed AI for actions that move money.</h1>
                <p className="hero-lead">
                  The AI proposes, code computes in whole cents, a person signs with the evidence on screen, and every
                  decision leaves a receipt anyone can replay and verify. Proven on US advisory-fee workflows.
                </p>
                <blockquote className="hero-quote">
                  I can&rsquo;t make an LLM deterministic, so I made it recorded.
                </blockquote>
                <div className="hero-actions">
                  <Link to="/dashboard" className="btn btn-on-dark btn-lg">
                    Open the demo
                  </Link>
                  <Link to="/chat" className="btn btn-ghost-dark btn-lg">
                    Ask a contract
                  </Link>
                </div>
              </div>

              <GovernanceLoop />
            </div>
          </div>
        </section>

        <PublicPages />

        <section className="pub-section" id="core-features" aria-label="Core features">
          <div className="pub-container">
            <div className="pub-section-head">
              <div>
                <div className="eyebrow lp-eyebrow">Core features</div>
                <h2 className="display-h2">The governance layer</h2>
              </div>
              <p className="pub-section-head-copy">What every workflow gets, whatever it moves.</p>
            </div>
            <div className="lp-core-grid">
              {CORE_FEATURES.map((f) => (
                <article key={f.title} className="constraint-card lp-core-card">
                  <div>
                    <span className="eyebrow">{f.eyebrow}</span>
                    <h3 className="constraint-title lp-core-title">{f.title}</h3>
                    <p className="constraint-body">{f.body}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <WorkflowsBand />

        <IntegrationsStrip />

        <section className="pub-section" id="guarantees">
          <div className="pub-container">
            <div className="pub-section-head">
              <div>
                <div className="eyebrow" style={{ marginBottom: 8 }}>Governance rules</div>
                <h2 className="display-h2">What it will not do</h2>
              </div>
              <p className="pub-section-head-copy">
                LedgerLens is built for governed review, not autopilot. These controls are enforced in code, not in the prompt.
              </p>
            </div>

            <div className="constraints-grid">
              {GUARANTEES.map((item) => (
                <article key={item.label} className="constraint-card">
                  <span className="constraint-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                      <path d="M3.5 8.2l2.8 2.8L12.5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <div>
                    <h3 className="constraint-title">{item.label.toUpperCase()}</h3>
                    <p className="constraint-body">{item.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="pub-section" id="proof">
          <div className="pub-container">
            <div className="pub-section-head">
              <div>
                <div className="eyebrow" style={{ marginBottom: 8 }}>How the AI part is measured</div>
                <h2 className="display-h2">Measured, by dataset</h2>
              </div>
              <p className="pub-section-head-copy">
                Two evaluation sets give two different figures. Each row names its dataset, and the weak numbers stay in.
                Each result is copied from a report in the repository, so you can check it. The full write-up is on the{' '}
                <Link to="/evals" className="text-link">evals page</Link>.
              </p>
            </div>

            <div className="card card--elevated">
              <div className="table-wrap">
                {/* Uses td rather than tbody th so .data-table--responsive mobile stacking rules apply cleanly. */}
                <table className="data-table data-table--responsive">
                  <thead>
                    <tr>
                      <th scope="col">Claim</th>
                      <th scope="col">Measured</th>
                      <th scope="col">Dataset</th>
                      <th scope="col">Source</th>
                      <th scope="col" className="col-num">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {PROOF.map((row) => (
                      <tr key={row.claim}>
                        <td>{row.claim}</td>
                        <td>
                          <span className="measured-pill">
                            <span className={`measured-dot measured-dot--${row.tone}`} aria-hidden="true" />
                            <span>{row.measured}</span>
                          </span>
                        </td>
                        <td>{row.dataset}</td>
                        <td className="col-ts">{row.source}</td>
                        <td className="col-ts col-num">{row.date}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        <section className="pub-section" id="limits">
          <div className="pub-container">
            <div className="pub-section-head">
              <div>
                <div className="eyebrow" style={{ marginBottom: 8 }}>Data handling and limits</div>
                <h2 className="display-h2">Before you rely on it</h2>
              </div>
            </div>

            <div className="spec-sheet">
              <div className="spec-cols">
                <div>
                  <h3 className="spec-col-title">How data is handled</h3>
                  <ul className="spec-list">
                    {DATA_HANDLING.map((line) => (
                      <li key={line}>
                        <span className="spec-bullet spec-bullet--ok" aria-hidden="true">
                          <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                            <path d="M2.5 6.2l2.2 2.2 4.8-4.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h3 className="spec-col-title">What to know</h3>
                  <ul className="spec-list">
                    {LIMITS.map((line) => (
                      <li key={line}>
                        <span className="spec-bullet spec-bullet--muted" aria-hidden="true">
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
                            <circle cx="6" cy="6" r="2.2" fill="currentColor" />
                          </svg>
                        </span>
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="callout">
                The decision log records the tool, model, prompt version, inputs and approver for every AI action, in line with the transparency and accountability themes of CSA Staff Notice 11-348 on AI in capital markets. This demo has not been assessed for compliance with any regulation. See the <Link to="/trust" className="text-link">trust page</Link> for the controls, boundary and limits.
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="pub-footer">
        <div className="pub-footer-assurance">
          Whole-cent integer arithmetic · SHA-256 hash-chained receipts · double-entry ledger · ledgerlens verify
        </div>
        <div className="pub-footer-inner">
          <div>
            <Link to="/" className="brand">
              <BrandMark variant="light" />
              <span>LedgerLens</span>
            </Link>
            <p className="pub-footer-tagline">
              Governed AI for financial actions, proven on advisory-fee billing. The AI proposes, code computes, a person signs, the record proves itself.
            </p>
          </div>

          <div className="pub-footer-links">
            <a href={REPO_URL} target="_blank" rel="noreferrer">Source on GitHub</a>
            <a href={REPORTS_URL} target="_blank" rel="noreferrer">Evaluation reports</a>
            <Link to="/status">Status</Link>
            <Link to="/trust">Trust</Link>
            <Link to="/evals">Evals</Link>
            <Link to="/changelog">Changelog</Link>
            <Link to="/review" className="action-link">Walk one decision end to end →</Link>
          </div>
        </div>
      </footer>
    </>
  );
}
