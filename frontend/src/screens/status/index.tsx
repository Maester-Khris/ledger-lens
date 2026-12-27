import { useMemo } from 'react';
import type { StepDuration, UptimeDay } from '../../data/seed/public';
import { useStore } from '../../data/store';
import './Status.css';

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatUtc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function readUptimeDays(extra: Record<string, unknown> | undefined): UptimeDay[] {
  const raw = extra?.uptimeDays;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (d): d is UptimeDay =>
      Boolean(d) &&
      typeof d === 'object' &&
      typeof (d as UptimeDay).date === 'string' &&
      typeof (d as UptimeDay).uptimePct === 'number',
  );
}

function readStepDurations(extra: Record<string, unknown> | undefined): StepDuration[] {
  const raw = extra?.stepDurations;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (s): s is StepDuration =>
      Boolean(s) &&
      typeof s === 'object' &&
      typeof (s as StepDuration).step === 'string' &&
      typeof (s as StepDuration).p50Sec === 'number' &&
      typeof (s as StepDuration).p95Sec === 'number',
  );
}

function executionBadgeClass(kind: StepDuration['kind']): string {
  if (kind === 'Deterministic code') return 'badge badge--ok';
  if (kind === 'Model extraction') return 'badge badge--info';
  return 'badge badge--neutral';
}

function durationFillClass(kind: StepDuration['kind']): string {
  if (kind === 'Model extraction') return 'duration-bar-fill duration-bar-fill--model';
  if (kind === 'Storage') return 'duration-bar-fill duration-bar-fill--storage';
  return 'duration-bar-fill';
}

