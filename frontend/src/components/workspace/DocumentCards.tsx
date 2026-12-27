import type { DocumentSummary } from '../../api';

interface DocumentCardsProps {
  documents: DocumentSummary[];
  selectedId: string | null;
  onSelect(id: string | null): void;
}

export function DocumentCards({ documents, selectedId, onSelect }: DocumentCardsProps) {
  const ready = documents.filter((d) => d.status === 'ready');
  if (ready.length === 0) return <p className="ws-empty">No indexed contracts yet.</p>;
  return (
    <div className="contract-gallery" role="list" aria-label="Choose a contract to ask about">
      {ready.map((d) => {
        const selected = d.id === selectedId;
        return (
          <button
            key={d.id}
            type="button"
            role="listitem"
            aria-pressed={selected}
            className={`contract-card ws-contract-card${selected ? ' ws-contract-card--selected' : ''}`}
            onClick={() => onSelect(selected ? null : d.id)}
          >
            <span className="ws-contract-card-body">
              <span className="contract-card-title ws-block">{d.title}</span>
              {d.description && <span className="contract-card-terms ws-block">{d.description}</span>}
            </span>
            <span className="contract-card-meta ws-block">{d.page_count} pages · v{d.version}</span>
          </button>
        );
      })}
    </div>
  );
}
