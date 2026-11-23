import { useMemo, useState } from 'react';
import { ACCESS_LOG_ROWS } from '../../data/seed/access-log';
import { HOUSEHOLDS, ROLES, householdById, householdsWithVarianceAbove, type RoleId } from '../../data/scope';
import { useStore } from '../../data/store';
import type { State } from '../../data/types';
import { useScope } from '../../lib/scope';
import { formatUtc } from '../../lib/time';
import './AccessLog.css';

const roleLabel = (id: RoleId) => ROLES.find((r) => r.id === id)!.label;
const names = (ids: string[]) => ids.map((i) => householdById(i)?.name ?? i);
const OUTCOME_BADGE: Record<string, string> = {
  answered: 'badge--ok', denied: 'badge--danger', 'asked which one': 'badge--info', 'not used: unassigned': 'badge--neutral',
};

export function AccessLog() {
  const scope = useScope();
  const proposals = useStore((s) => s.proposals);
  const [role, setRole] = useState<RoleId | 'all'>('all');
  const [household, setHousehold] = useState<string>('all');

  const rows = useMemo(() => ACCESS_LOG_ROWS.map((r) => ({
    ...r,
    touchedIds: r.touched === 'wide-variance' ? householdsWithVarianceAbove({ proposals } as State, 50_000).map((h) => h.id) : r.touched,
  })), [proposals]);

  const shown = rows.filter((r) => (role === 'all' || r.role === role)
    && (household === 'all' || r.touchedIds.includes(household) || r.requested?.includes(household)));

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Access log</h1>
          <p className="page-subtitle">
            Every cross-client query and AI retrieval is logged with user, role, households touched, model version and output.
            Seeded demo data. Illustrative rows.
          </p>
        </div>
      </div>

      <section className="card al-note" data-testid="access-log-visibility">
        <p>Who can see this log: Compliance and Billing. Advisors see only their own assigned households elsewhere in the app.</p>
        <span className="badge badge--neutral">Viewing as {roleLabel(scope.role)}</span>
      </section>

      {!scope.firmWide ? (
        <section className="card card--elevated al-denied" data-testid="access-log-restricted">
          <p>This log is for Compliance and Billing. Switch role in the header to see the rows.</p>
        </section>
      ) : (
        <section className="card card--elevated">
          <div className="card-header al-head">
            <div className="al-filters">
              <label className="al-filter">
                <span className="mono-label">Role</span>
                <select value={role} onChange={(e) => setRole(e.target.value as RoleId | 'all')} data-testid="access-log-filter-role">
                  <option value="all">All roles</option>
                  {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </label>
              <label className="al-filter">
                <span className="mono-label">Household</span>
                <select value={household} onChange={(e) => setHousehold(e.target.value)} data-testid="access-log-filter-household">
                  <option value="all">All households</option>
                  {HOUSEHOLDS.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </label>
            </div>
            <span className="filter-count" role="status">{shown.length} of {rows.length} entries</span>
          </div>
          <div className="table-wrap">
            <table className="data-table al-table">
              <thead>
                <tr>
                  <th scope="col">Time (UTC)</th>
                  <th scope="col">User</th>
                  <th scope="col">Role</th>
                  <th scope="col">Query</th>
                  <th scope="col">Households touched</th>
                  <th scope="col">Model / prompt</th>
                  <th scope="col">Answer</th>
                  <th scope="col">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} data-testid="access-log-row">
                    <td className="col-ts">{formatUtc(r.at)}</td>
                    <td>{r.user}</td>
                    <td>{roleLabel(r.role)}</td>
                    <td className="al-query">
                      <span className="al-kind mono-label">{r.kind}</span>
                      {r.question}
                    </td>
                    <td className="al-touched">
                      {r.touchedIds.length > 0 ? names(r.touchedIds).join(', ') : <span className="al-none">None</span>}
                      {r.requested ? <span className="al-req">Requested, not touched: {names(r.requested).join(', ')}</span> : null}
                    </td>
                    <td><span className="mono al-ver">{r.model}</span><span className="mono al-ver al-ver--sub">{r.prompt}</span></td>
                    <td><code className="al-ans">{r.answerId}</code></td>
                    <td><span className={`badge ${OUTCOME_BADGE[r.outcome]}`}>{r.outcome}</span></td>
                  </tr>
                ))}
                {shown.length === 0 ? <tr><td colSpan={8} className="al-empty">No entries match these filters.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
