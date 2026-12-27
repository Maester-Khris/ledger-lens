import './WorkflowTag.css';

export type WorkflowTagId = 'wf1' | 'wf2' | 'wf3';

/** Shared names so every screen labels a workflow the same way. */
export const WORKFLOW_LABELS: Record<WorkflowTagId, string> = {
  wf1: 'Fee-schedule correction',
  wf2: 'Prepaid-fee refund',
  wf3: 'Household rebate',
};

/** One colour and one short code per workflow. Use `full` to append the workflow name. */
export function WorkflowTag({ id, full = false }: { id: WorkflowTagId; full?: boolean }) {
  return (
    <span className={`wf-tag wf-tag--${id}`} data-workflow={id}>
      <span className="wf-tag__dot" aria-hidden="true" />
      <span className="wf-tag__code">{id.toUpperCase()}</span>
      {full ? <span className="wf-tag__name">{WORKFLOW_LABELS[id]}</span> : null}
    </span>
  );
}
