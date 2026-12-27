import type { ReactNode } from 'react';
import { usd } from '../../data/recompute';
import type { ScenarioStep } from './types';

type Of<K extends ScenarioStep['kind']> = Extract<ScenarioStep, { kind: K }>;

function Hash({ value }: { value: string }) {
  return <code className="hash-digest pg-hash" title={value}>{value.slice(0, 12)}…{value.slice(-6)}</code>;
}

function Pair({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="kv-row"><span className="kv-key">{k}</span><span className="kv-val">{children}</span></div>
  );
}

export function EventView({ s }: { s: Of<'event'> }) {
  return (
    <div className="pg-cols">
      <section className="pg-block">
        <h4 className="pg-block__h">Webhook received</h4>
        <Pair k="Source">{s.source}</Pair>
        <Pair k="Event type"><code>{s.eventType}</code></Pair>
        <Pair k="Signature check">
          <span className={`badge ${s.hmac.verified ? 'badge--ok' : 'badge--danger'}`}>
            {s.hmac.verified ? 'Verified' : 'Rejected'}
          </span>{' '}
          <span className="pg-muted">{s.hmac.algorithm}</span>
        </Pair>
        <h4 className="pg-block__h">Raw payload</h4>
        <pre className="code-block pg-pre">{s.rawPayload}</pre>
      </section>
      <section className="pg-block">
        <h4 className="pg-block__h">Normalised event</h4>
        <Pair k="type"><code>{s.normalised.type}</code></Pair>
        <Pair k="external_id"><code>{s.normalised.external_id}</code></Pair>
        <Pair k="effective_at"><code>{s.normalised.effective_at}</code></Pair>
        <Pair k="source"><code>{s.normalised.source}</code></Pair>
        <Pair k="raw_hash"><Hash value={s.normalised.raw_hash} /></Pair>
        <p className="pg-muted pg-note">Every system sends events in its own shape. LedgerLens turns each into this one shape and keeps the hash of what arrived.</p>
      </section>
    </div>
  );
}

export function DataView({ s }: { s: Of<'data'> }) {
  const sources = [s.crm, s.valuation];
  return (
    <div className="pg-cols">
      {sources.map((src) => (
        <section className="pg-block" key={src.label}>
          <h4 className="pg-block__h">{src.label} <span className="badge badge--neutral">Sandbox</span></h4>
          {src.rows.map((r) => <Pair key={r.k} k={r.k}>{r.v}</Pair>)}
          <Pair k="Snapshot hash"><Hash value={src.hash} /></Pair>
        </section>
      ))}
    </div>
  );
}