export function StatusPage() {
  const status = useStore((s) => s.status);

  const uptimeDays = useMemo(() => readUptimeDays(status.extra), [status.extra]);
  const stepDurations = useMemo(() => readStepDurations(status.extra), [status.extra]);
  const maxStepP50 = useMemo(
    () => Math.max(...stepDurations.map((s) => s.p50Sec), 0.01),
    [stepDurations],
  );
  const monitorSource =
    typeof status.extra?.monitorSource === 'string'
      ? status.extra.monitorSource
      : 'Synthetic probe (60 s interval)';

  const healthySyncs = status.syncs.filter((s) => s.ok).length;
  const allHealthy = status.syncs.length > 0 && healthySyncs === status.syncs.length;
  const degradedDays = uptimeDays.filter((d) => d.state === 'degraded');
  const uptimeOk = status.uptimePct >= 99.9;
  const deterministicOk = status.deterministicPassPct >= 100;

  return (
    <main>
      <section className="pub-banner pub-banner--deep">
        <div className="pub-container">
          <div className="pub-banner-inner">
            <div className="pub-banner-top">
              <h1 className="pub-banner-title">Governance operations status</h1>
              <span className={allHealthy ? 'pub-banner-pill' : 'pub-banner-pill pub-banner-pill--warn'}>
                <span className={allHealthy ? 'status-dot-live' : 'status-dot-warn'} aria-hidden="true" />
                <span>{allHealthy ? 'ILLUSTRATIVE · ALL CONTROLS HEALTHY' : 'ILLUSTRATIVE · PARTIAL DEGRADATION'}</span>
              </span>
            </div>
            <p className="pub-banner-lead">
              Availability, per-step governance pipeline timings, calculator checks, and sandbox
              feeds for LedgerLens governed workflows. Seeded demo data. Figures and dates on this
              page are illustrative.
            </p>
          </div>
        </div>
      </section>

      <div className="pub-container">
        <div className="pub-main pub-main--overlap">
          <section className="status-kpi-grid" data-testid="slo-strip" aria-label="Illustrative governance operational indicators">
            <article className={`status-kpi-card${uptimeOk ? ' status-kpi-card--ok' : ' status-kpi-card--warn'}`}>
              <div className="kpi-label">30-day uptime (illustrative)</div>
              <div className={`status-kpi-val${uptimeOk ? ' status-kpi-val--ok' : ' kpi-value--warn'}`}>
                {status.uptimePct.toFixed(2)}%
              </div>
              <p className="kpi-desc">Illustrative · {monitorSource}</p>
            </article>

            <article className="status-kpi-card">
              <div className="kpi-label">Proposal latency (p50 / p95, illustrative)</div>
              <div className="status-kpi-val">
                {formatSeconds(status.extractionP50Ms)} / {formatSeconds(status.extractionP95Ms)}
              </div>
              <p className="kpi-desc">Illustrative per-step duration per contract</p>
            </article>

            <article className={`status-kpi-card${deterministicOk ? ' status-kpi-card--ok' : ' status-kpi-card--warn'}`}>
              <div className="kpi-label">Calculator check pass rate (illustrative)</div>
              <div className={`status-kpi-val${deterministicOk ? ' status-kpi-val--ok' : ' kpi-value--warn'}`}>
                {status.deterministicPassPct.toFixed(1)}%
              </div>
              <p className="kpi-desc">Whole-cent code recompute before sign-off</p>
            </article>

            <article className={`status-kpi-card${allHealthy ? ' status-kpi-card--ok' : ' status-kpi-card--warn'}`}>
              <div className="kpi-label">Sandbox feed health (illustrative)</div>
              <div className={`status-kpi-val${allHealthy ? ' status-kpi-val--ok' : ' kpi-value--warn'}`}>
                {healthySyncs} / {status.syncs.length} healthy
              </div>
              <p className="kpi-desc">Plaid, HubSpot, QuickBooks (seeded sandbox)</p>
            </article>

            <article className="status-kpi-card">
              <div className="kpi-label">Last scheduled run (illustrative)</div>
              <div className="status-kpi-val">{formatUtc(status.lastCronAt)}</div>
              <p className="kpi-desc">Scheduled governance check (advisory-fee corpus)</p>
            </article>
          </section>

          <section className="card card--elevated">
            <div className="card-header">
              <h2 className="section-heading">30-day uptime (illustrative)</h2>
              <span className={`kv-val ${uptimeOk ? 'kpi-value--ok' : 'kpi-value--warn'}`}>
                {status.uptimePct.toFixed(2)}%
              </span>
            </div>

            <div className="uptime-body">
              <div
                className="uptime-bars"
                role="img"
                aria-label={`Illustrative 30-day uptime bar averaging ${status.uptimePct.toFixed(2)} percent`}
              >
                {uptimeDays.map((day) => (
                  <span
                    key={day.date}
                    className={day.state === 'degraded' ? 'uptime-bar uptime-bar--warn' : 'uptime-bar'}
                    title={`${day.date} (illustrative): ${day.uptimePct.toFixed(1)}%${day.note ? ` - ${day.note}` : ''}`}
                  />
                ))}
              </div>

              <div className="uptime-axis">
                <span>{uptimeDays[0]?.date ?? '30 days ago'}</span>
                <span>Green: 100% · Amber: degraded window (illustrative)</span>
                <span>{uptimeDays[uptimeDays.length - 1]?.date ?? 'Today'}</span>
              </div>

              {degradedDays.map((day) => (
                <div className="incident-note" key={day.date}>
                  Illustrative incident · {day.date} ({day.uptimePct.toFixed(1)}%): {day.note}
                </div>
              ))}
            </div>
          </section>

          <section className="card card--elevated">
            <div className="card-header">
              <h2 className="section-heading">Connected governance feeds (illustrative sandbox)</h2>
              <span className="badge badge--neutral">SEEDED SANDBOX</span>
            </div>

            <div className="source-list">
              {status.syncs.map((sync) => (
                <article className="source-row" key={sync.name}>
                  <div>
                    <div className="source-row-head">
                      <h3 className="source-row-name">{sync.name}</h3>
                      <span className="badge badge--neutral">SANDBOX</span>
                    </div>
                    <p className="source-row-desc">{sync.label}</p>
                  </div>
                  <div className="source-row-meta">
                    <span className="col-ts mono">{formatUtc(sync.lastAt)}</span>
                    <span className={`badge ${sync.ok ? 'badge--ok' : 'badge--danger'} badge--pill`}>
                      <span className="badge-dot" aria-hidden="true" />
                      <span>{sync.ok ? 'HEALTHY · ILLUSTRATIVE' : 'ERROR · ILLUSTRATIVE'}</span>
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </section>

          {stepDurations.length > 0 && (
            <section className="card card--elevated">
              <div className="card-header">
                <h2 className="section-heading">Per-step governance pipeline timings (illustrative)</h2>
              </div>

              <div className="table-wrap">
                <table className="data-table data-table--responsive data-table--labeled">
                  <thead>
                    <tr>
                      <th>Governance step</th>
                      <th>Execution</th>
                      <th className="col-num">p50 duration</th>
                      <th className="col-num">p95 duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stepDurations.map((row) => {
                      // Scale p50 bars relative to the slowest step with a 2% floor so sub-100ms steps stay visible.
                      const barPct = Math.max(2, Math.min(100, (row.p50Sec / maxStepP50) * 100));
                      return (
                        <tr key={row.step}>
                          <td data-label="GOVERNANCE STEP" className="ledger-acct-name">
                            {row.step}
                          </td>
                          <td data-label="EXECUTION">
                            <span className={executionBadgeClass(row.kind)}>{row.kind.toUpperCase()}</span>
                          </td>
                          <td data-label="P50 DURATION" className="num col-num">
                            <span className="duration-cell">
                              <span className="duration-bar-track" aria-hidden="true">
                                <span
                                  className={durationFillClass(row.kind)}
                                  style={{ width: `${barPct.toFixed(1)}%`, display: 'block' }}
                                />
                              </span>
                              <span>{row.p50Sec.toFixed(2)} s</span>
                            </span>
                          </td>
                          <td data-label="P95 DURATION" className="num col-num">
                            {row.p95Sec.toFixed(2)} s
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="card-footer">
                <span className="inspector-muted-note">
                  Seeded demo data. Figures and dates on this page are illustrative. Each timing shows isolated per-step duration in seconds, not elapsed offsets across a batch run.
                </span>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
