import { Link } from 'react-router';
import { useStore } from '../../data/store';

function meterTone(value: number): 'ok' | 'info' | 'warn' {
  // Aligns meter color bands with evals.html (>=95% emerald, 90-94.9% info, <90% warning).
  if (value >= 95) return 'ok';
  if (value >= 90) return 'info';
  return 'warn';
}

export function EvalsPage() {
  const evals = useStore((s) => s.evals);
  const evaluatedAt =
    typeof evals.extra?.evaluatedAt === 'string' ? evals.extra.evaluatedAt : '2026-11-18';

  return (
    <main>
      <section className="pub-banner">
        <div className="pub-container">
          <div className="pub-banner-inner">
            <div className="pub-banner-top">
              <h1 className="pub-banner-title">How the AI part is measured</h1>
              <span className="pub-banner-pill pub-banner-pill--neutral">
                BENCHMARK RUN {evaluatedAt.toUpperCase()}
              </span>
            </div>
            <p className="pub-banner-lead">
              The AI only proposes; code computes every amount and a person signs off. This page
              reports how the AI extraction and chat steps score across 102 synthetic US SEC
              advisory agreements, with weak results kept visible alongside dated fixes.
            </p>
          </div>
        </div>
      </section>

      <div className="pub-container">
        <div className="pub-main">
          <section className="notice-banner">
            <span className="notice-banner-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                <path
                  d="M2.5 4h11M2.5 8h7M2.5 12h9"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <p className="notice-banner-body">
              <strong>Two separate datasets, never blended:</strong> Structured field extraction
              (102 contracts) and corpus-wide chat (277 cases) measure different AI steps and are
              never combined into one headline score. Weak figures (79.4% citation-grounded chat
              accuracy and 55.0% false-premise refusal) stay published under their dataset labels.
            </p>
          </section>

          <section className="grid-2" aria-label="Evaluation datasets">
            {evals.datasets.map((ds) => {
              const isExtraction = ds.id.includes('extraction');
              return (
                <article
                  className={`card card--elevated ${isExtraction ? 'benchmark-card--extraction' : 'benchmark-card--chat'}`}
                  key={ds.id}
                  data-testid="eval-dataset"
                >
                  <div className="card-header">
                    <h2 className="section-heading">{ds.label}</h2>
                    <span className={`badge ${isExtraction ? 'badge--ok' : 'badge--info'}`}>
                      {ds.cases} {isExtraction ? 'CONTRACTS' : 'CASES'}
                    </span>
                  </div>

                  <div className="eval-meter-list">
                    {ds.metrics.map((metric) => {
                      const tone = meterTone(metric.value);
                      const width = Math.min(100, Math.max(0, metric.value));
                      return (
                        <div className="eval-meter" key={metric.name}>
                          <div className="eval-meter-head">
                            <span className="eval-meter-label">{metric.name}</span>
                            <span className={`eval-meter-val eval-meter-val--${tone}`}>
                              {metric.value.toFixed(1)}
                              {metric.unit}
                            </span>
                          </div>
                          <div className="eval-meter-track" aria-hidden="true">
                            <div
                              className={
                                tone === 'ok'
                                  ? 'eval-meter-fill'
                                  : `eval-meter-fill eval-meter-fill--${tone}`
                              }
                              style={{ width: `${width.toFixed(1)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {ds.note && (
                    <div className="card-footer">
                      <span className="inspector-muted-note">{ds.note}</span>
                    </div>
                  )}
                </article>
              );
            })}
          </section>

          <section className="card card--elevated">
            <div className="card-header">
              <h2 className="section-heading">Known weaknesses and dated fixes</h2>
              <span className="badge badge--warn badge--pill">
                <span className="badge-dot" aria-hidden="true" />
                <span>TRACKED OPENLY</span>
              </span>
            </div>

            <div className="weakness-list" data-testid="weakness">
              {evals.weaknesses.map((w) => (
                <article className="weakness-item" key={w.title}>
                  <div className="weakness-head">
                    <h3 className="weakness-title">{w.title}</h3>
                    <span className="badge badge--warn">{w.value.toUpperCase()}</span>
                  </div>
                  <p className="weakness-body">{w.fix}</p>
                  <div className="weakness-target">Target fix date: {w.fixDate}</div>
                </article>
              ))}
            </div>

            <div className="card-footer">
              <Link to="/changelog" className="action-link">
                <span>See how past governance releases moved these numbers in /changelog</span>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M3.5 8h9M9 4.5L12.5 8 9 11.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
