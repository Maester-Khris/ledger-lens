import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { LANGFUSE_URL, type ToolInvocationDto, listToolInvocations } from '../../api';
import { toolLabel } from '../../lib/toolLabels';
import { RefreshButton } from './RefreshButton';

interface AuditLogProps {
  sessionId: string;
  refreshKey: number; // bumped by Chat after every finished turn
}

export function AuditLog({ sessionId, refreshKey }: AuditLogProps) {
  const [rows, setRows] = useState<ToolInvocationDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setBusy(true);
    listToolInvocations({ sessionId, limit: 200 })
      .then((r) => { setRows(r); setError(null); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load the audit trail'))
      .finally(() => setBusy(false));
  }, [sessionId]);

  useEffect(load, [load, refreshKey]);

  return (
    <div>
      <div className="audit-rail-intro">
        <h2 className="section-heading">Audit trail</h2>
        <p className="inspector-muted-note">
          Every governed tool call in this conversation: tool, model, inputs, and human sign-off.
        </p>
      </div>
      <RefreshButton onClick={load} busy={busy} />
      {error && <p className="ws-error" role="alert">{error}</p>}
      {!error && rows === null && <p className="ws-empty">Loading…</p>}
      {rows?.length === 0 && (
        <div className="audit-rail-empty">
          <span className="empty-archive-emblem" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 3l7 2.8v5.4c0 4.3-3 7.3-7 8.8-4-1.5-7-4.5-7-8.8V5.8L12 3z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <path
                d="M9 12l2 2 4-4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <p className="audit-rail-empty-text">No governed tool calls in this conversation yet.</p>
        </div>
      )}
      {rows && rows.length > 0 && (
        <ol className="timeline ws-timeline">
          {rows.map((r) => {
            const state = r.decision?.decision ?? (r.approval_required ? 'pending' : 'logged');
            return (
              <li key={r.id} className={`timeline-item ws-timeline-item ws-timeline-item--${state}`}>
                <div className="ws-event">
                  <div className="ws-event__top">
                    <span className="ws-event__title">{toolLabel(r.tool_name)}</span>
                    {r.decision && (
                      <span
                        className={`badge ${r.decision.decision === 'approved' ? 'badge--ok' : 'badge--danger'}`}
                      >
                        {r.decision.decision}
                      </span>
                    )}
                  </div>
                  <div className="ws-event__row">
                    <span>{r.tool_name}</span>
                    <time dateTime={r.created_at}>{new Date(r.created_at).toLocaleTimeString()}</time>
                  </div>
                  <div className="ws-event__row">{r.model_id} · prompt {r.prompt_version}</div>
                  <pre className="ws-input">
                    {JSON.stringify(Object.fromEntries(Object.entries(r.input).filter(([k]) => k !== 'turn_id')), null, 1)}
                  </pre>
                  {r.decision ? (
                    <div className="ws-event__row ws-event__row--foot">
                      <span>{r.decision.decision} by <strong>{r.decision.decided_by}</strong></span>
                      {r.decision.posting_id && (
                        <Link className="action-link" to={`/ledger?posting=${r.decision.posting_id}`}>
                          View posting →
                        </Link>
                      )}
                    </div>
                  ) : (
                    r.approval_required && (
                      <Link className="action-link" to="/review#approvals">
                        Awaiting sign-off →
                      </Link>
                    )
                  )}
                  {r.trace_id && LANGFUSE_URL && (
                    <a
                      className="action-link"
                      href={`${LANGFUSE_URL}/traces/${r.trace_id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View trace →
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
