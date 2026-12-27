import { Link } from 'react-router';
import { WorkflowTag } from '../../components/WorkflowTag';
import './WhereItSits.css';

interface GovernanceLayer {
  id: string;
  tag: string;
  title: string;
  scope: string;
  body: string;
  examples: string[];
}

const LAYERS: GovernanceLayer[] = [
  {
    id: 'program',
    tag: 'LAYER 1 · PROGRAM',
    title: 'Program governance and model risk',
    scope: 'Owns the program',
    body: 'Sets firm-wide obligations, written policies, and annual control sampling under model risk guidance such as SR 11-7 and SR 26-2.',
    examples: ['LogicGate', 'VComply'],
  },
  {
    id: 'inventory',
    tag: 'LAYER 2 · INVENTORY',
    title: 'Inventory and use-case approval platforms',
    scope: 'Owns the AI inventory',
    body: 'Tracks every AI use case, runs risk assessments, manages approval gates, and maps controls to frameworks such as the EU AI Act, NIST AI RMF, and ISO 42001.',
    examples: ['Credo AI', 'OneTrust', 'watsonx.governance', 'Mitratech Alyne'],
  },
  {
    id: 'runtime',
    tag: 'LAYER 3 · RUNTIME',
    title: 'Runtime and agent governance tools',
    scope: 'Enforces runtime actions',
    body: 'Controls what an agent may do at execution time: agent identity, tool permissions, decision policies, and generic human-approval gates.',
    examples: ['Speakeasy', 'TrueFoundry', 'Fiddler', 'Arthur', 'GoRules'],
  },
];

const OVERLAPS = [
  {
    id: 'gorules',
    heading: 'Decision-table engines (GoRules)',
    detail:
      'Deterministic approve, escalate, or block decision tables, versioned policy audit trails, and historical decision replay.',
  },
  {
    id: 'program-gov',
    heading: 'Program governance platforms',
    detail:
      'Model and prompt registry, change-driven revalidation before promotion, human-in-the-loop gates, and audit logs.',
  },
  {
    id: 'runtime-gov',
    heading: 'Runtime governance tools',
    detail:
      'Policy enforcement at the decision point, human approval routing, and runtime audit trails.',
  },
];

const DISTINCTIVE_POINTS = [
  {
    num: '01',
    title: 'Complete vertical money workflow',
    detail:
      'Owns the full path from unstructured PDF clause to whole-cent calculator, balanced double-entry ledger, and refund or credit memo write-back. Horizontal tools stop at a boolean decision.',
  },
  {
    num: '02',
    title: 'Reviewer assurance as a production control',
    detail:
      'Vigilance canaries run at a configured rate with a catch-rate dashboard, automatic approval throttle when catch rate drops, and exportable statistics for an examiner.',
  },
  {
    num: '03',
    title: 'Receipts with an offline verifier inside the export',
    detail:
      'Every examiner export bundles the receipt chain head alongside ledgerlens verify, so an auditor can validate the record without trusting LedgerLens.',
  },
  {
    num: '04',
    title: 'Change-driven revalidation tied to a real workflow',
    detail:
      'Before a model, prompt, or calculator version is promoted, a shadow run replays historical fee decisions and lists every posting that would flip.',
  },
];

const NOT_CLAIMED = [
  {
    id: 'no-replace',
    heading: 'Not a replacement for horizontal governance tools',
    detail:
      'LedgerLens does not replace program GRC suites, enterprise AI inventories, or agent gateways. It feeds them verifiable receipts, canary metrics, and revalidation reports from one high-risk workflow.',
  },
  {
    id: 'no-prod',
    heading: 'No production data or live accounts',
    detail:
      'Seeded demo data. Nothing here is processed live. All agreements are synthetic US SEC advisory agreements, and HubSpot Sandbox, Plaid Sandbox, and QuickBooks Sandbox illustrate the integration boundary only.',
  },
  {
    id: 'no-cert',
    heading: 'No compliance assessment or legal certification',
    detail:
      'Controls align with concepts in federal model-risk guidance (SR 11-7, SR 26-2) and SEC advisory-fee examination risk alerts, but this prototype has not been audited or certified against any regulation.',
  },
  {
    id: 'not-for-sale',
    heading: 'Static prototype, not a commercial offering',
    detail:
      'There are no live deployments, no real recoveries, and no pricing. Simulated operating figures across this site are illustrative.',
  },
];

