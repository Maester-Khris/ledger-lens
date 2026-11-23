import { useMemo, useState } from 'react';
import { actions, useStore } from '../../data/store';
import { WorkflowTag } from '../../components/WorkflowTag';
import { canaryTally } from '../../lib/playgroundSession';
import { REVEALED_CANARIES } from '../../data/seed/revealed-canaries';
import type { CanaryConfig, WorkflowId } from '../../data/types';
import {
  computeCatchRate,
  computeMedianDecisionSeconds,
  computeReviewerStats,
  filterLastDays,
  formatDurationSeconds,
  latestDecisionIso,
  WINDOW_DAYS,
  workflowIdForReviewer,
} from './stats';
import './Assurance.css';

const WORKFLOW_ORDER: readonly WorkflowId[] = ['wf1', 'wf2', 'wf3'];

const WORKFLOW_FALLBACK: Record<WorkflowId, { code: string; name: string }> = {
  wf1: { code: 'WF1', name: 'Fee schedule correction' },
  wf2: { code: 'WF2', name: 'Prepaid refund on termination' },
  wf3: { code: 'WF3', name: 'Household tier-breakpoint rebate' },
};

function defaultCanary(workflowId: WorkflowId): CanaryConfig {
  return { workflowId, ratePct: 5, minCatchRatePct: 80, throttled: false };
}

function parsePct(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n);
}