export function DocumentView({ s }: { s: Of<'document'> }) {
  return (
    <div className="pg-cols">
      <section className="pg-block pg-sheet" aria-label="Contract page">
        <div className="pg-sheet__head"><strong>{s.contractTitle}</strong><span className="pg-muted">Page {s.page}</span></div>
        {s.paragraphs.map((p) => (
          <div key={p.id} className={`pg-para${p.highlighted ? ' pg-para--hl' : ''}`}>
            {p.heading ? <div className="pg-para__h">{p.heading}</div> : null}
            <p>{p.text}</p>
            {p.highlighted ? <span className="pg-para__cite">Cited by the proposal</span> : null}
          </div>
        ))}
      </section>
      <section className="pg-block">
        <h4 className="pg-block__h">Fields the AI read</h4>
        <p className="pg-muted pg-note">Confidence floor: {s.floorPct}%. Below it, the proposal cannot go on.</p>
        {s.fields.map((f) => {
          const pct = Math.round(f.confidence * 100);
          return (
            <div key={f.label} className={`pg-field${f.belowFloor ? ' pg-field--low' : ''}`}>
              <div className="pg-field__top">
                <span>{f.label}</span>
                {f.belowFloor ? <span className="badge badge--danger">Below the floor</span> : null}
              </div>
              <div className="pg-field__value">{f.value}</div>
              <div className="pg-bar" role="img" aria-label={`Confidence ${pct}%`}>
                <span className={`pg-bar__fill${f.belowFloor ? ' pg-bar__fill--low' : ''}`} style={{ width: `${pct}%` }} />
                <span className="pg-bar__floor" style={{ left: `${s.floorPct}%` }} />
              </div>
              <div className="pg-muted pg-field__pct">{pct}%</div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

export function RecomputeView({ s, wrong }: { s: Of<'recompute'>; wrong?: { trace: string[]; varianceCents: number } }) {
  const trace = wrong ? wrong.trace : s.trace;
  const variance = wrong ? wrong.varianceCents : s.varianceCents;
  return (
    <div>
      <h4 className="pg-block__h">Code computes the amount in whole cents</h4>
      <ol className="pg-trace">
        {trace.map((line, i) => <li key={`${i}-${line}`}><code>{line}</code></li>)}
      </ol>
      <div className="pg-totals">
        {wrong ? null : (
          <>
            <div><span className="pg-muted">Expected</span><strong>{usd(s.expectedCents)}</strong></div>
            <div><span className="pg-muted">Billed</span><strong>{usd(s.billedCents)}</strong></div>
          </>
        )}
        <div><span className="pg-muted">Difference</span><strong className="pg-accent">{usd(variance)}</strong></div>
      </div>
      {s.note && !wrong ? <p className="callout pg-note">{s.note}</p> : null}
    </div>
  );
}

export function GateView({ s }: { s: Of<'gate'> }) {
  return (
    <div>
      <ul className="pg-checks">
        {s.checks.map((c) => (
          <li key={c.name} className={`pg-check pg-check--${c.passed ? 'pass' : 'fail'}`}>
            <span className={`badge ${c.passed ? 'badge--ok' : 'badge--danger'}`}>{c.passed ? 'Pass' : 'Fail'}</span>
            <div><strong>{c.name}</strong><div className="pg-muted">{c.detail}</div></div>
          </li>
        ))}
      </ul>
      {s.outcome === 'blocked' ? (
        <div className="pg-blocked" role="status">
          <strong>Blocked. The run ends here.</strong>
          <p>Nothing is computed, signed or posted. The item goes to manual entry: {s.routedTo}.</p>
        </div>
      ) : (
        <p className="callout pg-note">All checks pass. The proposal goes to a person.</p>
      )}
    </div>
  );
}

export function SignoffView({ s, children }: { s: Of<'signoff'>; children?: ReactNode }) {
  const people = [
    { role: 'Initiator', p: s.initiator },
    { role: 'Approver', p: s.approver },
    ...(s.second ? [{ role: 'Second approver', p: s.second }] : []),
  ];
  return (
    <div>
      <div className="pg-people">
        {people.map(({ role, p }) => (
          <div className="pg-person" key={role}>
            <span className="eyebrow">{role}</span>
            <strong>{p.name}</strong>
            <span className="pg-muted">{p.role}</span>
          </div>
        ))}
      </div>
      <p className="pg-note pg-muted">
        Different people, always: the person who starts a decision cannot approve it.
        {s.dualControl && s.thresholdCents ? ` The amount is above ${usd(s.thresholdCents)}, so a second approver is required (dual control).` : ''}
      </p>
      {children}
    </div>
  );
}

export function WritebackView({ s }: { s: Of<'writeback'> }) {
  return (
    <div>
      <div className="pg-cols">
        <section className="pg-block">
          <h4 className="pg-block__h">QuickBooks Sandbox <span className="badge badge--neutral">Sandbox</span></h4>
          <Pair k="Object">{s.qbo.object}</Pair>
          <Pair k="Id"><code>{s.qbo.id}</code></Pair>
          <Pair k="Amount">{usd(s.qbo.amountCents)}</Pair>
          <Pair k="Idempotency key"><code>{s.qbo.idempotencyKey}</code></Pair>
          <p className="pg-muted pg-note">Sending the same key twice posts once.</p>
        </section>
        <section className="pg-block">
          <h4 className="pg-block__h">HubSpot Sandbox <span className="badge badge--neutral">Sandbox</span></h4>
          <Pair k="Task"><code>{s.crm.taskId}</code></Pair>
          <p className="pg-quote">{s.crm.taskText}</p>
          <Pair k="Note"><code>{s.crm.noteId}</code></Pair>
          <p className="pg-quote">{s.crm.noteText}</p>
        </section>
      </div>
      <p className="callout pg-note">{s.note} The CRM never approves.</p>
    </div>
  );
}