export function WhereItSits() {
  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Where it sits</h1>
          <p className="page-subtitle">
            LedgerLens is governed AI for actions that move money. It sits inside one high-risk
            workflow and feeds verifiable evidence up to program and runtime governance platforms
            rather than competing with them. Every client document, proposal and receipt belongs to a
            household; chat and retrieval are limited to the households your role can access.
          </p>
        </div>
        <div className="wis-header-actions">
          <Link to="/playground" className="btn btn-primary">
            Run a governed decision
          </Link>
          <Link to="/engineering" className="btn btn-secondary">
            Engineering write-up
          </Link>
        </div>
      </div>

      <section className="card card--elevated" aria-labelledby="wis-layers-heading">
        <div className="card-header">
          <h2 id="wis-layers-heading" className="section-heading">
            Three layers of governance, and the workflow underneath
          </h2>
          <span className="badge badge--neutral">FEEDER, NOT COMPETITOR</span>
        </div>

        <div className="wis-stack" role="region" aria-label="Governance stack diagram">
          {LAYERS.map((layer) => (
            <article key={layer.id} className="wis-layer">
              <div className="wis-layer-meta">
                <span className="eyebrow eyebrow--muted">{layer.tag}</span>
                <span className="wis-layer-scope">{layer.scope}</span>
              </div>
              <div className="wis-layer-content">
                <h3 className="wis-layer-title">{layer.title}</h3>
                <p className="wis-layer-body">{layer.body}</p>
              </div>
              <div className="wis-layer-examples" aria-label={`Examples of ${layer.title}`}>
                {layer.examples.map((name) => (
                  <span key={name} className="wis-example-chip">
                    {name}
                  </span>
                ))}
              </div>
            </article>
          ))}

          <div className="wis-feeder-bridge" aria-label="Evidence flow into upper governance layers">
            <span className="wis-feeder-arrow" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path
                  d="M8 12.5v-9M4.5 7L8 3.5 11.5 7"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span>
              Emits hash-chained receipts, reviewer canary stats, and shadow-run revalidation
              reports upward to the layers above
            </span>
          </div>

          <article className="wis-layer wis-layer--ledgerlens">
            <div className="wis-layer-meta">
              <span className="eyebrow eyebrow--dark">WHERE LEDGERLENS SITS</span>
              <span className="badge badge--dark">EMBEDDED WORKFLOW</span>
            </div>
            <div className="wis-layer-content">
              <h3 className="wis-layer-title wis-layer-title--dark">
                One governed workflow for actions that move money
              </h3>
              <p className="wis-layer-body wis-layer-body--dark">
                LedgerLens competes with none of the three layers above. It is a domain-specific
                governed workflow that embeds runtime guardrails directly inside a high-risk money
                action — contract-to-ledger fee adjustments and refunds — and produces the
                tamper-evident evidence bundles that enterprise GRC, AI inventory, and runtime
                governance platforms require. It is a feeder and a concrete example, not a rival.
              </p>
              <div className="wis-wf-row" aria-label="Workflows that prove the governance layer">
                <span className="wis-wf-caption">Proven on:</span>
                <WorkflowTag id="wf1" full />
                <WorkflowTag id="wf2" full />
                <WorkflowTag id="wf3" full />
              </div>
            </div>
          </article>
        </div>
      </section>

      <section className="wis-quote-card" aria-label="Governance summary statement">
        <span className="eyebrow">IN ONE SENTENCE</span>
        <blockquote className="wis-quote-text">
          LedgerLens enforces maker-checker separation of duties over contract-driven ledger
          mutations — combining a versioned model and prompt registry, deterministic policy
          enforcement, human-in-the-loop attestation with measured reviewer catch-rate,
          change-driven revalidation, and an exam-ready audit trail with an offline verifier.
        </blockquote>
      </section>

      <section className="grid-2" aria-label="Overlap and distinctive execution">
        <article className="card card--elevated">
          <div className="card-header">
            <h2 className="section-heading">Where it overlaps</h2>
            <span className="badge badge--neutral">HONEST BOUNDARY</span>
          </div>
          <div className="wis-list">
            {OVERLAPS.map((item) => (
              <div key={item.id} className="wis-list-row">
                <h3 className="wis-row-title">{item.heading}</h3>
                <p className="wis-row-body">{item.detail}</p>
              </div>
            ))}
          </div>
        </article>

        <article className="card card--elevated wis-distinct-card">
          <div className="card-header">
            <h2 className="section-heading">What stays distinctive</h2>
            <span className="badge badge--ok">EXECUTION CLAIM, NOT INVENTION</span>
          </div>
          <div className="wis-list">
            {DISTINCTIVE_POINTS.map((point) => (
              <div key={point.num} className="wis-distinct-row">
                <span className="wis-distinct-num" aria-hidden="true">
                  {point.num}
                </span>
                <div>
                  <h3 className="wis-row-title">{point.title}</h3>
                  <p className="wis-row-body">{point.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="card wis-not-claimed" aria-labelledby="wis-not-claimed-heading">
        <div className="card-header">
          <h2 id="wis-not-claimed-heading" className="section-heading">
            What is not claimed
          </h2>
          <span className="badge badge--warn">PROTOTYPE BOUNDARIES</span>
        </div>

        <ul className="limit-list">
          {NOT_CLAIMED.map((item) => (
            <li key={item.id} className="limit-item">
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

        <div className="card-footer wis-card-footer">
          <Link to="/engineering" className="action-link">
            Read the engineering write-up →
          </Link>
          <Link to="/trust" className="action-link">
            Inspect data boundaries and controls on /trust →
          </Link>
        </div>
      </section>
    </>
  );
}
