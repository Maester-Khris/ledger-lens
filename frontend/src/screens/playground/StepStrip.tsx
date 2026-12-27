import type { ScenarioStep } from './types';

interface Props {
  steps: ScenarioStep[];
  index: number;
  blocked: boolean;
  onIndex: (i: number) => void;
}

const KIND_LABEL: Record<ScenarioStep['kind'], string> = {
  event: 'Event', data: 'Data', document: 'Document', recompute: 'Recompute',
  gate: 'Policy gate', signoff: 'Sign-off', writeback: 'Write-back', receipt: 'Receipt',
};

/** The eight-step stepper plus Back and Next. Steps after the current one are not clickable: the run is walked in order. */
export function StepStrip({ steps, index, blocked, onIndex }: Props) {
  const last = index >= steps.length - 1;
  const stopped = blocked && steps[index]?.kind === 'gate';
  return (
    <div className="pg-strip">
      <ol className="pg-stepper" aria-label="Steps of a governed decision">
        {steps.map((s, i) => {
          const state = i < index ? 'done' : i === index ? 'current' : 'todo';
          return (
            <li key={s.id} className={`pg-step pg-step--${state}`} aria-current={i === index ? 'step' : undefined}>
              <button type="button" className="pg-step__btn" disabled={i > index} onClick={() => onIndex(i)}>
                <span className="pg-step__dot">{i < index ? '✓' : i + 1}</span>
                <span className="pg-step__label">{KIND_LABEL[s.kind]}</span>
              </button>
            </li>
          );
        })}
        {blocked ? (
          <li key="stopped" className={`pg-step pg-step--stop${stopped ? ' pg-step--current' : ''}`}>
            <span className="pg-step__btn"><span className="pg-step__dot">!</span><span className="pg-step__label">Run ends</span></span>
          </li>
        ) : null}
      </ol>
      <div className="pg-strip__nav">
        <button type="button" className="btn btn-secondary" data-testid="step-back" onClick={() => onIndex(index - 1)} disabled={index === 0}>
          Back
        </button>
        <span className="pg-strip__count">Step {index + 1} of {steps.length}{blocked ? ' shown, run stops at the gate' : ''}</span>
        <button type="button" className="btn btn-primary" data-testid="step-next" onClick={() => onIndex(index + 1)} disabled={last || stopped}>
          Next
        </button>
      </div>
    </div>
  );
}
