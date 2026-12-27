import './Integrations.css';
import { WorkflowTag } from '../../components/WorkflowTag';
import { type DeliveryState, type IntegrationEvent, eventStats, events, ports } from '../../data/seed/integrations';
import { formatUtc } from '../../lib/time';

const DELIVERY_LABEL: Record<DeliveryState, { label: string; badge: string }> = {
  delivered: { label: 'Delivered', badge: 'badge--ok' },
  retrying: { label: 'Retrying', badge: 'badge--warn' },
  dead_lettered: { label: 'Dead-lettered', badge: 'badge--danger' },
  duplicate_ignored: { label: 'Duplicate ignored', badge: 'badge--neutral' },
  not_processed: { label: 'Not processed', badge: 'badge--neutral' },
};

function EventRow({ e }: { e: IntegrationEvent }) {
  const delivery = DELIVERY_LABEL[e.delivery.state];
  const rejected = e.hmac.result === 'rejected';
  return (
    <tr>
      <td className="col-ts">{formatUtc(e.receivedAt)}</td>
      <td>{e.source}</td>
      <td className="rg-wide">
        <span className={`badge ${rejected ? 'badge--danger' : 'badge--ok'}`}>{rejected ? 'Rejected' : 'Verified'}</span>
        <span className="rg-sub">{e.hmac.algorithm}{e.hmac.reason ? `: ${e.hmac.reason}` : ''}</span>
      </td>
      <td>
        {e.normalised ? (
          <div className="rg-norm">
            <span className="rg-mono">{e.normalised.type}</span>
            <span className="rg-mono">external_id {e.normalised.externalId}</span>
            <span className="rg-mono">effective_at {formatUtc(e.normalised.effectiveAt)}</span>
            <span className="rg-mono">source {e.normalised.source}</span>
            <span className="rg-mono">raw_hash {e.normalised.rawHash}</span>
          </div>
        ) : (
          <span className="rg-sub">Not normalised</span>
        )}
      </td>
      <td>{e.workflow ? <WorkflowTag id={e.workflow} /> : <span className="rg-sub">none</span>}</td>
      <td className="rg-wide">
        <span className={`badge ${delivery.badge}`}>{delivery.label}</span>
        <span className="rg-sub">
          Retries {e.delivery.retries}, backoff {e.delivery.backoff}
          {e.delivery.reason ? `. ${e.delivery.reason}` : ''}
        </span>
      </td>
    </tr>
  );
}

export function Integrations() {
  const stats = eventStats();
  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Integrations</h1>
          <p className="page-subtitle">
            Three ports connect LedgerLens to a CRM, a valuation source and an accounting system. The CRM never approves; it only starts and receives tasks.
            These are seeded Sandbox payloads. Seeded demo data. Nothing here is processed live.
          </p>
        </div>
      </div>

      <section className="rg-ports" aria-label="Ports and adapters">
        {ports.map((p) => (
          <article className="card" key={p.id}>
            <div className="card-header">
              <h2 className="section-heading">{p.title}</h2>
              <span className="badge badge--info">{p.adapter}</span>
            </div>
            <div className="card-body">
              <p className="rg-sub">Adapter status: illustrative</p>
              <p className="rg-port-summary">{p.summary}</p>
              <ul className="rg-port-ops">
                {p.operations.map((o) => (
                  <li className="rg-port-op" key={o.name}>
                    <code>{o.name}</code>
                    <span>{o.note}</span>
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </section>

      <section className="card rg-card">
        <div className="card-header">
          <h2 className="section-heading">CRM mapping note</h2>
          <span className="badge badge--neutral">Documented, not built</span>
        </div>
        <div className="card-body">
          <ul className="rg-note-list">
            <li>A Salesforce Financial Services Cloud mapping is written down for the CRM port: household, task and note objects map to the same four operations.</li>
            <li>No adapter exists for it. No CRM vendor is chosen; that decision comes later.</li>
          </ul>
        </div>
      </section>

      <section className="card rg-card">
        <div className="card-header">
          <h2 className="section-heading">Event inbox (illustrative)</h2>
          <div className="rg-stats" data-testid="integration-event-stats">
            <span className="badge badge--neutral">{stats.received} received</span>
            <span className="badge badge--warn">{stats.failed} failed</span>
            <span className="badge badge--danger">{stats.deadLettered} dead-lettered</span>
            <span className="badge badge--ok">{stats.triggered} started a workflow</span>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table rg-table">
            <thead>
              <tr>
                <th>Received (UTC)</th>
                <th>Source</th>
                <th>HMAC</th>
                <th>Normalised event</th>
                <th>Workflow</th>
                <th>Retry state</th>
              </tr>
            </thead>
            <tbody>
              {events.map((e) => <EventRow key={e.id} e={e} />)}
            </tbody>
          </table>
        </div>
        <div className="card-footer">
          <p className="page-subtitle">Failed counts rejected signatures plus dead-lettered deliveries: {stats.received - events.filter((e) => e.hmac.result === 'verified').length} rejected and {stats.deadLettered} dead-lettered. A replay with a known idempotency key is ignored and does not start a second workflow.</p>
        </div>
      </section>
    </>
  );
}
