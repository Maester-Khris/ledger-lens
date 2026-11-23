import type { WorkflowId } from '../types';

/** Per-workflow extras shown on Workflows. Illustrative, seeded: nothing here runs live. */
export interface WorkflowExtra {
  workflowId: WorkflowId;
  /** The real event source behind the trigger. */
  eventSource: { system: string; event: string; sandbox: boolean };
  /** Maker-checker: the proposer and the sign-off role are never the same person. */
  makerChecker: { maker: string; checker: string; dualControl: boolean; dualControlNote: string };
}

export const WORKFLOW_EXTRAS: Record<WorkflowId, WorkflowExtra> = {
  wf1: {
    workflowId: 'wf1',
    eventSource: { system: 'Scheduler and contract upload', event: 'Quarterly pre-bill audit or new contract uploaded', sandbox: false },
    makerChecker: {
      maker: 'The AI proposes; code computes',
      checker: 'Billing Controller signs off',
      dualControl: false,
      dualControlNote: 'Single sign-off by a person other than the one who started the run.',
    },
  },
  wf2: {
    workflowId: 'wf2',
    eventSource: { system: 'HubSpot Sandbox', event: 'deal.propertyChange to closed-lost', sandbox: true },
    makerChecker: {
      maker: 'The AI proposes; code computes',
      checker: 'Chief Compliance Officer or Finance Lead signs off',
      dualControl: false,
      dualControlNote: 'Single sign-off by a person other than the initiator.',
    },
  },
  wf3: {
    workflowId: 'wf3',
    eventSource: { system: 'HubSpot Sandbox', event: 'Household association change, or quarterly breakpoint check', sandbox: true },
    makerChecker: {
      maker: 'The AI proposes; code computes',
      checker: 'Compliance Officer signs off',
      dualControl: true,
      dualControlNote: 'Dual control: a second approver signs above the threshold.',
    },
  },
};
