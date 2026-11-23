import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { BrandMark } from '../BrandMark';
import '../AppShell.css';

const PUBLIC_NAV_ITEMS = [
  { to: '/status', label: 'Status' },
  { to: '/trust', label: 'Trust' },
  { to: '/evals', label: 'Evals' },
  { to: '/changelog', label: 'Changelog' },
];

/** Chrome for the public pages (status, trust, evals, changelog): no login, no app sidebar. */
export function PublicShell() {
  const { pathname } = useLocation();
  const showSeededStrip = pathname === '/status' || pathname === '/changelog';

  return (
    <>
      <header className="pub-header pub-header--dark">
        <div className="pub-header-inner">
          <Link to="/" className="brand">
            <BrandMark />
            <span>LedgerLens</span>
          </Link>

          <nav className="pub-nav" aria-label="Public pages">
            {PUBLIC_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `pub-nav-link${isActive ? ' is-active' : ''}`}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <Link to="/review" className="btn btn-on-dark btn-sm">
            Open app
          </Link>
        </div>
      </header>
      {showSeededStrip && (
        <div className="pub-demo-strip" role="note">
          <div className="pub-demo-strip-inner">
            Seeded demo data. Figures and dates on this page are illustrative.
          </div>
        </div>
      )}
      <Outlet />
    </>
  );
}
