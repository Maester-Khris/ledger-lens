import { EvidenceCard } from '../../components/shared/EvidenceCard';
import { WorkflowTag } from '../../components/WorkflowTag';
import { usd } from '../../data/recompute';
import {
  evaluateGate,
  GOVERNANCE_POLICY,
  needsDualControl,
  PROPOSAL_GOVERNANCE,
  type GateStatus,
} from '../../data/seed/governance';
import { useStore } from '../../data/store';
import type { Contract, Proposal, Reviewer, Workflow } from '../../data/types';

const STATUS_BADGE: Record<GateStatus, string> = {
  pass: 'badge--ok',
  fail: 'badge--danger',
  wait: 'badge--warn',
};

const STATUS_LABEL: Record<GateStatus, string> = {
  pass: 'Pass',
  fail: 'Fail',
  wait: 'Waiting',
};

interface GovernancePanelProps {
  proposal: Proposal;
  contract: Contract;
  workflow?: Workflow;
  reviewers: Reviewer[];
}

export function GovernancePanel({ proposal, contract, workflow, reviewers }: GovernancePanelProps) {
  const chains = useStore((s) => s.receipts);

  const liveVersion = workflow?.versions.find((v) => v.state === 'live');
  const approverRec =
    reviewers.find((r) => r.id === (proposal.decidedBy ?? 'rev-ines')) ?? reviewers[0];
  const approver = {
    id: approverRec?.id ?? 'unassigned',
    name: approverRec?.name ?? 'Unassigned',
    role: approverRec?.role ?? 'Reviewer',
  };
  const gov = PROPOSAL_GOVERNANCE[proposal.id];
  const checks = evaluateGate(proposal, contract, approver);
  const passCount = checks.filter((c) => c.status === 'pass').length;
  const failCount = checks.filter((c) => c.status === 'fail').length;
  const waitCount = checks.filter((c) => c.status === 'wait').length;
  const dual = needsDualControl(proposal);

  const chain = chains[proposal.workflowId] ?? [];
  const wfCode = proposal.workflowId.toUpperCase();
  const nextSeq = chain.length + 1;
  const nextId = `rcpt-${proposal.workflowId}-${String(nextSeq).padStart(4, '0')}`;
  const written = proposal.receiptId ? chain.find((r) => r.id === proposal.receiptId) : undefined;
  const lastHash = chain.length > 0 ? chain[chain.length - 1].hash : null;
  const isOpen = proposal.status === 'pending' || proposal.status === 'escalated';

  const summaryVariant = failCount > 0 ? 'badge--danger' : waitCount > 0 ? 'badge--warn' : 'badge--ok';

  return (
    <EvidenceCard
      title="Governance"
      testId="governance-panel"
      flush
      aside={
        <span className={`badge ${summaryVariant}`} data-testid="gate-summary">
          {passCount} of {checks.length} checks pass
        </span>
      }
    >
      <div className="evg-section">
        <div className="evg-head">
          <span className="mono-label">Produced by</span>
          <WorkflowTag id={proposal.workflowId} full />
        </div>
        {liveVersion ? (
          <div className="evg-grid" data-testid="governance-versions">
            <div className="evg-cell">
              <span className="mono-label">Model</span>
              <span className="evg-val">{liveVersion.modelId}</span>
            </div>
            <div className="evg-cell">
              <span className="mono-label">Prompt</span>
              <span className="evg-val">{liveVersion.promptVersion}</span>
            </div>
            <div className="evg-cell">
              <span className="mono-label">Calculator</span>
              <span className="evg-val">{liveVersion.calculatorVersion}</span>
            </div>
          </div>
        ) : (
          <p className="evidence-empty">No live version is recorded for this workflow.</p>
        )}
        {liveVersion && (
          <p className="evg-note">
            Workflow version {liveVersion.label}, live since {liveVersion.releasedAt}. The model reads the contract;
            the calculator computes every amount.
          </p>
        )}
      </div>

      <div className="evg-section">
        <div className="evg-head">
          <span className="mono-label">Policy gate</span>
          <span className="evg-note evg-note--inline">
            {failCount} fail, {waitCount} waiting. Limits are illustrative.
          </span>
        </div>
        <ul className="evg-checks" data-testid="gate-checks">
          {checks.map((check) => (
            <li key={check.id} className="evg-check" data-check={check.id} data-status={check.status}>
              <span className={`badge ${STATUS_BADGE[check.status]} evg-check-badge`}>{STATUS_LABEL[check.status]}</span>
              <div className="evg-check-copy">
                <span className="evg-check-label">{check.label}</span>
                <span className="evg-check-detail">{check.detail}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="evg-section">
        <div className="evg-head">
          <span className="mono-label">{proposal.workflowId === 'wf3' ? 'Maker-checker and dual control' : 'Maker-checker'}</span>
        </div>
        <div className="evg-grid" data-testid="maker-checker">
          <div className="evg-cell">
            <span className="mono-label">Initiator (maker)</span>
            <span className="evg-val">{gov?.initiator.name ?? 'Not recorded'}</span>
            <span className="evg-sub">{gov?.initiator.kind === 'person' ? 'Person' : 'System job'}</span>
          </div>
          <div className="evg-cell">
            <span className="mono-label">Approver (checker)</span>
            <span className="evg-val">{approver.name}</span>
            <span className="evg-sub">
              {approver.role}; workflow asks for {workflow?.approverRole ?? 'a named approver'}
            </span>
          </div>
          {proposal.workflowId === 'wf3' && (
            <div className="evg-cell">
              <span className="mono-label">Second approver</span>
              <span className="evg-val">{dual ? 'Required' : 'Not required'}</span>
              <span className="evg-sub">
                {dual
                  ? `Adjustment is above ${usd(GOVERNANCE_POLICY.dualControlAboveCents)}`
                  : `Adjustment is at or below ${usd(GOVERNANCE_POLICY.dualControlAboveCents)}`}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="evg-section evg-receipt" data-testid="governance-receipt-line">
        {isOpen ? (
          <p>
            Approving writes receipt {nextSeq} (<code className="inline-code">{nextId}</code>) in chain {wfCode}.
            {lastHash ? (
              <>
                {' '}
                It links to receipt {chain.length} by hash <code className="inline-code">{lastHash.slice(0, 12)}</code>.
              </>
            ) : null}
          </p>
        ) : proposal.receiptId ? (
          <p>
            Decision written as receipt {written ? written.seq : proposal.receiptId} (
            <code className="inline-code">{proposal.receiptId}</code>) in chain {wfCode}.
          </p>
        ) : (
          <p>This seeded decision has no receipt in chain {wfCode}.</p>
        )}
      </div>
    </EvidenceCard>
  );
}
