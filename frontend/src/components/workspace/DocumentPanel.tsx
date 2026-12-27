import { type ReactNode, useState } from 'react';

export interface PanelTab {
  id: string;
  label: string;
  content: ReactNode;
}

interface DocumentPanelProps {
  tabs: PanelTab[];
}

export function DocumentPanel({ tabs }: DocumentPanelProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  if (tabs.length === 0) return null;
  const active = tabs.find((t) => t.id === activeId) ?? tabs[0];
  return (
    <aside className="ws-panel card card--elevated" aria-label="Document details">
      <div className="audit-rail-bar ws-panel__head">
        <div className="audit-rail-selector">
          <label className="mono-label" htmlFor="ws-panel-select">Viewing</label>
          <div className="audit-rail-pill ws-panel__select-wrap">
            <select
              id="ws-panel-select"
              className="ws-panel__select"
              value={active.id}
              onChange={(event) => setActiveId(event.target.value)}
            >
              {tabs.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
            <svg
              width="11"
              height="11"
              viewBox="0 0 12 12"
              fill="none"
              aria-hidden="true"
              className="ws-panel__chevron"
            >
              <path
                d="M3 4.5l3 3 3-3"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>
      <div className="ws-pane">
        {active.content}
      </div>
    </aside>
  );
}
