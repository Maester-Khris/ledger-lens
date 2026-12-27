import { Link } from 'react-router';
import { useStore } from '../../data/store';

const GOVERNANCE_FRAMING: Record<string, { capability: string; lead: string }> = {
  'v1.4': {
    capability: 'Proposal revalidation',
    lead: 'Tightened extraction revalidation before calculator recompute. Advisory-fee detail:',
  },
  'v1.3': {
    capability: 'Policy Gate escalation',
    lead: 'Added an automatic escalation gate for silent contract terms. Advisory-fee detail:',
  },
  'v1.2': {
    capability: 'Pre-compute input validation',
    lead: 'Required structured exclusion checks before code computes an amount. Advisory-fee detail:',
  },
  'v1.1': {
    capability: 'Receipts & offline verify',
    lead: 'Added tamper-evident decision receipts and offline verification. Workflow detail:',
  },
  'v1.0': {
    capability: 'Core governance loop',
    lead: 'Shipped the propose, compute, and human sign-off loop on advisory-fee workflows. Release detail:',
  },
};

function renderReleaseDetail(detail: string) {
  // Highlight the offline verifier command as inline code.
  const normalized = detail.replace(/node verify\.mjs/g, 'ledgerlens verify');
  const parts = normalized.split(/(ledgerlens verify)/g);
  if (parts.length === 1) return normalized;
  return parts.map((part, idx) =>
    part === 'ledgerlens verify' ? (
      <code className="inline-code" key={idx}>
        {part}
      </code>
    ) : (
      part
    ),
  );
}

export function ChangelogPage() {
  const entries = useStore((s) => s.changelog);

  return (
    <main>
      <section className="pub-banner">
        <div className="pub-container">
          <div className="pub-banner-inner">
            <div className="pub-banner-top">
              <h1 className="pub-banner-title">Governance changelog</h1>
              <span className="pub-banner-pill pub-banner-pill--neutral">
                {entries.length} {entries.length === 1 ? 'ILLUSTRATIVE RELEASE' : 'ILLUSTRATIVE RELEASES'}
              </span>
            </div>
            <p className="pub-banner-lead">
              Releases framed by the governance capability changed — gates, revalidation, receipts,
              and offline verify — with advisory-fee workflow details second. Seeded demo data.
              Figures and dates on this page are illustrative.
            </p>
          </div>
        </div>
      </section>

      <div className="pub-container">
        <div className="pub-main">
          <section className="release-timeline">
            {entries.map((entry, idx) => {
              const isLatest = idx === 0;
              const isInitial = idx === entries.length - 1 && entries.length > 1;
              const versionLabel = entry.version.toUpperCase();
              const framing = GOVERNANCE_FRAMING[entry.version];
              return (
                <article
                  className="release-entry"
                  key={entry.version}
                  data-testid="changelog-entry"
                >
                  <div className="release-rail">
                    {isLatest ? (
                      <span className="badge badge--ok badge--pill">
                        <span className="badge-dot" aria-hidden="true" />
                        <span>{versionLabel}</span>
                      </span>
                    ) : (
                      <span
                        className={`badge ${isInitial ? 'badge--neutral' : 'badge--info'} badge--pill`}
                      >
                        {versionLabel}
                      </span>
                    )}
                    <time className="release-date" dateTime={entry.date}>
                      {entry.date} (illustrative)
                    </time>
                  </div>
                  <div className={`release-card${isLatest ? ' release-card--latest' : ''}`}>
                    <h2 className="release-title">
                      {entry.version}: {framing ? `${framing.capability} — ${entry.title}` : entry.title}
                    </h2>
                    <p className="release-body">
                      {framing ? `${framing.lead} ` : ''}
                      {renderReleaseDetail(entry.detail)}
                    </p>
                    {entry.evalDelta && (
                      <div className="release-delta">
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <path
                            d="M3.5 8.2l2.8 2.8L12.5 5"
                            stroke="currentColor"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span>{entry.evalDelta} (illustrative)</span>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </section>

          <nav className="pub-crosslinks" aria-label="Related public pages">
            <Link to="/evals" className="pub-crosslink-card">
              <span>See how the AI part is measured on /evals</span>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M3.5 8h9M9 4.5L12.5 8 9 11.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
            <Link to="/status" className="pub-crosslink-card">
              <span>View illustrative governance status and pipeline timings on /status</span>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M3.5 8h9M9 4.5L12.5 8 9 11.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
          </nav>
        </div>
      </div>
    </main>
  );
}
