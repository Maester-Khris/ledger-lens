import { Navigate, Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell';
import { PublicShell } from './components/shared/PublicShell';
import { ROUTES, wrap } from './routes';
import { ScopeProvider } from './lib/scope';
import './redesign.css';

function App() {
  const by = (shell: 'none' | 'app' | 'public') => ROUTES.filter((r) => r.shell === shell);
  return (
    <ScopeProvider>
      <Routes>
        {by('none').map((r) => <Route key={r.path} path={r.path} element={wrap(r)} />)}
        <Route path="/home" element={wrap(ROUTES[0])} />
        <Route element={<AppShell />}>
          {by('app').map((r) => <Route key={r.path} path={r.path} element={wrap(r)} />)}
        </Route>
        <Route element={<PublicShell />}>
          {by('public').map((r) => <Route key={r.path} path={r.path} element={wrap(r)} />)}
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ScopeProvider>
  );
}

export default App;
