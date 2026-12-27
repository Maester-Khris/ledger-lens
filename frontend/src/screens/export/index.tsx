import { useEffect, useMemo, useState } from 'react';
import { actions, useStore } from '../../data/store';
import type { ExportBundle, ExportScope, WorkflowId } from '../../data/types';
import { downloadZip } from '../../lib/zip/download';
import { HOUSEHOLDS, householdForContract, householdForPosting, householdForProposal, householdForReceipt } from '../../data/scope';
import { useScope } from '../../lib/scope';
import { WorkflowTag } from '../../components/WorkflowTag';
import { EXAMINER_CHECKS, EXPORT_MANIFEST, SEEDED_PAST_EXPORTS } from '../../data/seed/export-manifest';
import './Export.css';

const ALL: WorkflowId[] = ['wf1', 'wf2', 'wf3'];

/** The stored export scope also records which households went in (the shared type does not know this field). */
type ScopedExport = ExportScope & { households?: string[] };

export function ExaminerExport() {
  const workflows = useStore((s) => s.workflows);
  const history = useStore((s) => s.exports);
  const proposals = useStore((s) => s.proposals);
  const contracts = useStore((s) => s.contracts);
  const postings = useStore((s) => s.postings);
  const receipts = useStore((s) => s.receipts);
  const scope = useScope();
  // The picker starts at the current scope: the selected household, or every household this role can access.
  const scopeIds = useMemo(() => (scope.householdId ? [scope.householdId] : scope.visibleIds), [scope.householdId, scope.visibleIds]);
  const [pickedHouseholds, setPickedHouseholds] = useState<string[]>(scopeIds);
  useEffect(() => setPickedHouseholds(scopeIds), [scopeIds]);
  const [from, setFrom] = useState('2026-01-01');
  const [to, setTo] = useState('2026-12-31');
  const [picked, setPicked] = useState<WorkflowId[]>(ALL);
  const [bundle, setBundle] = useState<ExportBundle | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const rows = [
    ...history.map((h) => ({ id: h.id, createdAt: h.createdAt, from: h.scope.from, to: h.scope.to, workflows: h.scope.workflows, fileCount: h.fileCount, households: (h.scope as ScopedExport).households })),
    ...SEEDED_PAST_EXPORTS.filter((x) => !history.some((h) => h.id === x.id)).map((x) => ({ ...x, households: undefined as string[] | undefined })),
  ].filter((h) => !h.households || h.households.some((id) => scope.visibleIds.includes(id)));
  const householdsText = (ids: string[] | undefined): string => {
    if (!ids) return 'All';
    if (ids.length === HOUSEHOLDS.length) return `All ${ids.length} households`;
    return ids.map((id) => HOUSEHOLDS.find((h) => h.id === id)?.name ?? id).join(', ');
  };

  // Manifest counts for the households picked (seeded data).
  const counts = useMemo(() => {
    const ids = new Set(pickedHouseholds);
    const real = proposals.filter((p) => !p.extra?.historical);
    return {
      agreements: contracts.filter((c) => ids.has(householdForContract(c.id)?.id ?? '')).length,
      proposals: real.filter((p) => ids.has(householdForProposal(p)?.id ?? '')).length,
      receipts: Object.values(receipts).flat().filter((r) => ids.has(householdForReceipt(r, { proposals })?.id ?? '')).length,
      postings: postings.filter((p) => ids.has(householdForPosting(p, { proposals })?.id ?? '')).length,
    };
  }, [pickedHouseholds, proposals, contracts, receipts, postings]);
  const pickedNames = pickedHouseholds.length === scope.visibleIds.length
    ? `all ${pickedHouseholds.length} households you can access`
    : HOUSEHOLDS.filter((h) => pickedHouseholds.includes(h.id)).map((h) => h.name).join(', ');
  const toggleHousehold = (id: string) => setPickedHouseholds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const nameOf = (id: WorkflowId) => workflows.find((w) => w.id === id)?.name ?? id;
  const toggle = (id: WorkflowId) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const filename = bundle ? `ledgerlens-${bundle.id}.zip` : 'ledgerlens-export.zip';
  const valid = picked.length > 0 && pickedHouseholds.length > 0 && from <= to;

  async function generate() {
    setBusy(true);
    setError('');
    try {
      setBundle(await actions.generateExport({ from, to, workflows: picked, households: pickedHouseholds } as ScopedExport));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not build the bundle');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="app-page-header">
        <div className="app-page-header-copy">
          <h1 className="page-title">Examiner export</h1>
          <p className="page-subtitle">An examiner can verify every AI decision without trusting LedgerLens. Each zip bundles the hash-chained receipts, human sign-offs, recompute worksheets, and an offline verifier script (ledgerlens verify).</p>
          <p className="mono-label" data-testid="page-scope-line">Showing: {scope.label}</p>
        </div>
      </div>

      <div className="export-layout">
        <section className="card card--elevated">
          <div className="card-header">
            <h2 className="section-heading">Scope</h2>
          </div>

          <form
            className="export-form-body"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid && !busy) void generate();
            }}
          >
            <div className="export-dates">
              <div className="form-field">
                <label htmlFor="export-from" className="form-label">From</label>
                <input
                  id="export-from"
                  type="date"
                  className="form-input"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label htmlFor="export-to" className="form-label">To</label>
                <input
                  id="export-to"
                  type="date"
                  className="form-input"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </div>
            </div>

            <div className="export-wf-group" role="group" aria-labelledby="export-workflows-label">
              <div id="export-workflows-label" className="form-label">Workflows</div>
              <div className="export-check-list">
                {ALL.map((id) => (
                  <label key={id} className="export-check-row">
                    <input
                      type="checkbox"
                      className="export-checkbox"
                      checked={picked.includes(id)}
                      onChange={() => toggle(id)}
                    />
                    <span>{nameOf(id)}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="export-wf-group" role="group" aria-labelledby="export-households-label">
              <div id="export-households-label" className="form-label">Households</div>
              <div className="filter-pills" data-testid="export-households">
                {scope.visible.map((h) => {
                  const on = pickedHouseholds.includes(h.id);
                  return (
                    <button
                      key={h.id}
                      type="button"
                      className={`filter-pill${on ? ' is-active' : ''}`}
                      aria-pressed={on}
                      data-testid={`export-household-${h.id}`}
                      onClick={() => toggleHousehold(h.id)}
                    >
                      {h.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {!valid ? <p className="export-alert" role="alert">Pick at least one household, at least one workflow and a start date on or before the end date.</p> : null}
            {error ? <p className="export-alert" role="alert">{error}</p> : null}
          </form>

          <div className="card-footer">
            <button type="button" className="btn btn-primary" onClick={generate} disabled={busy || !valid}>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 2.5v7.5M5.2 7.2L8 10l2.8-2.8M3 11.5v2h10v-2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Generate bundle</span>
            </button>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="section-heading">Past exports</h2>
            <span className="badge badge--neutral">Seeded, illustrative</span>
          </div>

          {rows.length === 0 ? (
            <div className="empty-archive">
              <span className="empty-archive-emblem" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                  <path d="M4 7.5h16v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-11z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  <path d="M3 4.5h18v3H3v-3z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  <path d="M9.5 12.5h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </span>
              <p className="empty-archive-text">No exports yet.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Export</th>
                    <th scope="col">Created</th>
                    <th scope="col">Range</th>
                    <th scope="col">Households</th>
                    <th scope="col">Workflows</th>
                    <th scope="col" className="col-num">Files</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((h) => (
                    <tr key={h.id}>
                      <td className="mono">{h.id}</td>
                      <td className="col-ts">{h.createdAt.slice(0, 16).replace('T', ' ')}</td>
                      <td className="mono">{h.from} to {h.to}</td>
                      <td data-testid={`export-row-households-${h.id}`}>{householdsText(h.households)}</td>
                      <td><span className="export-tags">{h.workflows.map((w) => <WorkflowTag key={w} id={w} />)}</span></td>
                      <td className="num col-num">{h.fileCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="card" data-testid="export-contents">
        <div className="card-header">
          <h2 className="section-heading">What the bundle contains</h2>
          <span className="badge badge--neutral">Before you generate</span>
        </div>
        <p className="page-subtitle" data-testid="export-counts" style={{ padding: '0 var(--space-5, 20px)' }}>
          For {pickedNames}: agreements {counts.agreements}, proposals {counts.proposals}, receipts {counts.receipts}, postings {counts.postings} (seeded demo data).
        </p>
        <div className="export-manifest">
          {EXPORT_MANIFEST.map((g) => (
            <div key={g.id} className="export-manifest-group">
              <h3 className="export-manifest-title">{g.title}</h3>
              <dl className="export-manifest-list">
                {g.entries.map((e) => (
                  <div key={e.path} className="export-manifest-row">
                    <dt className="mono">{e.path}</dt>
                    <dd>{e.proves}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2 className="section-heading">What an examiner checks with ledgerlens verify</h2>
        </div>
        <ol className="export-checks">
          {EXAMINER_CHECKS.map((c) => <li key={c.id}>{c.text}</li>)}
        </ol>
      </section>

      {/* Generated bundle preview renders below the two-column scope/history grid so initial layout matches export.html. */}
      {bundle ? (
        <section className="card card--elevated">
          <div className="card-header">
            <h2 className="section-heading">Bundle {bundle.id}</h2>
            <span className="badge badge--neutral">{bundle.files.length} files</span>
            <span className="badge badge--neutral" data-testid="bundle-households">{householdsText((bundle.scope as ScopedExport).households)}</span>
          </div>

          <div className="export-bundle-body">
            <ul className="export-files" data-testid="bundle-manifest">
              {bundle.files.map((f) => <li key={f.path}>{f.path}</li>)}
            </ul>

            <div className="export-bundle-cli">
              <p className="export-cli-label">Verify the chains offline without trusting LedgerLens (the zip also includes verify.mjs):</p>
              <pre className="code-block" tabIndex={0}>ledgerlens verify --bundle {filename}</pre>
            </div>
          </div>

          <div className="card-footer">
            <button type="button" className="btn btn-primary" onClick={() => downloadZip(filename, bundle.files)}>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 2.5v7.5M5.2 7.2L8 10l2.8-2.8M3 11.5v2h10v-2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Download bundle</span>
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}
