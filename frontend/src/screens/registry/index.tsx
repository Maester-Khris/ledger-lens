import { useMemo } from 'react';
import { Link } from 'react-router';
import { WorkflowTag, type WorkflowTagId } from '../../components/WorkflowTag';
import { PROMOTION_RULE, REGISTRY_ENTRIES, type RegistryEntry } from '../../data/seed/registry';
import { useStore } from '../../data/store';
import type { Workflow } from '../../data/types';
import './Registry.css';

type RegState = 'in production' | 'candidate' | 'retired';

const STATE_BADGE: Record<RegState, string> = {
  'in production': 'badge--ok',
  candidate: 'badge--info',
  retired: 'badge--neutral',
};

interface Usage {
  workflowId: WorkflowTagId;
  versionLabel: string;
  versionState: 'live' | 'candidate' | 'retired';
  shadow?: { replayed: number; wouldFlip: number };
}

function fieldFor(kind: RegistryEntry['kind']): 'modelId' | 'promptVersion' | 'calculatorVersion' {
  if (kind === 'Model') return 'modelId';
  if (kind === 'Prompt') return 'promptVersion';
  return 'calculatorVersion';
}

function usageOf(entry: RegistryEntry, workflows: Workflow[]): Usage[] {
  const field = fieldFor(entry.kind);
  const out: Usage[] = [];
  for (const wf of workflows) {
    for (const v of wf.versions) {
      if (v[field] !== entry.name) continue;
      out.push({
        workflowId: wf.id as WorkflowTagId,
        versionLabel: v.label,
        versionState: v.state,
        shadow: v.shadowDiff ? { replayed: v.shadowDiff.replayed, wouldFlip: v.shadowDiff.wouldFlip } : undefined,
      });
    }
  }
  return out;
}

function stateOf(usage: Usage[]): RegState {
  if (usage.some((u) => u.versionState === 'live')) return 'in production';
  if (usage.some((u) => u.versionState === 'candidate')) return 'candidate';
  return 'retired';
}

function retirementText(entry: RegistryEntry, state: RegState): string {
  if (!entry.retiresOn) return state === 'candidate' ? 'Not before promotion' : 'None planned';
  return state === 'retired' ? `Retired ${entry.retiresOn}` : `Planned ${entry.retiresOn}`;
}

export function Registry() {
  const workflows = useStore((s) => s.workflows);
  const rows = useMemo(
    () =>
      REGISTRY_ENTRIES.map((entry) => {
        const usage = usageOf(entry, workflows);
        return { entry, usage, state: stateOf(usage) };
      }),
    [workflows],
  );
  const counts = {
    production: rows.filter((r) => r.state === 'in production').length,
    candidate: rows.filter((r) => r.state === 'candidate').length,
    retired: rows.filter((r) => r.state === 'retired').length,
  };

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Model and prompt registry</h1>
          <p className="page-subtitle">
            Every model, prompt and calculator version, its state, and the workflows that use it. Seeded demo data. Nothing here is processed live.
          </p>
        </div>
        <Link to="/workflows" className="btn btn-primary">Open workflows</Link>
      </div>

      <section className="card rg-rule" aria-label="Promotion rule">
        <span className="badge badge--info">Promotion rule</span>
        <span className="rg-rule-text">{PROMOTION_RULE}</span>
        <span className="rg-rule-text">
          {counts.production} in production, {counts.candidate} candidate, {counts.retired} retired.
        </span>
      </section>

      <section className="card" aria-label="Registry versions">
        <div className="card-header">
          <h2 className="section-heading">Versions</h2>
          <span className="badge badge--neutral">{rows.length} versions</span>
        </div>
        <div className="table-wrap">
          <table className="data-table rg-table">
            <thead>
              <tr>
                <th>Kind</th>
                <th>Version</th>
                <th>State</th>
                <th>Used by</th>
                <th>Owner</th>
                <th>Hash</th>
                <th>Retirement</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ entry, usage, state }) => {
                const shadow = usage.find((u) => u.shadow)?.shadow;
                return (
                  <tr key={`${entry.kind}:${entry.name}`} data-testid="registry-row">
                    <td>{entry.kind}</td>
                    <td><span className="rg-name">{entry.name}</span></td>
                    <td>
                      <span className={`badge ${STATE_BADGE[state]}`}>{state}</span>
                      {state === 'candidate' && (
                        <div className="rg-shadow">
                          {shadow && <span>Shadow run: {shadow.wouldFlip} of {shadow.replayed} past decisions would change.</span>}
                          <Link to="/workflows" className="action-link">Open shadow-diff →</Link>
                        </div>
                      )}
                    </td>
                    <td>
                      <div className="rg-used">
                        {usage.map((u) => (
                          <div key={`${u.workflowId}:${u.versionLabel}`} className="rg-used-row">
                            <WorkflowTag id={u.workflowId} />
                            <span>{u.versionLabel} ({u.versionState})</span>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td>{entry.owner}</td>
                    <td><span className="rg-hash">{entry.hashPrefix}</span></td>
                    <td className="col-ts">{retirementText(entry, state)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
