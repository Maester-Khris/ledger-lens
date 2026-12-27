import type { ReactElement } from 'react';
import { Screen } from './components/shared/Screen';
import { Landing } from './screens/Landing';
import { Dashboard } from './screens/Dashboard';
import { Chat } from './screens/Chat';
import { Documents } from './screens/Documents';
import { Ledger } from './screens/Ledger';
import { Review } from './screens/Review';
import { EvidenceDetail } from './screens/evidence';
import { ReviewerAssurance } from './screens/assurance';
import { ReceiptReplay } from './screens/receipts';
import { ExaminerExport } from './screens/export';
import { WorkflowsVersions } from './screens/workflows';
import { StatusPage } from './screens/status';
import { TrustPage } from './screens/trust';
import { EvalsPage } from './screens/evals';
import { ChangelogPage } from './screens/changelog';
import { Playground } from './screens/playground';
import { Integrations } from './screens/integrations';
import { WhereItSits } from './screens/where-it-sits';
import { Engineering } from './screens/engineering';
import { Registry } from './screens/registry';
import { Runbook } from './screens/runbook';
import { ReceiptsList } from './screens/receipts-list';
import { AccessLog } from './screens/access-log';

export type RouteDef = {
  path: string;
  /** concrete URL the render gates open (differs from `path` when it has params) */
  gatePath: string;
  /** test id suffix: the screen root has data-testid="screen-<name>" */
  name: string;
  shell: 'none' | 'app' | 'public';
  element: ReactElement;
};

/** Frozen route table. Six live routes render current screens; remaining routes render seeded redesign screens. */
export const ROUTES: RouteDef[] = [
  { path: '/', gatePath: '/', name: 'landing', shell: 'none', element: <Landing /> },
  { path: '/dashboard', gatePath: '/dashboard', name: 'dashboard', shell: 'app', element: <Dashboard /> },
  { path: '/review', gatePath: '/review', name: 'review', shell: 'app', element: <Review /> },
  { path: '/review/:id', gatePath: '/review/prop-wf1-001', name: 'evidence', shell: 'app', element: <EvidenceDetail /> },
  { path: '/chat', gatePath: '/chat', name: 'chat', shell: 'app', element: <Chat /> },
  { path: '/documents', gatePath: '/documents', name: 'documents', shell: 'app', element: <Documents /> },
  { path: '/ledger', gatePath: '/ledger', name: 'ledger', shell: 'app', element: <Ledger /> },
  { path: '/assurance', gatePath: '/assurance', name: 'assurance', shell: 'app', element: <ReviewerAssurance /> },
  { path: '/receipts/:id', gatePath: '/receipts/rcpt-wf1-0001', name: 'receipts', shell: 'app', element: <ReceiptReplay /> },
  { path: '/export', gatePath: '/export', name: 'export', shell: 'app', element: <ExaminerExport /> },
  { path: '/workflows', gatePath: '/workflows', name: 'workflows', shell: 'app', element: <WorkflowsVersions /> },
  { path: '/playground', gatePath: '/playground', name: 'playground', shell: 'app', element: <Playground /> },
  { path: '/receipts', gatePath: '/receipts', name: 'receipts-list', shell: 'app', element: <ReceiptsList /> },
  { path: '/access-log', gatePath: '/access-log', name: 'access-log', shell: 'app', element: <AccessLog /> },
  { path: '/integrations', gatePath: '/integrations', name: 'integrations', shell: 'app', element: <Integrations /> },
  { path: '/registry', gatePath: '/registry', name: 'registry', shell: 'app', element: <Registry /> },
  { path: '/where-it-sits', gatePath: '/where-it-sits', name: 'where-it-sits', shell: 'app', element: <WhereItSits /> },
  { path: '/engineering', gatePath: '/engineering', name: 'engineering', shell: 'app', element: <Engineering /> },
  { path: '/runbook', gatePath: '/runbook', name: 'runbook', shell: 'app', element: <Runbook /> },
  { path: '/status', gatePath: '/status', name: 'status', shell: 'public', element: <StatusPage /> },
  { path: '/trust', gatePath: '/trust', name: 'trust', shell: 'public', element: <TrustPage /> },
  { path: '/evals', gatePath: '/evals', name: 'evals', shell: 'public', element: <EvalsPage /> },
  { path: '/changelog', gatePath: '/changelog', name: 'changelog', shell: 'public', element: <ChangelogPage /> },
];

/** Screens that are not stubs already render their own root; this adds the test id around them. */
export const wrap = (r: RouteDef): ReactElement => <Screen name={r.name}>{r.element}</Screen>;
