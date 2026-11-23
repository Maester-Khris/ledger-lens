import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { WorkflowsIcon } from '../../components/Icons';
import { WorkflowTag } from '../../components/WorkflowTag';
import { WORKFLOW_EXTRAS } from '../../data/seed/workflow-extras';
import { actions, useStore } from '../../data/store';
import type { Workflow, WorkflowVersion } from '../../data/types';
import './Workflows.css';

const VERSION_BADGE: Record<
  WorkflowVersion['state'],
  { className: string; pill: boolean; dot: boolean; label: string }
> = {
  live: { className: 'badge--ok', pill: true, dot: true, label: 'LIVE' },
  candidate: { className: 'badge--info', pill: true, dot: true, label: 'CANDIDATE' },
  retired: { className: 'badge--neutral', pill: false, dot: false, label: 'RETIRED' },
};

interface WorkflowCardProps {
  workflow: Workflow;
  busyKey: string | null;
  onToggleKill: (wf: Workflow) => void;
  onPromote: (wf: Workflow, version: WorkflowVersion) => void;
  onRollback: (wf: Workflow) => void;
}

function WorkflowCard({ workflow, busyKey, onToggleKill, onPromote, onRollback }: WorkflowCardProps) {
  const liveVersion = workflow.versions.find((v) => v.state === 'live');
  const hasRetired = workflow.versions.some((v) => v.state === 'retired');
  const candidatesWithShadow = workflow.versions.filter((v) => v.state === 'candidate' && v.shadowDiff);
  const killBusy = busyKey === `kill:${workflow.id}`;
  const versionBusy = busyKey === `version:${workflow.id}`;
  const extra = WORKFLOW_EXTRAS[workflow.id];

  return (
    <article
      data-testid="workflow-card"
      className={`wf-card${workflow.killSwitch ? ' wf-card--paused' : ''}`}
      aria-labelledby={`wf-heading-${workflow.id}`}
    >
      <header className="wf-card-head">
        <div className="wf-head-main">
          <div className="wf-title-row">
            <WorkflowTag id={workflow.id} />
            <h2 id={`wf-heading-${workflow.id}`} className="wf-title">
              {workflow.name}
            </h2>
            <span
              className={`badge ${workflow.killSwitch ? 'badge--danger' : 'badge--ok'} badge--pill`}
            >
              <span className="badge-dot" aria-hidden="true" />
              <span>{workflow.killSwitch ? 'PAUSED' : 'ACTIVE'}</span>
            </span>
          </div>
          <div className="wf-version-strip">
            <span>Live version: {liveVersion ? liveVersion.label : 'None'}</span>
            {liveVersion && (
              <>
                <span className="wf-chip">{liveVersion.calculatorVersion}</span>
                <span className="wf-chip">{liveVersion.promptVersion}</span>
                <span className="wf-chip">{liveVersion.modelId}</span>
              </>
            )}
          </div>
        </div>

        <div className="kill-switch-panel">
          <div className="kill-switch-top">
            <span className="kill-switch-label">Kill switch</span>
            {/* Button with role="switch" keeps keyboard/AT semantics and e2e aria-checked assertions while reusing .switch-track visuals */}
            <button
              type="button"
              role="switch"
              aria-checked={workflow.killSwitch}
              aria-label={`Kill switch for ${workflow.name}`}
              data-testid={`kill-${workflow.id}`}
              className="switch-wrap wf-switch-btn"
              disabled={killBusy}
              onClick={() => onToggleKill(workflow)}
            >
              <span className="switch-track" aria-hidden="true" />
            </button>
          </div>
          <span
            className={`kill-switch-sub${workflow.killSwitch ? ' kill-switch-sub--active' : ''}`}
          >
            {workflow.killSwitch
              ? 'Posting halted until switched off'
              : 'Signed proposals post normally'}
          </span>
        </div>
      </header>

      <div className="wf-card-body">
        <div className="wf-spec-grid">
          <div className="wf-spec-cell">
            <span className="mono-label">Trigger</span>
            <span className="wf-spec-val">{workflow.trigger}</span>
            <span className="rg-wf-sub">
              Event source: {extra.eventSource.system}{extra.eventSource.sandbox ? ' (sandbox)' : ''}, {extra.eventSource.event}.{' '}
              <Link to="/integrations" className="action-link">Open the event inbox</Link>
            </span>
          </div>
          <div className="wf-spec-cell">
            <span className="mono-label">Approver role</span>
            <span className="wf-spec-val">{workflow.approverRole}</span>
            <span className="rg-wf-sub" data-testid={`maker-checker-${workflow.id}`}>
              Maker-checker: {extra.makerChecker.maker}; {extra.makerChecker.checker}. {extra.makerChecker.dualControlNote}
            </span>
          </div>
          <div className="wf-spec-cell">
            <span className="mono-label">Owner</span>
            <span className="wf-spec-val">{workflow.owner}</span>
          </div>
          <div className="wf-spec-cell">
            <span className="mono-label">Live version</span>
            <span className="wf-spec-val mono">
              {liveVersion
                ? `${liveVersion.label} · ${liveVersion.calculatorVersion} · released ${liveVersion.releasedAt}`
                : 'No live version'}
            </span>
          </div>
          <div className="wf-spec-cell wf-spec-cell--full">
            <span className="mono-label">Rule</span>
            <span className="wf-spec-val">{workflow.rule}</span>
          </div>
        </div>

        <section className="wf-section-block" aria-label={`${workflow.name} tracked states`}>
          <span className="mono-label">Tracked states</span>
          <div className="state-pipeline">
            {workflow.states.map((step, idx) => (
              <Fragment key={step}>
                <span className="state-step">
                  <span className="state-step-num">{idx + 1}</span>
                  <span>{step}</span>
                </span>
                {idx < workflow.states.length - 1 && (
                  <span className="state-arrow" aria-hidden="true">
                    -&gt;
                  </span>
                )}
              </Fragment>
            ))}
          </div>
        </section>

        <section className="wf-section-block" aria-label={`${workflow.name} versions`}>
          <span className="mono-label">Version history</span>
          <div className="wf-table-box">
            <div className="table-wrap">
              <table className="data-table data-table--responsive data-table--labeled">
                <thead>
                  <tr>
                    <th>VERSION</th>
                    <th>STATE</th>
                    <th>CALCULATOR</th>
                    <th>PROMPT</th>
                    <th>MODEL</th>
                    <th>RELEASED</th>
                    <th className="col-num">ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {workflow.versions.map((ver) => {
                    const badge = VERSION_BADGE[ver.state];
                    return (
                      <tr key={ver.id} data-testid="version-row">
                        <td data-label="VERSION" className="mono">
                          {ver.label}{' '}
                          <Link to="/registry" className="action-link">Registry</Link>
                        </td>
                        <td data-label="STATE">
                          <span className={`badge ${badge.className}${badge.pill ? ' badge--pill' : ''}`}>
                            {badge.dot && <span className="badge-dot" aria-hidden="true" />}
                            <span>{badge.label}</span>
                          </span>
                        </td>
                        <td data-label="CALCULATOR" className="mono">{ver.calculatorVersion}</td>
                        <td data-label="PROMPT" className="mono">{ver.promptVersion}</td>
                        <td data-label="MODEL" className="mono">{ver.modelId}</td>
                        <td data-label="RELEASED" className="col-ts">{ver.releasedAt}</td>
                        <td data-label="ACTION" className="col-num">
                          {ver.state === 'live' ? (
                            <button
                              type="button"
                              className={`btn ${hasRetired ? 'btn-secondary' : 'btn-muted'} btn-sm`}
                              disabled={versionBusy || !hasRetired}
                              title={
                                hasRetired
                                  ? 'Roll back to the previous retired version'
                                  : 'No earlier retired version is available to roll back to'
                              }
                              aria-label={`Roll back ${workflow.name} from ${ver.label}`}
                              onClick={() => onRollback(workflow)}
                            >
                              Roll back
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={versionBusy}
                              aria-label={`Promote ${ver.label} for ${workflow.name}`}
                              onClick={() => onPromote(workflow, ver)}
                            >
                              Promote
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {candidatesWithShadow.map((ver) => {
          const diff = ver.shadowDiff;
          if (!diff) return null;
          const maxFlips = Math.max(0, ...diff.byFeeType.map((entry) => entry.flips));
          return (
            <section
              key={`shadow-${ver.id}`}
              data-testid="shadow-diff"
              className="shadow-panel"
              aria-label={`Shadow-diff report for ${workflow.name} ${ver.label}`}
            >
              <div className="shadow-panel-head">
                <div>
                  <h3 className="shadow-title">
                    Replayed {diff.replayed} past decisions; {diff.wouldFlip} would flip
                  </h3>
                  <p className="shadow-desc">
                    Candidate {ver.label} ({ver.calculatorVersion}, {ver.promptVersion},{' '}
                    {ver.modelId}) compared against past sign-offs before promotion (illustrative replay counts).
                  </p>
                </div>
                <span className={`badge ${diff.wouldFlip > 0 ? 'badge--warn' : 'badge--ok'}`}>
                  {diff.wouldFlip > 0 ? `${diff.wouldFlip} FLIPS TO REVIEW` : 'NO FLIPS'}
                </span>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>FEE TYPE</th>
                      <th className="col-num">WOULD FLIP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.byFeeType.map((entry) => {
                      const barPct = maxFlips > 0 ? Math.round((entry.flips / maxFlips) * 100) : 0;
                      return (
                        <tr key={entry.feeType}>
                          <td>{entry.feeType}</td>
                          <td className="col-num">
                            <span className="flip-count-cell">
                              <span className="flip-bar" aria-hidden="true">
                                <span className="flip-bar-fill" style={{ width: `${barPct}%` }} />
                              </span>
                              <span className={`num${entry.flips > 0 ? ' metric-warn' : ''}`}>
                                {entry.flips}
                              </span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>
    </article>
  );
}

export function WorkflowsVersions() {
  const workflows = useStore((s) => s.workflows);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(() => {
    let totalVersions = 0;
    let candidateCount = 0;
    let pausedCount = 0;
    for (const wf of workflows) {
      totalVersions += wf.versions.length;
      if (wf.killSwitch) pausedCount += 1;
      for (const v of wf.versions) {
        if (v.state === 'candidate') candidateCount += 1;
      }
    }
    return {
      workflowCount: workflows.length,
      totalVersions,
      candidateCount,
      pausedCount,
    };
  }, [workflows]);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Workflow action failed');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleKill = (wf: Workflow) => {
    void runAction(`kill:${wf.id}`, () => actions.setKillSwitch(wf.id, !wf.killSwitch));
  };

  const handlePromote = (wf: Workflow, version: WorkflowVersion) => {
    void runAction(`version:${wf.id}`, () => actions.promoteVersion(wf.id, version.id));
  };

  const handleRollback = (wf: Workflow) => {
    void runAction(`version:${wf.id}`, () => actions.rollbackVersion(wf.id));
  };

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Workflows &amp; versions</h1>
          <p className="page-subtitle">
            Governed workflows for actions that move money. Each pins its model, prompt, and
            calculator versions, compares changes before promotion, and has a kill switch.
          </p>
        </div>
      </div>

      <section className="notice-banner notice-banner--info" role="note">
        <span className="notice-banner-icon" aria-hidden="true">
          <WorkflowsIcon size={15} />
        </span>
        <div>
          <h2 className="notice-banner-title">Compare every change before promotion</h2>
          <p className="notice-banner-body">
            Every model, prompt, or calculator change is replayed against past decisions before
            it goes live. Reviewers check which decisions would flip, promote a candidate only
            after sign-off, and can roll back or trigger the kill switch at any time.
          </p>
        </div>
      </section>

      <section className="kpi-grid" aria-label="Workflow registry summary">
        <article className="kpi-card">
          <div className="mono-label">Workflows</div>
          <div className="kpi-value">{summary.workflowCount}</div>
        </article>

        <article className="kpi-card">
          <div className="mono-label">Tracked versions</div>
          <div className="kpi-value">{summary.totalVersions}</div>
        </article>

        <article className={`kpi-card${summary.candidateCount > 0 ? ' kpi-card--warn' : ''}`}>
          <div className="mono-label">Candidates in shadow</div>
          <div className={`kpi-value${summary.candidateCount > 0 ? ' kpi-value--warn' : ''}`}>
            {summary.candidateCount}
          </div>
        </article>

        <article
          className={`kpi-card ${summary.pausedCount > 0 ? 'kpi-card--danger' : 'kpi-card--accent'}`}
        >
          <div className="mono-label">Paused (kill switch)</div>
          <div className={`kpi-value${summary.pausedCount > 0 ? ' kpi-value--danger' : ''}`}>
            {summary.pausedCount}
          </div>
        </article>
      </section>

      {error && (
        <p className="wf-error" role="alert">
          {error}
        </p>
      )}

      <div className="wf-list">
        {workflows.map((wf) => (
          <WorkflowCard
            key={wf.id}
            workflow={wf}
            busyKey={busyKey}
            onToggleKill={handleToggleKill}
            onPromote={handlePromote}
            onRollback={handleRollback}
          />
        ))}
      </div>
    </>
  );
}
