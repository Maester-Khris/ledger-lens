import type { ReactNode } from 'react';
import './StatusPill.css';

export type StatusVariant = 'success' | 'warning' | 'error' | 'neutral' | 'accent' | 'purple';

const VARIANT_CLASS: Record<StatusVariant, string> = {
  success: 'badge--ok',
  warning: 'badge--warn',
  error: 'badge--danger',
  neutral: 'badge--neutral',
  accent: 'badge--info',
  purple: 'badge--info',
};

type StatusPillProps = {
  variant: StatusVariant;
  children: ReactNode;
  dot?: boolean;
};

export function StatusPill({ variant, children, dot = false }: StatusPillProps) {
  // Dot badges use the pill radius to match redesign status indicators.
  return (
    <span className={`badge ${VARIANT_CLASS[variant]}${dot ? ' badge--pill' : ''} status-pill`}>
      {dot && <span className="badge-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
