import { useMemo, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useParams } from 'react-router';
import { useStore } from '../data/store';
import { useScope } from '../lib/scope';
import { Sidebar } from './Sidebar';
import './AppShell.css';

const ROUTE_TITLES: Record<string, string> = {
  '/review': 'Review queue',
  '/chat': 'Chat',
  '/documents': 'Documents',
  '/workflows': 'Workflows & versions',
  '/export': 'Examiner export',
};

/** Sticky route-aware top bar matching redesign across all app routes. */
function AppTopbar() {
  const { pathname } = useLocation();
  const { id } = useParams();
  const scope = useScope();
  const allReceipts = useStore((s) => s.receipts);

  const receiptChainLabel = useMemo(() => {
    if (!pathname.startsWith('/receipts/') || !id) return null;
    for (const [name, chain] of Object.entries(allReceipts)) {
      const at = chain.findIndex((r) => r.id === id);
      if (at >= 0) return `Chain ${name}, receipt ${at + 1} of ${chain.length}`;
    }
    return null;
  }, [allReceipts, pathname, id]);

  let crumb: ReactNode;
  let extra: ReactNode = null;
  if (pathname === '/dashboard') {
    crumb = <div className="app-breadcrumb">Dashboard</div>;
    extra = <Link to="/" className="app-topbar-link">← Back home</Link>;
  } else if (pathname.startsWith('/review/') && id) {
    crumb = (
      <div className="app-breadcrumb">
        <Link to="/review" className="crumb-link">Review queue</Link>
        <span className="crumb-sep" aria-hidden="true">/</span>
        <span className="crumb-current mono">{id}</span>
      </div>
    );
  } else if (pathname.startsWith('/receipts/') && id) {
    crumb = <div className="app-breadcrumb mono">Receipt {id}</div>;
    extra = receiptChainLabel ? <span className="badge badge--neutral">{receiptChainLabel}</span> : null;
  } else if (pathname === '/ledger') {
    crumb = (
      <div className="app-breadcrumb">
        <span className="crumb-link">Ledger</span>
        <span className="crumb-sep" aria-hidden="true">/</span>
        <span className="crumb-current">Postings</span>
      </div>
    );
  } else if (pathname === '/assurance') {
    crumb = (
      <div className="app-breadcrumb">
        <span className="crumb-link">Assurance</span>
        <span className="crumb-sep" aria-hidden="true">/</span>
        <span className="crumb-current">Reviewer vigilance</span>
      </div>
    );
  } else {
    crumb = <div className="app-breadcrumb">{ROUTE_TITLES[pathname] ?? ''}</div>;
  }

  return (
    <header className="app-topbar shell-topbar">
      {crumb}
      <div className="shell-topbar-right">
        {extra}
        <span className="badge badge--neutral shell-scope-chip" data-testid="page-scope">{scope.label}</span>
      </div>
    </header>
  );
}

export function AppShell() {
  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-workspace">
        <AppTopbar />
        <div className="app-demo-strip" role="note">
          Seeded demo data. Nothing here is processed live.
        </div>
        <main className="app-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
