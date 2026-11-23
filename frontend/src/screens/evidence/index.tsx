import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { EvidenceCard } from '../../components/shared/EvidenceCard';
import { Money } from '../../components/shared/Money';
import { StatusPill } from '../../components/StatusPill';
import { WorkflowTag } from '../../components/WorkflowTag';
import { daysSinceTermination } from '../../data/seed/governance';
import { usd } from '../../data/recompute';
import { useStore } from '../../data/store';
import type { Contract, Proposal } from '../../data/types';
import type { Tier } from '../../lib/calc';
import { DecisionBar } from './DecisionBar';
import { EventInputs } from './EventInputs';
import { FieldEditor } from './FieldEditor';
import { GovernancePanel } from './GovernancePanel';
import { StateTimeline } from './StateTimeline';
import './Evidence.css';

function findPageForClause(contract: Contract, clauseId: string | null): number {
  if (clauseId) {
    const match = contract.pages.find((pg) => pg.paragraphs.some((p) => p.id === clauseId));
    if (match) return match.number;
  }
  return contract.pages[0]?.number ?? 1;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function confidenceBadgeClass(confidence: number): string {
  if (confidence >= 90) return 'badge--ok';
  if (confidence >= 80) return 'badge--info';
  return 'badge--warn';
}

function InputsDetail({ proposal }: { proposal: Proposal }) {
  const { inputs } = proposal;
  const allocationMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of proposal.recompute.allocation ?? []) m.set(a.accountId, a.cents);
    return m;
  }, [proposal.recompute.allocation]);

  const renderTiers = (label: string, tiers: Tier[]) => (
    <div className="calc-tiers-box">
      <span className="mono-label">{label}</span>
      {tiers.map((t, i) => (
        <div key={i} className="calc-tier-line">
          {t.capCents === null
            ? `Above ${usd(t.floorCents)}`
            : `${usd(t.floorCents)} to ${usd(t.capCents)}`}
          {`: ${t.rateBps} bps (${(t.rateBps / 100).toFixed(2)}%)`}
        </div>
      ))}
    </div>
  );

  switch (inputs.kind) {
    case 'wf1':
      return (
        <>
          <div className="calc-inputs-grid">
            <div className="calc-input-item">
              <span className="mono-label">Billable AUM</span>
              <span className="calc-input-val">
                <Money cents={inputs.aumCents} />
              </span>
              <span className="calc-input-sub">
                Custodian valuation feed (seeded demo) · {formatDate(proposal.createdAt)}
              </span>
            </div>

            <div className="calc-input-item">
              <span className="mono-label">Billed quarterly fee</span>
              <span className="calc-input-val">
                <Money cents={inputs.billedQuarterCents} />
              </span>
              <span className="calc-input-sub">Billing schedule in effect</span>
            </div>

            <div className="calc-input-item">
              <span className="mono-label">Bracket method</span>
              <span className="calc-input-val">{inputs.method}</span>
            </div>

            <div className="calc-input-item">
              <span className="mono-label">Workflow</span>
              <span className="calc-input-val">WF1 · Fee schedule correction</span>
            </div>
          </div>

          {renderTiers('Extracted fee tiers', inputs.tiers)}
        </>
      );

    case 'wf2':
      return (
        <div className="calc-inputs-grid">
          <div className="calc-input-item">
            <span className="mono-label">Prepaid quarterly fee</span>
            <span className="calc-input-val">
              <Money cents={inputs.prepaidCents} />
            </span>
            <span className="calc-input-sub">
              Billed in advance · Q{inputs.quarter} {inputs.year}
            </span>
          </div>

          <div className="calc-input-item">
            <span className="mono-label">Refund processed</span>
            <span className="calc-input-val">
              <Money cents={inputs.billedRefundCents} />
            </span>
            <span className="calc-input-sub">Prior refund calculation</span>
          </div>

          <div className="calc-input-item">
            <span className="mono-label">Days remaining</span>
            <span className="calc-input-val">{inputs.daysRemaining} calendar days</span>
          </div>

          <div className="calc-input-item">
            <span className="mono-label">Termination trigger</span>
            <span className="calc-input-val">HubSpot deal-stage event (seeded demo)</span>
            <span className="calc-input-sub">{formatDate(proposal.createdAt)}</span>
          </div>
        </div>
      );

    case 'wf3':
      return (
        <>
          <div className="calc-inputs-grid">
            <div className="calc-input-item">
              <span className="mono-label">Total billed quarterly fee</span>
              <span className="calc-input-val">
                <Money cents={inputs.billedTotalQuarterCents} />
              </span>
              <span className="calc-input-sub">Sum of separately billed accounts</span>
            </div>

            <div className="calc-input-item">
              <span className="mono-label">Aggregation method</span>
              <span className="calc-input-val">{inputs.method}</span>
            </div>
          </div>

          {renderTiers('Household fee tiers', inputs.tiers)}

          <div className="table-wrap evidence-wf3-accounts">
            <table className="data-table data-table--responsive data-table--labeled">
              <thead>
                <tr>
                  <th>Account</th>
                  <th className="col-num">Billable AUM</th>
                  <th className="col-num">Pro-rata rebate</th>
                </tr>
              </thead>
              <tbody>
                {inputs.accounts.map((acct) => (
                  <tr key={acct.id}>
                    <td data-label="ACCOUNT">
                      <div className="ledger-acct-name">{acct.name}</div>
                      <div className="ledger-acct-id">{acct.id}</div>
                    </td>
                    <td data-label="BILLABLE AUM" className="num col-num">
                      <Money cents={acct.aumCents} />
                    </td>
                    <td data-label="PRO-RATA REBATE" className="num col-num">
                      <Money cents={allocationMap.get(acct.id) ?? 0} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      );
  }
}

export function EvidenceDetail() {
  const { id } = useParams();
  const proposals = useStore((s) => s.proposals);
  const contracts = useStore((s) => s.contracts);
  const workflows = useStore((s) => s.workflows);
  const reviewers = useStore((s) => s.reviewers);

  const proposal = useMemo(
    () => (id ? proposals.find((p) => p.id === id) : undefined),
    [proposals, id],
  );

  const contract = useMemo(
    () => (proposal ? contracts.find((c) => c.id === proposal.contractId) : undefined),
    [contracts, proposal],
  );

  const workflow = useMemo(
    () => (proposal ? workflows.find((w) => w.id === proposal.workflowId) : undefined),
    [workflows, proposal],
  );

  const deciderName = useMemo(() => {
    if (!proposal?.decidedBy) return undefined;
    return reviewers.find((r) => r.id === proposal.decidedBy)?.name ?? proposal.decidedBy;
  }, [reviewers, proposal?.decidedBy]);

  const [selection, setSelection] = useState<{
    proposalId: string;
    page: number;
    clauseId: string | null;
  } | null>(null);

  if (!proposal || !contract) {
    return (
      <div className="card card-body evidence-not-found">
        <h1 className="page-title">{!proposal ? 'Proposal not found' : 'Contract not found'}</h1>
        <p className="page-subtitle">
          {!proposal
            ? `No proposal exists for id "${id ?? ''}". It may have been removed or the URL is incorrect.`
            : `The advisory agreement (${proposal.contractId}) linked to this proposal could not be loaded.`}
        </p>
        <Link to="/review" className="btn btn-primary">
          Back to review queue
        </Link>
      </div>
    );
  }

  const currentProposal = proposal;
  const currentContract = contract;

  const defaultPage = findPageForClause(currentContract, currentProposal.clauseParaId);
  const activePage =
    selection && selection.proposalId === currentProposal.id ? selection.page : defaultPage;
  const activeClauseId =
    selection && selection.proposalId === currentProposal.id ? selection.clauseId : currentProposal.clauseParaId;

  const pageNumbers = currentContract.pages.map((p) => p.number);
  const currentIdx = pageNumbers.indexOf(activePage);
  const activeContractPage = currentContract.pages.find((pg) => pg.number === activePage);
  const unconfirmedFields = currentProposal.fields.filter((f) => f.status === 'needs_review');
  const isOpen = currentProposal.status === 'pending' || currentProposal.status === 'escalated';
  const liveVersion = workflow?.versions.find((v) => v.state === 'live');

  const totalDebit = currentProposal.proposedEntries
    .filter((e) => e.direction === 'debit')
    .reduce((sum, e) => sum + e.cents, 0);
  const totalCredit = currentProposal.proposedEntries
    .filter((e) => e.direction === 'credit')
    .reduce((sum, e) => sum + e.cents, 0);

  function goToPage(pageNumber: number) {
    setSelection({
      proposalId: currentProposal.id,
      page: pageNumber,
      clauseId: activeClauseId,
    });
  }

  function highlightClause(clauseParaId: string, pageHint: number | null) {
    const targetPage =
      pageHint && currentContract.pages.some((p) => p.number === pageHint)
        ? pageHint
        : findPageForClause(currentContract, clauseParaId);
    setSelection({
      proposalId: currentProposal.id,
      page: targetPage,
      clauseId: clauseParaId,
    });
  }

  const isWf2 = proposal.inputs.kind === 'wf2';
  const terminationDays = daysSinceTermination(proposal);

  // Topbar breadcrumb lives in AppShell; fragment root lets .app-content > .screen-root manage spacing.
  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">{proposal.title}</h1>
          <div className="evidence-meta-bar">
            <span className="evidence-client-pill">{proposal.clientName}</span>
            <WorkflowTag id={proposal.workflowId} />
            {workflow && <span className="badge badge--neutral">{workflow.name}</span>}
            {terminationDays !== null && (
              <span className="badge badge--warn" data-testid="termination-days">
                {terminationDays} days since termination
              </span>
            )}
            <span className={`badge ${confidenceBadgeClass(proposal.confidence)}`}>
              {proposal.confidence}% confidence{liveVersion ? ` · ${liveVersion.modelId}` : ''}
            </span>
            <span className="badge badge--neutral">
              {liveVersion
                ? `${liveVersion.promptVersion} · ${liveVersion.calculatorVersion} · SLA ${proposal.slaHours}h`
                : `SLA ${proposal.slaHours}h`}
            </span>
          </div>
        </div>
      </div>

      <div className="evidence-layout">
        <section className="evidence-doc-col">
          <div className="card card--elevated">
            <div className="doc-toolbar">
              <div>
                <h2 className="doc-title">{contract.title}</h2>
                <p className="doc-subtitle">
                  {contract.advisor} · Effective {formatDate(contract.effectiveDate)}
                </p>
              </div>

              {contract.pages.length > 1 && (
                <div className="doc-pager" role="navigation" aria-label="Contract pages">
                  <button
                    type="button"
                    className="pager-btn"
                    onClick={() => goToPage(pageNumbers[currentIdx - 1])}
                    disabled={currentIdx <= 0}
                    aria-label="Previous contract page"
                  >
                    Prev
                  </button>
                  {pageNumbers.map((num) => (
                    <button
                      key={num}
                      type="button"
                      className={`pager-btn${num === activePage ? ' is-active' : ''}`}
                      onClick={() => goToPage(num)}
                      aria-current={num === activePage ? 'page' : undefined}
                    >
                      p.{num}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="pager-btn"
                    onClick={() => goToPage(pageNumbers[currentIdx + 1])}
                    disabled={currentIdx < 0 || currentIdx >= pageNumbers.length - 1}
                    aria-label="Next contract page"
                  >
                    Next
                  </button>
                  {(activePage !== defaultPage || activeClauseId !== proposal.clauseParaId) && (
                    <button
                      type="button"
                      className="clause-anchor-btn evidence-pager-cite"
                      onClick={() => highlightClause(proposal.clauseParaId, defaultPage)}
                    >
                      Cited clause (p.{defaultPage})
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="doc-sheet-wrap">
              {activeContractPage ? (
                <article
                  className="doc-sheet"
                  data-testid="contract-page"
                  aria-label={`${contract.title}, page ${activePage}`}
                >
                  <div className="doc-folio">
                    <span>{contract.advisor}</span>
                    <span>
                      Page {activePage} of {contract.pages.length}
                    </span>
                  </div>

                  {activeContractPage.paragraphs.map((para) => {
                    const marked = activeClauseId === para.id;
                    return (
                      <div
                        key={para.id}
                        id={para.id}
                        className={`doc-clause${marked ? ' doc-clause--grounded' : ''}`}
                        data-highlight={marked ? 'true' : undefined}
                      >
                        {para.heading && <h3 className="doc-clause-heading">{para.heading}</h3>}
                        <p className="doc-clause-text">{para.text}</p>
                      </div>
                    );
                  })}
                </article>
              ) : (
                <div className="doc-sheet" data-testid="contract-page">
                  Page {activePage} not found
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="evidence-work-col">
          <section className="recompute-strip" aria-label="Proposal calculation">
            <article className="recompute-tile">
              <span className="mono-label">
                {isWf2 ? 'Expected refund' : 'Expected fee'}
              </span>
              <div className="recompute-amount">
                <Money cents={proposal.recompute.expectedCents} />
              </div>
              <span className="recompute-sub">
                {liveVersion ? `Computed in code (${liveVersion.calculatorVersion})` : 'Computed in code'}
              </span>
            </article>

            <article className="recompute-tile">
              <span className="mono-label">
                {isWf2 ? 'Refund processed' : 'Billed amount'}
              </span>
              <div className="recompute-amount">
                <Money cents={proposal.recompute.billedCents} />
              </div>
              <span className="recompute-sub">Schedule in effect</span>
            </article>

            <article className="recompute-tile recompute-tile--variance">
              <span className="mono-label">Proposed adjustment</span>
              <div className="recompute-amount" data-testid="variance">
                <Money cents={proposal.recompute.varianceCents} />
              </div>
              <span className="recompute-sub">
                {proposal.recompute.varianceCents > 0
                  ? isWf2
                    ? 'Additional refund due'
                    : 'Overcharge credit'
                  : 'No adjustment due'}
              </span>
            </article>
          </section>

          <DecisionBar
            key={proposal.id}
            proposal={proposal}
            workflow={workflow}
            deciderName={deciderName}
          />

          <GovernancePanel
            key={`gov-${proposal.id}`}
            proposal={proposal}
            contract={contract}
            workflow={workflow}
            reviewers={reviewers}
          />

          <StateTimeline key={`tl-${proposal.id}`} proposal={proposal} workflow={workflow} />

          <EvidenceCard
            title="Unconfirmed fields — check before sign-off"
            className={unconfirmedFields.length > 0 ? 'unconfirmed-card' : undefined}
            flush
            aside={
              <StatusPill variant={unconfirmedFields.length > 0 ? 'warning' : 'success'}>
                {unconfirmedFields.length} pending
              </StatusPill>
            }
          >
            {unconfirmedFields.length === 0 ? (
              <div className="card-body">
                <p className="evidence-empty">All extracted fields are confirmed or corrected.</p>
              </div>
            ) : (
              <div className="evidence-unconfirmed-list">
                {unconfirmedFields.map((field) => {
                  const clauseId = field.clauseParaId;
                  return (
                    <div key={field.path} className="unconfirmed-row">
                      <div>
                        <div className="unconfirmed-title">{field.label}</div>
                        <div className="unconfirmed-sub">
                          {field.valueText} · {field.confidence}% confidence
                        </div>
                      </div>
                      {clauseId && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => highlightClause(clauseId, field.contractPage)}
                        >
                          Inspect clause
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </EvidenceCard>

          <FieldEditor
            key={proposal.id}
            proposalId={proposal.id}
            fields={proposal.fields}
            disabled={!isOpen}
            activeClauseId={activeClauseId}
            onHighlightClause={highlightClause}
          />

          <EvidenceCard title="Calculation inputs" flush>
            <InputsDetail proposal={proposal} />
          </EvidenceCard>

          <EventInputs key={`ev-${proposal.id}`} proposal={proposal} />

          <section className="trace-console">
            <div className="trace-console-head">
              <h2 className="trace-console-title">Code recompute trace</h2>
              <span className="badge badge--dark">
                {liveVersion?.calculatorVersion ?? 'calc-1.0.0'}
              </span>
            </div>
            <ol className="trace-list" data-testid="recompute-trace">
              {proposal.recompute.trace.map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ol>
          </section>

          <EvidenceCard
            title="Proposed ledger entries"
            flush
            aside={
              proposal.proposedEntries.length === 0 ? (
                <span className="badge badge--neutral">No entry</span>
              ) : (
                <span className="badge badge--ok badge--pill">
                  <span className="badge-dot" aria-hidden="true" />
                  <span>Balanced</span>
                </span>
              )
            }
          >
            {proposal.proposedEntries.length === 0 ? (
              <div className="card-body">
                <p className="evidence-empty">No ledger entry required while proposed adjustment is $0.00.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table data-table--responsive data-table--labeled">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Side</th>
                      <th className="col-num">Debit</th>
                      <th className="col-num">Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {proposal.proposedEntries.map((entry, idx) => (
                      <tr key={`${entry.accountId}-${idx}`}>
                        <td data-label="ACCOUNT">
                          <div className="ledger-acct-name">{entry.accountName}</div>
                          <div className="ledger-acct-id">{entry.accountId}</div>
                        </td>
                        <td data-label="SIDE">
                          <span className="badge badge--neutral">{entry.direction}</span>
                        </td>
                        <td data-label="DEBIT" className="num col-num">
                          {entry.direction === 'debit' ? <Money cents={entry.cents} /> : '—'}
                        </td>
                        <td data-label="CREDIT" className="num col-num">
                          {entry.direction === 'credit' ? <Money cents={entry.cents} /> : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>Total</td>
                      <td data-label="DEBIT" className="num col-num">
                        <Money cents={totalDebit} />
                      </td>
                      <td data-label="CREDIT" className="num col-num">
                        <Money cents={totalCredit} />
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </EvidenceCard>
        </div>
      </div>
    </>
  );
}
