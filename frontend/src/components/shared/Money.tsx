import { usd } from '../../data/recompute';

/** US dollars from integer cents, tabular monospace figures so columns line up. */
export function Money({ cents, className }: { cents: number; className?: string }) {
  return <span className={`money mono ${className ?? ''}`.trim()}>{usd(cents)}</span>;
}
