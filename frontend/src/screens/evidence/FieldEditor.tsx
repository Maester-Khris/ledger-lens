import { useState, type FormEvent } from 'react';
import { EvidenceCard } from '../../components/shared/EvidenceCard';
import { StatusPill, type StatusVariant } from '../../components/StatusPill';
import { actions } from '../../data/store';
import type { ExtractedField } from '../../data/types';

function fieldStatusMeta(status: ExtractedField['status']): { label: string; variant: StatusVariant } {
  switch (status) {
    case 'accepted':
      return { label: 'accepted', variant: 'success' };
    case 'corrected':
      return { label: 'corrected', variant: 'accent' };
    case 'needs_review':
      return { label: 'needs review', variant: 'warning' };
  }
}

interface FieldEditorProps {
  proposalId: string;
  fields: ExtractedField[];
  disabled: boolean;
  activeClauseId: string | null;
  onHighlightClause: (clauseParaId: string, page: number | null) => void;
}

export function FieldEditor({
  proposalId,
  fields,
  disabled,
  activeClauseId,
  onHighlightClause,
}: FieldEditorProps) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  const dirtyFields = fields.filter(
    (f) => drafts[f.path] !== undefined && drafts[f.path] !== f.valueText,
  );

  function handleChange(path: string, value: string) {
    setError(null);
    setSavedCount(null);
    setDrafts((prev) => ({ ...prev, [path]: value }));
  }

  function handleReset() {
    setDrafts({});
    setError(null);
    setSavedCount(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (disabled || busy || dirtyFields.length === 0) return;
    setBusy(true);
    setError(null);
    setSavedCount(null);

    const applied: string[] = [];
    try {
      for (const field of dirtyFields) {
        await actions.correctField(proposalId, field.path, drafts[field.path]);
        applied.push(field.path);
      }
      setDrafts((prev) => {
        const next = { ...prev };
        for (const path of applied) delete next[path];
        return next;
      });
      setSavedCount(applied.length);
    } catch (err) {
      if (applied.length > 0) {
        setDrafts((prev) => {
          const next = { ...prev };
          for (const path of applied) delete next[path];
          return next;
        });
      }
      setError(err instanceof Error ? err.message : 'Could not apply correction');
    } finally {
      setBusy(false);
    }
  }

  return (
    <EvidenceCard
      title="AI-extracted fields"
      flush
      aside={<span className="badge badge--neutral">{fields.length} fields</span>}
    >
      <form onSubmit={handleSubmit}>
        <div className="field-list">
          {fields.map((field) => {
            const value = drafts[field.path] ?? field.valueText;
            const isDirty = drafts[field.path] !== undefined && drafts[field.path] !== field.valueText;
            const status = fieldStatusMeta(field.status);
            const inputId = `evidence-field-${field.path.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
            const clauseId = field.clauseParaId;
            const isActiveClause = clauseId !== null && activeClauseId === clauseId;

            return (
              <div
                key={field.path}
                className={`field-row${field.status === 'needs_review' ? ' field-row--warn' : ''}`}
              >
                <div className="field-row-head">
                  <div className="field-name-group">
                    <label htmlFor={inputId} className="field-name">
                      {field.label}
                    </label>
                    <span className="field-key">{field.path}</span>
                  </div>
                  <div className="field-status-group">
                    <span className="field-conf">{field.confidence}% conf.</span>
                    <StatusPill variant={status.variant}>{status.label}</StatusPill>
                  </div>
                </div>

                <div className="field-control-row">
                  <input
                    id={inputId}
                    type="text"
                    data-testid={`field-${field.path}`}
                    className={`form-input${isDirty ? ' field-input--dirty' : ''}`}
                    value={value}
                    onChange={(e) => handleChange(field.path, e.target.value)}
                    disabled={disabled || busy}
                  />
                  {clauseId ? (
                    <button
                      type="button"
                      className={`clause-anchor-btn${isActiveClause ? ' clause-anchor-btn--active' : ''}`}
                      onClick={() => onHighlightClause(clauseId, field.contractPage)}
                      aria-pressed={isActiveClause}
                    >
                      {field.contractPage ? `Highlight clause (p.${field.contractPage})` : 'Highlight clause'}
                    </button>
                  ) : (
                    <span className="field-source-tag">Seeded custodian feed</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {error && (
          <div className="evidence-alert-wrap">
            <p className="evidence-alert evidence-alert--error" role="alert">
              {error}
            </p>
          </div>
        )}

        {savedCount !== null && (
          <div className="evidence-alert-wrap">
            <p className="evidence-alert evidence-alert--success" role="status">
              Applied {savedCount === 1 ? '1 correction' : `${savedCount} corrections`}. Recompute updated and receipt recorded.
            </p>
          </div>
        )}

        <div className="card-footer">
          <span>
            {dirtyFields.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleReset}
                disabled={busy}
              >
                Reset edits
              </button>
            )}
          </span>
          <button
            type="submit"
            className={`btn ${dirtyFields.length > 0 ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            disabled={disabled || busy || dirtyFields.length === 0}
          >
            {busy ? 'Applying...' : 'Apply correction'}
          </button>
        </div>
      </form>
    </EvidenceCard>
  );
}
