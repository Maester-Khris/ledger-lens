interface BrandMarkProps {
  size?: number;
  className?: string;
  variant?: 'dark' | 'light';
}

// Inline emerald ledger mark; decorative — product name is always beside it.
export function BrandMark({ size, className, variant = 'dark' }: BrandMarkProps) {
  const iconSize = size ? Math.round((size * 15) / 26) : 15;
  const classes = ['brand-mark', variant === 'light' ? 'brand-mark--light' : '', className ?? '']
    .filter(Boolean)
    .join(' ');

  return (
    <span
      className={classes}
      style={size ? { width: size, height: size } : undefined}
      aria-hidden="true"
    >
      <svg width={iconSize} height={iconSize} viewBox="0 0 16 16" fill="none">
        <path
          d="M3 3.5h10M3 8h6.5M3 12.5h10"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="12.5" cy="8" r="1.5" fill="currentColor" />
      </svg>
    </span>
  );
}
