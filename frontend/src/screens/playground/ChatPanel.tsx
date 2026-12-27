import { useState } from 'react';
import type { ChatTurn } from './types';

/** Three questions asked of this decision. The answers are code-computed and cite the clause. */
export function ChatPanel({ turns }: { turns: ChatTurn[] }) {
  const [open, setOpen] = useState(0);
  if (turns.length === 0) return null;
  const t = turns[Math.min(open, turns.length - 1)];
  return (
    <section className="card pg-card" aria-label="Ask about this decision">
      <div className="card-body">
        <span className="eyebrow">Ask about this decision</span>
        <div className="pg-chips">
          {turns.map((q, i) => (
            <button
              key={q.question}
              type="button"
              className={`pg-chip${i === open ? ' pg-chip--on' : ''}`}
              aria-pressed={i === open}
              onClick={() => setOpen(i)}
            >
              {q.question}
            </button>
          ))}
        </div>
        <p className="pg-answer">{t.answer}</p>
        {t.citation ? (
          <blockquote className="pg-cite">
            <span className="eyebrow eyebrow--muted">Cited: page {t.citation.page}</span>
            {t.citation.text}
          </blockquote>
        ) : null}
      </div>
    </section>
  );
}
