import { useState } from 'react';
import { Link } from 'react-router';
import { WorkflowTag } from '../../components/WorkflowTag';
import {
  CHECKLIST,
  DRILL_DATE,
  DRILL_RECEIPTS,
  DRILL_STEPS,
  DRILL_TOTAL_SECONDS,
  INCIDENT,
} from '../../data/seed/runbook';
import './Runbook.css';

function clock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `+${m}:${String(s).padStart(2, '0')}`;
}

export function Runbook() {
  const [done, setDone] = useState<Record<number, boolean>>({});
  const doneCount = CHECKLIST.filter((_, i) => done[i]).length;
  const total = DRILL_TOTAL_SECONDS;

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Runbook and kill-switch drill</h1>
          <p className="page-subtitle">
            One person can stop a workflow, confirm nothing posts, recover and switch it back on. The drill below is simulated and illustrative. Seeded demo data. Nothing here is processed live.
          </p>
        </div>
        <Link to="/workflows" className="btn btn-primary">Open kill switches</Link>
      </div>

      <section className="card" aria-label="Incident">
        <div className="card-header">
          <h2 className="section-heading">The incident (illustrative)</h2>
          <span className="badge badge--warn">Drill</span>
        </div>
        <div className="card-body rb-incident">
          <div className="rb-meta">
            <span className="mono">{INCIDENT.id}</span>
            <span className="col-ts">{INCIDENT.date}</span>
            <WorkflowTag id={INCIDENT.workflowId} full />
          </div>
          <p>{INCIDENT.summary}</p>
          <p>{INCIDENT.cause}</p>
        </div>
      </section>

      <section className="card" aria-label="Drill steps">
        <div className="card-header">
          <h2 className="section-heading">The drill, in order</h2>
          <span className="badge badge--neutral">{clock(total)} total (illustrative)</span>
        </div>
        <ol className="rb-steps">
          {DRILL_STEPS.map((s) => (
            <li key={s.n} className="rb-step">
              <span className="rb-step-num">{s.n}</span>
              <div>
                <div className="rb-step-title">{s.title}</div>
                <p className="rb-step-detail">{s.detail}</p>
                <p className="rb-step-expect">Expect: {s.expect}</p>
              </div>
              <span className="rb-step-time">{clock(s.atSeconds)}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="bento-split">
        <div className="bento-col">
          <section className="card" aria-label="Two-minute checklist">
            <div className="card-header">
              <h2 className="section-heading">Two-minute checklist</h2>
              <span className="badge badge--neutral">{doneCount} of {CHECKLIST.length} done</span>
            </div>
            <ul className="rb-check">
              {CHECKLIST.map((item, i) => (
                <li key={item}>
                  <label>
                    <input
                      type="checkbox"
                      checked={Boolean(done[i])}
                      onChange={() => setDone((d) => ({ ...d, [i]: !d[i] }))}
                    />
                    <span className={done[i] ? 'rb-done' : undefined}>{item}</span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="rb-last">
              Last drill: {DRILL_DATE}, {clock(total).slice(1)} start to finish (illustrative).
            </div>
          </section>
        </div>
        <div className="bento-col">
          <section className="card" aria-label="Drill receipts">
            <div className="card-header">
              <h2 className="section-heading">Drill receipts (illustrative)</h2>
              <span className="badge badge--neutral">{DRILL_RECEIPTS.length} receipts</span>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Receipt</th><th>Event</th><th>Hash</th></tr>
                </thead>
                <tbody>
                  {DRILL_RECEIPTS.map((r) => (
                    <tr key={r.id}>
                      <td><span className="mono">{r.id}</span></td>
                      <td>{String(r.body.event).replace(/_/g, ' ')}</td>
                      <td><span className="rb-hash">{r.hash.slice(0, 12)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
