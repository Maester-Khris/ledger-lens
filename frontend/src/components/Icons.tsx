type IconProps = {
  size?: number;
  className?: string;
};

const base16 = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 16 16',
  fill: 'none',
  'aria-hidden': true as const,
});

const base24 = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
});

export function DashboardIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base16(size)} className={className}>
      <rect x="2" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="9" y="2" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="2" y="9" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.4" />
      <rect x="9" y="9" width="5" height="5" rx="1" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function ChatIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base16(size)} className={className}>
      <path d="M2.5 3.5h11v7.5H6.8L3.5 13.5V11H2.5V3.5z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

export function DocumentsIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base16(size)} className={className}>
      <path d="M4 2.5h5.5L12.5 5.5v8H4v-11z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M9.5 2.5v3h3" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

export function LedgerIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base16(size)} className={className}>
      <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M2.5 6h11M6.5 6v7.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function ShieldIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base16(size)} className={className}>
      <path d="M8 2l5 2v3.8c0 3-2.1 5.1-5 6.2-2.9-1.1-5-3.2-5-6.2V4l5-2z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

export function WorkflowsIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base16(size)} className={className}>
      <circle cx="4" cy="4.5" r="1.8" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="12" cy="4.5" r="1.8" stroke="currentColor" strokeWidth="1.4" />
      <circle cx="8" cy="12" r="1.8" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.8 4.5h4.4M4.8 6.1L7.1 10.4M11.2 6.1l-2.3 4.3" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

export function SparkleIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base24(size)} className={className} fill="currentColor" stroke="none">
      <path d="M12 2l1.7 5.4L19 9l-5.3 1.6L12 16l-1.7-5.4L5 9l5.3-1.6z" />
      <path d="M19 15l.8 2.5L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.5z" />
    </svg>
  );
}

export function LockIcon({ size = 14, className }: IconProps) {
  return (
    <svg {...base16(size)} className={className}>
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function SearchIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base24(size)} className={className}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M20 20l-4.5-4.5" />
    </svg>
  );
}

export function UploadIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base16(size)} className={className}>
      <path d="M8 2.5v7.5M5.2 5.3L8 2.5l2.8 2.8M3 10.5v2.5h10v-2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PaperclipIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base24(size)} className={className}>
      <path d="M21 11.5L12.5 20a4.5 4.5 0 01-6.4-6.4L14.6 5a3 3 0 014.2 4.2l-8.4 8.4a1.5 1.5 0 01-2.1-2.1l7.8-7.7" />
    </svg>
  );
}

export function ArrowUpIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base24(size)} className={className}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 14, className }: IconProps) {
  return (
    <svg {...base24(size)} className={className}>
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export function CheckIcon({ size = 14, className }: IconProps) {
  return (
    <svg {...base16(size)} className={className}>
      <path d="M3 8.2l3.2 3.2L13 4.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function RefreshIcon({ size = 14, className }: IconProps) {
  return (
    <svg {...base24(size)} className={className}>
      <path d="M4 4v5h5" />
      <path d="M20 20v-5h-5" />
      <path d="M4.6 15A8 8 0 0019 8.6M19.4 9A8 8 0 005 15.4" />
    </svg>
  );
}

export function CopyIcon({ size = 14, className }: IconProps) {
  return (
    <svg {...base24(size)} className={className}>
      <rect x="9" y="9" width="11" height="11" rx="1.5" />
      <path d="M5 15V5a1 1 0 011-1h10" />
    </svg>
  );
}

export function ThumbUpIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base24(size)} className={className}>
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </svg>
  );
}

export function ThumbDownIcon({ size = 16, className }: IconProps) {
  return (
    <svg {...base24(size)} className={className}>
      <path d="M17 14V2" />
      <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
    </svg>
  );
}