export function ReviewerAssurance() {
  const reviewers = useStore((s) => s.reviewers);
  const canaries = useStore((s) => s.canaries);
  const workflows = useStore((s) => s.workflows);

  const [minCatchOverrides, setMinCatchOverrides] = useState<Partial<Record<WorkflowId, number>>>({});
  const [draftRates, setDraftRates] = useState<Partial<Record<WorkflowId, string>>>({});
  const [draftMinCatch, setDraftMinCatch] = useState<Partial<Record<WorkflowId, string>>>({});
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const canaryByWorkflow = useMemo(() => {
    const map: Record<WorkflowId, CanaryConfig> = {
      wf1: defaultCanary('wf1'),
      wf2: defaultCanary('wf2'),
      wf3: defaultCanary('wf3'),
    };
    for (const c of canaries) {
      map[c.workflowId] = c;
    }
    return map;
  }, [canaries]);

  const effectiveMinCatch = useMemo(
    (): Record<WorkflowId, number> => ({
      wf1: minCatchOverrides.wf1 ?? canaryByWorkflow.wf1.minCatchRatePct,
      wf2: minCatchOverrides.wf2 ?? canaryByWorkflow.wf2.minCatchRatePct,
      wf3: minCatchOverrides.wf3 ?? canaryByWorkflow.wf3.minCatchRatePct,
    }),
    [canaryByWorkflow, minCatchOverrides],
  );

  const workflowNames = useMemo(() => {
    const names: Record<WorkflowId, string> = {
      wf1: WORKFLOW_FALLBACK.wf1.name,
      wf2: WORKFLOW_FALLBACK.wf2.name,
      wf3: WORKFLOW_FALLBACK.wf3.name,
    };
    for (const wf of workflows) {
      names[wf.id] = wf.name;
    }
    return names;
  }, [workflows]);

  const playgroundTally = useMemo(() => canaryTally(), []);
  const reviewerNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of reviewers) map[r.id] = r.name;
    return map;
  }, [reviewers]);

  const asOfIso = useMemo(() => latestDecisionIso(reviewers), [reviewers]);

  const reviewerRows = useMemo(
    () =>
      reviewers.map((reviewer) => {
        const workflowId = workflowIdForReviewer(reviewer);
        const minCatchPct = effectiveMinCatch[workflowId];
        const stats = computeReviewerStats(reviewer.decisions, minCatchPct, {
          windowDays: WINDOW_DAYS,
          asOfIso,
        });
        return { reviewer, workflowId, minCatchPct, stats };
      }),
    [reviewers, effectiveMinCatch, asOfIso],
  );

  const summary = useMemo(() => {
    const allRecent = reviewers.flatMap((r) => filterLastDays(r.decisions, WINDOW_DAYS, asOfIso));
    const teamCatch = computeCatchRate(allRecent);
    const teamMedianSeconds = computeMedianDecisionSeconds(allRecent);
    const throttledCount = reviewerRows.filter((row) => row.stats.throttled).length;
    return {
      reviewerCount: reviewerRows.length,
      throttledCount,
      teamCatch,
      teamMedianSeconds,
      totalDecisions: allRecent.length,
    };
  }, [reviewers, reviewerRows, asOfIso]);

  const throttledByWorkflow = useMemo(() => {
    const counts: Record<WorkflowId, number> = { wf1: 0, wf2: 0, wf3: 0 };
    for (const row of reviewerRows) {
      if (row.stats.throttled) counts[row.workflowId] += 1;
    }
    return counts;
  }, [reviewerRows]);

  const handleSave = async () => {
    setSaveError(null);
    setSaveMessage(null);

    const nextRates: Record<WorkflowId, number> = { wf1: 0, wf2: 0, wf3: 0 };
    const nextMins: Record<WorkflowId, number> = { wf1: 0, wf2: 0, wf3: 0 };

    for (const wfId of WORKFLOW_ORDER) {
      const rateStr = draftRates[wfId] ?? String(canaryByWorkflow[wfId].ratePct);
      const minStr = draftMinCatch[wfId] ?? String(effectiveMinCatch[wfId]);
      const parsedRate = parsePct(rateStr);
      const parsedMin = parsePct(minStr);
      if (parsedRate === null || parsedMin === null) {
        setSaveError('Enter whole percentages between 0 and 100 for every workflow.');
        return;
      }
      nextRates[wfId] = parsedRate;
      nextMins[wfId] = parsedMin;
    }

    const changedRates = WORKFLOW_ORDER.filter((wfId) => nextRates[wfId] !== canaryByWorkflow[wfId].ratePct);
    const changedMins = WORKFLOW_ORDER.filter((wfId) => nextMins[wfId] !== effectiveMinCatch[wfId]);

    setSaving(true);
    try {
      if (changedRates.length > 0) {
        await Promise.all(changedRates.map((wfId) => actions.setCanaryRate(wfId, nextRates[wfId])));
      }
      if (changedMins.length > 0) {
        setMinCatchOverrides((prev) => {
          const updated = { ...prev };
          for (const wfId of changedMins) updated[wfId] = nextMins[wfId];
          return updated;
        });
      }
      setDraftRates({});
      setDraftMinCatch({});
      setSaveMessage(
        changedRates.length > 0 || changedMins.length > 0 ? 'Canary settings saved.' : 'No changes to save.',
      );
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save canary settings.');
    } finally {
      setSaving(false);
    }
  };

  const teamCatchLow = summary.teamCatch.ratePct !== null && summary.teamCatch.ratePct < 80;
  const hasMissedCanaries = summary.teamCatch.missed > 0;

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Reviewer assurance</h1>
          <p className="page-subtitle">
            Oversight is measured, not assumed. Rolling 30-day catch rates, decision pace, and automatic throttling computed from seeded demo decisions (illustrative reviewers and figures).
          </p>
        </div>
      </div>

      <section className="kpi-grid">
        <article className="kpi-card">
          <div className="kpi-label">Active reviewers (illustrative)</div>
          <div className="kpi-value">{summary.reviewerCount}</div>
          <p className="kpi-desc">
            {summary.throttledCount === 0
              ? 'All reviewers within threshold'
              : `${summary.throttledCount} throttled for review`}
          </p>
        </article>

        <article className={`kpi-card${teamCatchLow ? ' kpi-card--warn' : ''}`}>
          <div className="kpi-label">Team catch rate (30d, illustrative)</div>
          <div className={`kpi-value${teamCatchLow ? ' kpi-value--warn' : ''}`}>
            {summary.teamCatch.ratePct === null ? '-' : `${summary.teamCatch.ratePct}%`}
          </div>
          <p className="kpi-desc">
            {summary.teamCatch.caught} of {summary.teamCatch.seen} canaries caught
          </p>
        </article>

        <article className={`kpi-card${hasMissedCanaries ? ' kpi-card--danger' : ''}`}>
          <div className="kpi-label">Missed canaries (30d, illustrative)</div>
          <div className={`kpi-value${hasMissedCanaries ? ' kpi-value--danger' : ''}`}>
            {summary.teamCatch.missed}
          </div>
          <p className="kpi-desc">0 posted to ledger (quarantined)</p>
        </article>

        <article className="kpi-card kpi-card--accent">
          <div className="kpi-label">Median decision time (illustrative)</div>
          <div className="kpi-value">{formatDurationSeconds(summary.teamMedianSeconds)}</div>
          <p className="kpi-desc">Across {summary.totalDecisions} seeded decisions</p>
        </article>
      </section>

      <section className="notice-banner notice-banner--info" aria-labelledby="canary-disclosure-title">
        <span className="notice-banner-icon" aria-hidden="true">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
            <path d="M8 2l5 2v3.8c0 3-2.1 5.1-5 6.2-2.9-1.1-5-3.2-5-6.2V4l5-2z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
            <path d="M8 5.5v3M8 10.6h.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </span>
        <div>
          <h2 id="canary-disclosure-title" className="notice-banner-title">
            Canary disclosure
          </h2>
          <p className="notice-banner-body">
            Reviewers are informed that known-wrong canary proposals are mixed into their queue at the configured rate, without being told which items are canaries. Canaries never post to the ledger: approving one quarantines the item and records a missed catch. A reviewer whose 30-day catch rate drops below the workflow minimum is automatically throttled until re-calibrated.
          </p>
        </div>
      </section>

      <section className="card card--elevated" aria-labelledby="reviewers-table-title">
        <div className="card-header">
          <h2 id="reviewers-table-title" className="section-heading">
            Reviewer vigilance (30 days, illustrative)
          </h2>
          <span className="card-header-meta">Seeded reviewers (illustrative). Throttled when catch rate falls below workflow minimum.</span>
        </div>

        <div className="table-wrap">
          <table className="data-table data-table--responsive data-table--labeled">
            <thead>
              <tr>
                <th>REVIEWER</th>
                <th className="col-num">CATCH RATE (30D)</th>
                <th className="col-num">MEDIAN TIME</th>
                <th className="col-num">LONGEST APPROVE STREAK</th>
                <th className="col-num">MISSED CANARIES</th>
                <th className="col-num">THROTTLE STATE</th>
              </tr>
            </thead>
            <tbody>
              {reviewerRows.map(({ reviewer, workflowId, minCatchPct, stats }) => {
                const isAtThreshold = !stats.throttled && stats.catchRatePct !== null && stats.catchRatePct === minCatchPct;
                const catchPctMod = stats.throttled
                  ? ' catch-pct--danger'
                  : isAtThreshold
                    ? ' catch-pct--warn'
                    : stats.catchRatePct !== null
                      ? ' catch-pct--ok'
                      : '';
                const catchBarMod = stats.throttled
                  ? ' catch-bar-fill--danger'
                  : isAtThreshold
                    ? ' catch-bar-fill--warn'
                    : '';
                const fastMedian = stats.medianDecisionSeconds !== null && stats.medianDecisionSeconds < 15;
                const missedMod = stats.missedCanaries > 0
                  ? (stats.throttled || stats.missedCanaries > 1 ? ' metric-alert' : ' metric-warn')
                  : '';

                return (
                  <tr
                    key={reviewer.id}
                    data-testid="reviewer-row"
                    className={stats.throttled ? 'row-throttled' : undefined}
                  >
                    <td data-label="REVIEWER">
                      <div className="reviewer-name">{reviewer.name}</div>
                      <div className="reviewer-meta">
                        <span>{reviewer.role}</span>
                        <span className="badge badge--neutral">{WORKFLOW_FALLBACK[workflowId].code}</span>
                        <span className="mono">{stats.totalDecisions} decisions</span>
                      </div>
                    </td>
                    <td data-label="CATCH RATE (30D)" className="col-num">
                      <div className="catch-cell">
                        <span className={`catch-pct${catchPctMod}`}>
                          {stats.catchRatePct === null ? '-' : `${stats.catchRatePct}%`}
                        </span>
                        <div className="catch-bar" aria-hidden="true">
                          <div className={`catch-bar-fill${catchBarMod}`} style={{ width: `${stats.catchRatePct ?? 0}%` }} />
                          <span className="catch-threshold" style={{ left: `${minCatchPct}%` }} />
                        </div>
                        <span className="catch-sub">
                          {stats.canariesCaught}/{stats.canariesSeen} caught (min {minCatchPct}%)
                        </span>
                      </div>
                    </td>
                    <td data-label="MEDIAN TIME" className={`num col-num${fastMedian ? ' metric-alert' : ''}`}>
                      {formatDurationSeconds(stats.medianDecisionSeconds)}
                    </td>
                    <td
                      data-label="LONGEST APPROVE STREAK"
                      className={`num col-num${stats.longestApproveStreak >= 20 ? ' metric-alert' : ''}`}
                    >
                      {stats.longestApproveStreak}
                    </td>
                    <td data-label="MISSED CANARIES" className={`num col-num${missedMod}`}>
                      {stats.missedCanaries}
                    </td>
                    <td data-label="THROTTLE STATE" className="col-num">
                      <span className={`badge ${stats.throttled ? 'badge--danger' : 'badge--ok'} badge--pill`}>
                        <span className="badge-dot" aria-hidden="true" />
                        <span>{stats.throttled ? 'THROTTLED' : 'OK'}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card" aria-labelledby="revealed-canaries-title">
        <div className="card-header">
          <h2 id="revealed-canaries-title" className="section-heading">
            Revealed canaries (illustrative)
          </h2>
          <span className="card-header-meta">Past seeded-wrong proposals, shown after the reviewer decided. Seeded demo data.</span>
        </div>
        <div className="table-wrap">
          <table className="data-table data-table--responsive data-table--labeled" data-testid="revealed-canaries">
            <thead>
              <tr>
                <th>WORKFLOW</th>
                <th>PLANTED ERROR</th>
                <th>REVIEWER</th>
                <th>OUTCOME</th>
                <th className="col-num">DECISION TIME</th>
                <th>REVEALED</th>
              </tr>
            </thead>
            <tbody>
              {REVEALED_CANARIES.map((c) => (
                <tr key={c.id} data-testid="revealed-canary-row">
                  <td data-label="WORKFLOW"><WorkflowTag id={c.workflowId} /></td>
                  <td data-label="PLANTED ERROR">
                    <div className="reviewer-name">{c.mistake}</div>
                    <div className="reviewer-meta"><span>{c.detail}</span></div>
                  </td>
                  <td data-label="REVIEWER">{reviewerNames[c.reviewerId] ?? c.reviewerId}</td>
                  <td data-label="OUTCOME">
                    <span className={`badge ${c.outcome === 'caught' ? 'badge--ok' : 'badge--danger'} badge--pill`}>
                      <span className="badge-dot" aria-hidden="true" />
                      <span>{c.outcome === 'caught' ? 'CAUGHT' : 'MISSED'}</span>
                    </span>
                  </td>
                  <td data-label="DECISION TIME" className="num col-num">{formatDurationSeconds(c.decisionSeconds)}</td>
                  <td data-label="REVEALED" className="col-ts">{c.revealedOn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card-footer">
          <p className="card-header-meta">
            Canary statistics ship in the examiner export, per workflow, so a reviewer of the export can check them without this page. Every figure here is illustrative.
          </p>
        </div>
      </section>

      <section className="rg-tally" aria-labelledby="playground-canaries-title" data-testid="playground-canary-tile">
        <article className="kpi-card kpi-card--accent">
          <div id="playground-canaries-title" className="kpi-label">Playground canaries this session</div>
          <div className="kpi-value">
            {playgroundTally.caught} of {playgroundTally.seen}
          </div>
          <p className="kpi-desc">
            {playgroundTally.seen === 0
              ? 'None seen yet. Decide a few scenarios in the Playground and this updates. Figures are illustrative.'
              : `${playgroundTally.caught} caught out of ${playgroundTally.seen} seen in this browser tab (illustrative).`}
          </p>
        </article>
      </section>

      <section className="card" aria-labelledby="canary-settings-title">
        <div className="card-header">
          <h2 id="canary-settings-title" className="section-heading">
            Canary settings by workflow
          </h2>
          <span className="card-header-meta">Injection rate (0-100%) and minimum catch threshold per workflow</span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          noValidate
        >
          <div className="canary-grid">
            {WORKFLOW_ORDER.map((wfId) => {
              const canary = canaryByWorkflow[wfId];
              const minCatch = effectiveMinCatch[wfId];
              const wfThrottled = canary.throttled || throttledByWorkflow[wfId] > 0;
              const rateInputValue = draftRates[wfId] ?? String(canary.ratePct);
              const minInputValue = draftMinCatch[wfId] ?? String(minCatch);

              return (
                <article
                  key={wfId}
                  className={`canary-card${wfThrottled ? ' canary-card--throttled' : ''}`}
                >
                  <div className="canary-card-head">
                    <div>
                      <span className="badge badge--neutral">{WORKFLOW_FALLBACK[wfId].code}</span>
                      <h3 className="canary-wf-title">{workflowNames[wfId]}</h3>
                    </div>
                    <span className={`badge ${wfThrottled ? 'badge--danger' : 'badge--ok'} badge--pill`}>
                      <span className="badge-dot" aria-hidden="true" />
                      <span>{wfThrottled ? 'THROTTLED' : 'OK'}</span>
                    </span>
                  </div>

                  <div className="canary-summary" data-testid={`canary-state-${wfId}`}>
                    {canary.ratePct}% canary rate · {wfThrottled ? 'Throttled' : 'OK'} (min {minCatch}% catch)
                  </div>

                  <div className="canary-inputs">
                    <div className="form-field">
                      <label htmlFor={`canary-rate-input-${wfId}`} className="form-label">Canary rate (%)</label>
                      <input
                        id={`canary-rate-input-${wfId}`}
                        data-testid={`canary-rate-${wfId}`}
                        className="form-input"
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={rateInputValue}
                        onChange={(e) => {
                          setDraftRates((prev) => ({ ...prev, [wfId]: e.target.value }));
                          setSaveMessage(null);
                          setSaveError(null);
                        }}
                      />
                    </div>

                    <div className="form-field">
                      <label htmlFor={`canary-min-input-${wfId}`} className="form-label">Min catch rate (%)</label>
                      <input
                        id={`canary-min-input-${wfId}`}
                        data-testid={`canary-min-catch-${wfId}`}
                        className="form-input"
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={minInputValue}
                        onChange={(e) => {
                          setDraftMinCatch((prev) => ({ ...prev, [wfId]: e.target.value }));
                          setSaveMessage(null);
                          setSaveError(null);
                        }}
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="card-footer">
            <div className="assurance-footer-actions">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                Save canary settings
              </button>
              {saving && (
                <span className="card-header-meta" role="status">
                  Saving settings...
                </span>
              )}
              {!saving && saveMessage && (
                <span className="assurance-feedback" role="status">
                  {saveMessage}
                </span>
              )}
              {!saving && saveError && (
                <span className="assurance-error" role="alert">
                  {saveError}
                </span>
              )}
            </div>
          </div>
        </form>
      </section>
    </>
  );
}
