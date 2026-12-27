import { EvidenceCard } from '../../components/shared/EvidenceCard';
import { buildTimeline, daysSinceTermination, PROPOSAL_GOVERNANCE, type TimelineStatus } from '../../data/seed/governance';
import type { Proposal, Workflow } from '../../data/types';
import { formatUtc } from '../../lib/time';

const STATUS_LABEL: Record<TimelineStatus, string> = {
  done: 'Done',
  current: 'Now',
  upcoming: 'Upcoming',
  blocked: 'Stopped',
};

export function StateTimeline({ proposal, workflow }: { proposal: Proposal; workflow?: Workflow }) {
  const steps = buildTimeline(proposal, workflow);
  const clockDays = daysSinceTermination(proposal);
  const effective = PROPOSAL_GOVERNANCE[proposal.id]?.crmEvent?.effectiveDate;

  return (
    <EvidenceCard
      title="Proposal timeline"
      testId="state-timeline"
      aside={
        clockDays !== null ? (
          <span className="badge badge--warn" data-testid="termination-clock">
            {clockDays} days since termination
          </span>
        ) : undefined
      }
    >
      {clockDays !== null && effective && (
        <p className="evg-note evg-clock-note">
          Termination took effect {effective}. The clock runs to{' '}
          {proposal.decidedAt ? 'the decision' : 'the seeded demo date, 2026-11-20'}.
        </p>
      )}
      <ol className="evg-timeline">
        {steps.map((step) => (
          <li key={step.key} className={`evg-step evg-step--${step.status}`} aria-current={step.status === 'current' ? 'step' : undefined}>
            <span className="evg-step-dot" aria-hidden="true" />
            <div className="evg-step-copy">
              <span className="evg-step-label">{step.label}</span>
              <span className="evg-step-meta">
                {step.at ? formatUtc(step.at) : step.note === 'Not reached' ? 'Not reached' : 'Not reached yet'}
                {step.note && step.note !== 'Not reached' ? ` · ${step.note}` : ''}
              </span>
            </div>
            <span className="evg-step-state">{STATUS_LABEL[step.status]}</span>
          </li>
        ))}
      </ol>
    </EvidenceCard>
  );
}
