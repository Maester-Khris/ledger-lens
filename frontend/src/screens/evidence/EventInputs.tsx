import { useEffect, useState } from 'react';
import { EvidenceCard } from '../../components/shared/EvidenceCard';
import { Money } from '../../components/shared/Money';
import { daysBetween, PROPOSAL_GOVERNANCE, quarterEndIso, type CrmEventSeed } from '../../data/seed/governance';
import type { Proposal } from '../../data/types';
import { daysInQuarter } from '../../lib/calc';
import { canonicalize, sha256Hex } from '../../lib/hash';

/** The frozen snapshot that is hashed. Strings and whole-cent integers only. */
function snapshotPayload(proposal: Proposal, ev: CrmEventSeed): Record<string, unknown> {
  const base = {
    source: ev.source,
    eventType: ev.eventType,
    externalId: ev.externalId,
    effectiveDate: ev.effectiveDate,
  };
  if (proposal.inputs.kind === 'wf2') return { ...base, prepaidCents: ev.prepaidCents ?? 0 };
  if (proposal.inputs.kind === 'wf3') {
    return {
      ...base,
      householdGroupId: ev.householdGroupId ?? '',
      accounts: proposal.inputs.accounts.map((a) => ({ id: a.id, aumCents: a.aumCents })),
    };
  }
  return base;
}

function useSnapshotHash(payload: Record<string, unknown>): string | null {
  const key = canonicalize(payload);
  const [state, setState] = useState<{ key: string; hash: string } | null>(null);
  useEffect(() => {
    let live = true;
    sha256Hex(key)
      .then((hash) => {
        if (live) setState({ key, hash });
      })
      .catch(() => {
        if (live) setState({ key, hash: 'unavailable in this browser' });
      });
    return () => {
      live = false;
    };
  }, [key]);
  return state && state.key === key ? state.hash : null;
}

function EventInputsBody({ proposal, ev }: { proposal: Proposal; ev: CrmEventSeed }) {
  const hash = useSnapshotHash(snapshotPayload(proposal, ev));
  const { inputs } = proposal;

  return (
    <>
      <div className="evg-grid evg-grid--event">
        <div className="evg-cell">
          <span className="mono-label">Event type</span>
          <span className="evg-val evg-val--wrap">{ev.eventType}</span>
          <span className="evg-sub">{ev.source}</span>
        </div>
        <div className="evg-cell">
          <span className="mono-label">External id</span>
          <span className="evg-val evg-val--mono" data-testid="event-external-id">{ev.externalId}</span>
        </div>
        <div className="evg-cell">
          <span className="mono-label">Effective date</span>
          <span className="evg-val" data-testid="event-effective-date">{ev.effectiveDate}</span>
        </div>
      </div>

      <div className="table-wrap evg-snapshot">
        <table className="data-table data-table--responsive data-table--labeled" data-testid="event-snapshot">
          <thead>
            <tr>
              <th>Snapshot row</th>
              <th className="col-num">Value</th>
            </tr>
          </thead>
          <tbody>
            {inputs.kind === 'wf2' && (
              <>
                <tr>
                  <td data-label="ROW">Prepaid quarterly fee (billing snapshot)</td>
                  <td data-label="VALUE" className="num col-num">
                    <Money cents={ev.prepaidCents ?? 0} />
                  </td>
                </tr>
                <tr>
                  <td data-label="ROW">Quarter</td>
                  <td data-label="VALUE" className="num col-num">
                    Q{inputs.quarter} {inputs.year} ({daysInQuarter(inputs.year, inputs.quarter)} days)
                  </td>
                </tr>
                <tr>
                  <td data-label="ROW">Days remaining counted from the effective date</td>
                  <td data-label="VALUE" className="num col-num">
                    {daysBetween(ev.effectiveDate, quarterEndIso(inputs.year, inputs.quarter))}
                    {daysBetween(ev.effectiveDate, quarterEndIso(inputs.year, inputs.quarter)) === inputs.daysRemaining
                      ? ' (matches the extracted value)'
                      : ` (extracted value is ${inputs.daysRemaining})`}
                  </td>
                </tr>
              </>
            )}
            {inputs.kind === 'wf3' && (
              <>
                <tr>
                  <td data-label="ROW">Household group</td>
                  <td data-label="VALUE" className="num col-num">{ev.householdGroupId ?? 'Not recorded'}</td>
                </tr>
                {inputs.accounts.map((acct) => (
                  <tr key={acct.id}>
                    <td data-label="ROW">
                      <div className="ledger-acct-name">{acct.name}</div>
                      <div className="ledger-acct-id">{acct.id}</div>
                    </td>
                    <td data-label="VALUE" className="num col-num">
                      <Money cents={acct.aumCents} />
                    </td>
                  </tr>
                ))}
              </>
            )}
          </tbody>
          {inputs.kind === 'wf3' && (
            <tfoot>
              <tr>
                <td>Household billable AUM</td>
                <td data-label="VALUE" className="num col-num">
                  <Money cents={inputs.accounts.reduce((sum, a) => sum + a.aumCents, 0)} />
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="evg-hash">
        <span className="mono-label">Snapshot hash (SHA-256)</span>
        <code className="evg-hash-val" data-testid="event-hash">{hash ?? 'computing'}</code>
      </div>
    </>
  );
}

/** CRM event and snapshot as structured inputs. Shown for WF2 and WF3 proposals only. */
export function EventInputs({ proposal }: { proposal: Proposal }) {
  const ev = PROPOSAL_GOVERNANCE[proposal.id]?.crmEvent;
  if (!ev || proposal.inputs.kind === 'wf1') return null;
  return (
    <EvidenceCard
      title="Event inputs"
      testId="event-inputs"
      flush
      aside={<span className="badge badge--neutral">{ev.source}</span>}
    >
      <EventInputsBody proposal={proposal} ev={ev} />
    </EvidenceCard>
  );
}
