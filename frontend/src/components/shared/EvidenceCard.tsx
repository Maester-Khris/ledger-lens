import type { ReactNode } from 'react';

/** A titled bordered block used across screens for evidence, traces and summaries. */
export function EvidenceCard({
  title,
  aside,
  children,
  testId,
  className,
  flush = false,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  testId?: string;
  className?: string;
  /** Omit .card-body padding when children supply their own row/table insets. */
  flush?: boolean;
}) {
  return (
    <section className={`card${className ? ` ${className}` : ''}`} data-testid={testId}>
      <div className="card-header">
        <h2 className="section-heading">{title}</h2>
        {aside}
      </div>
      {flush ? children : <div className="card-body">{children}</div>}
    </section>
  );
}
