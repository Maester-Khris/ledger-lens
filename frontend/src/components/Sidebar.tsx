import type { ComponentType } from 'react';
import { Link, NavLink } from 'react-router';
import { type ApiHealth, useApiHealth } from '../lib/useApiHealth';
import {
  ChatIcon,
  CheckIcon,
  DashboardIcon,
  DocumentsIcon,
  LedgerIcon,
  LockIcon,
  RefreshIcon,
  SearchIcon,
  ShieldIcon,
  SparkleIcon,
  UploadIcon,
  WorkflowsIcon,
} from './Icons';
import { BrandMark } from './BrandMark';

type NavItem = {
  to: string;
  label: string;
  icon: ComponentType<{ size?: number; className?: string }>;
};

const LIVE_ROUTES = new Set(['/dashboard', '/review', '/chat', '/documents', '/ledger']);

const HEALTH_LABEL: Record<ApiHealth, string> = {
  checking: 'Checking API…',
  connected: 'API connected',
  unreachable: 'API unreachable',
};

/** Four groups. Labels render as .app-nav-label inside the one nav so the mobile strip stays a single row. */
const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: 'Try', items: [{ to: '/playground', label: 'Playground', icon: SparkleIcon }] },
  {
    label: 'Govern',
    items: [
      { to: '/review', label: 'Sign-off queue', icon: CheckIcon },
      { to: '/receipts', label: 'Receipts', icon: LockIcon },
      { to: '/assurance', label: 'Assurance', icon: ShieldIcon },
      { to: '/workflows', label: 'Workflows & versions', icon: WorkflowsIcon },
      { to: '/registry', label: 'Registry', icon: SearchIcon },
      { to: '/access-log', label: 'Access log', icon: LockIcon },
      { to: '/export', label: 'Export', icon: UploadIcon },
    ],
  },
  {
    label: 'Evidence & records',
    items: [
      { to: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
      { to: '/documents', label: 'Documents', icon: DocumentsIcon },
      { to: '/ledger', label: 'Ledger', icon: LedgerIcon },
      { to: '/chat', label: 'Chat', icon: ChatIcon },
      { to: '/integrations', label: 'Integrations', icon: RefreshIcon },
    ],
  },
  {
    label: 'About',
    items: [
      { to: '/where-it-sits', label: 'Where it sits', icon: ShieldIcon },
      { to: '/engineering', label: 'Engineering write-up', icon: DocumentsIcon },
      { to: '/runbook', label: 'Runbook', icon: CheckIcon },
      { to: '/evals', label: 'Evals', icon: LedgerIcon },
      { to: '/trust', label: 'Trust', icon: LockIcon },
      { to: '/status', label: 'Status', icon: RefreshIcon },
      { to: '/changelog', label: 'Changelog', icon: DocumentsIcon },
    ],
  },
];

export function Sidebar() {
  const health = useApiHealth();
  return (
    <aside className="app-sidebar">
      <div className="app-sidebar-head">
        <Link to="/" className="brand">
          <BrandMark />
          <span>LedgerLens</span>
        </Link>
      </div>

      <div className="app-sidebar-body">
        <nav className="app-nav" aria-label="Navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="app-nav-group" style={{ display: 'contents' }}>
              <div className="app-nav-label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                const planned = !LIVE_ROUTES.has(item.to);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) => `app-nav-item${isActive ? ' is-active' : ''}`}
                  >
                    <Icon size={16} />
                    <span>{item.label}</span>
                    {planned && <span className="nav-planned-tag">PLANNED</span>}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      <div className="app-sidebar-footer">
        <div className="tenant-name">Demo workspace</div>
        <div className="status-inline" role="status">
          <span className={`sidebar__status-dot sidebar__status-dot--${health}`} aria-hidden="true" />
          <span>{HEALTH_LABEL[health]}</span>
        </div>
      </div>
    </aside>
  );
}
