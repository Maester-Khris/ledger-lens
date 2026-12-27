import type { WorkflowTagId } from '../../components/WorkflowTag';

/** Seeded Sandbox webhook inbox for the Integrations page. Illustrative: no payload here was received live. */

export type IntegrationSource = 'HubSpot Sandbox' | 'Plaid Sandbox' | 'QuickBooks Sandbox';

export type HmacResult = 'verified' | 'rejected';

export type DeliveryState = 'delivered' | 'retrying' | 'dead_lettered' | 'duplicate_ignored' | 'not_processed';

export interface NormalisedEvent {
  type: string;
  externalId: string;
  /** ISO 8601, UTC. */
  effectiveAt: string;
  source: IntegrationSource;
  /** First 12 hex characters of the SHA-256 of the raw body. */
  rawHash: string;
}

export interface IntegrationEvent {
  id: string;
  /** ISO 8601, UTC. */
  receivedAt: string;
  source: IntegrationSource;
  hmac: { algorithm: 'HMAC-SHA256'; result: HmacResult; reason?: string };
  /** Null when the signature was rejected: a rejected body is never normalised. */
  normalised: NormalisedEvent | null;
  /** Workflow this event started, or null for none. */
  workflow: WorkflowTagId | null;
  delivery: { state: DeliveryState; retries: number; backoff: string; reason?: string };
}

export const events: IntegrationEvent[] = [
  {
    id: 'evt-0001', receivedAt: '2026-11-16T09:02:11Z', source: 'HubSpot Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'crm.contract.attached', externalId: 'hs-doc-48213', effectiveAt: '2026-11-16T09:01:58Z', source: 'HubSpot Sandbox', rawHash: '3f9a1c07d2be' },
    workflow: 'wf1', delivery: { state: 'delivered', retries: 0, backoff: 'none' },
  },
  {
    id: 'evt-0002', receivedAt: '2026-11-16T11:40:36Z', source: 'Plaid Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'valuation.holdings.updated', externalId: 'plaid-hld-77102', effectiveAt: '2026-11-16T11:40:00Z', source: 'Plaid Sandbox', rawHash: 'b81e64a09c35' },
    workflow: 'wf3', delivery: { state: 'delivered', retries: 0, backoff: 'none' },
  },
  {
    id: 'evt-0003', receivedAt: '2026-11-16T14:15:02Z', source: 'HubSpot Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'rejected', reason: 'Signature did not match the shared secret' },
    normalised: null, workflow: null,
    delivery: { state: 'not_processed', retries: 0, backoff: 'none', reason: 'Rejected before parsing' },
  },
  {
    id: 'evt-0004', receivedAt: '2026-11-17T08:31:45Z', source: 'HubSpot Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'crm.household.updated', externalId: 'hs-hh-20931', effectiveAt: '2026-11-17T08:31:20Z', source: 'HubSpot Sandbox', rawHash: '7c2d90f1ae48' },
    workflow: 'wf3', delivery: { state: 'delivered', retries: 0, backoff: 'none' },
  },
  {
    id: 'evt-0005', receivedAt: '2026-11-17T08:31:52Z', source: 'HubSpot Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'crm.household.updated', externalId: 'hs-hh-20931', effectiveAt: '2026-11-17T08:31:20Z', source: 'HubSpot Sandbox', rawHash: '7c2d90f1ae48' },
    workflow: null, delivery: { state: 'duplicate_ignored', retries: 0, backoff: 'none', reason: 'Idempotency key already seen: replay ignored' },
  },
  {
    id: 'evt-0006', receivedAt: '2026-11-17T10:05:19Z', source: 'QuickBooks Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'accounting.credit_memo.posted', externalId: 'qbo-cm-3318', effectiveAt: '2026-11-17T10:04:51Z', source: 'QuickBooks Sandbox', rawHash: 'e04b7d3a6158' },
    workflow: null, delivery: { state: 'delivered', retries: 0, backoff: 'none' },
  },
  {
    id: 'evt-0007', receivedAt: '2026-11-17T13:22:40Z', source: 'HubSpot Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'crm.client.terminated', externalId: 'hs-trm-9054', effectiveAt: '2026-11-17T13:20:00Z', source: 'HubSpot Sandbox', rawHash: 'a6f3158c20d9' },
    workflow: 'wf2', delivery: { state: 'delivered', retries: 2, backoff: '30 s, then 2 min' },
  },
  {
    id: 'evt-0008', receivedAt: '2026-11-18T07:48:03Z', source: 'Plaid Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'rejected', reason: 'Timestamp outside the 5 minute window' },
    normalised: null, workflow: null,
    delivery: { state: 'not_processed', retries: 0, backoff: 'none', reason: 'Rejected before parsing' },
  },
  {
    id: 'evt-0009', receivedAt: '2026-11-18T09:12:27Z', source: 'Plaid Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'valuation.transactions.added', externalId: 'plaid-txn-55871', effectiveAt: '2026-11-18T09:12:00Z', source: 'Plaid Sandbox', rawHash: '19d8c6e5b072' },
    workflow: 'wf1', delivery: { state: 'delivered', retries: 0, backoff: 'none' },
  },
  {
    id: 'evt-0010', receivedAt: '2026-11-18T11:36:50Z', source: 'QuickBooks Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'accounting.refund_receipt.created', externalId: 'qbo-rr-1207', effectiveAt: '2026-11-18T11:36:10Z', source: 'QuickBooks Sandbox', rawHash: 'c5702be98a41' },
    workflow: 'wf2', delivery: { state: 'dead_lettered', retries: 5, backoff: '30 s, 2 min, 10 min, 30 min, 2 h', reason: 'Linked termination task was closed before delivery' },
  },
  {
    id: 'evt-0011', receivedAt: '2026-11-18T15:03:14Z', source: 'HubSpot Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'rejected', reason: 'Signature header missing' },
    normalised: null, workflow: null,
    delivery: { state: 'not_processed', retries: 0, backoff: 'none', reason: 'Rejected before parsing' },
  },
  {
    id: 'evt-0012', receivedAt: '2026-11-19T08:20:33Z', source: 'HubSpot Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'crm.contract.attached', externalId: 'hs-doc-48377', effectiveAt: '2026-11-19T08:20:01Z', source: 'HubSpot Sandbox', rawHash: '5be1a47f3c96' },
    workflow: 'wf1', delivery: { state: 'retrying', retries: 1, backoff: 'next attempt in 2 min' },
  },
  {
    id: 'evt-0013', receivedAt: '2026-11-19T10:47:09Z', source: 'Plaid Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'valuation.account.metadata_changed', externalId: 'plaid-acc-3340', effectiveAt: '2026-11-19T10:46:30Z', source: 'Plaid Sandbox', rawHash: '8d40f2c7e1b3' },
    workflow: null, delivery: { state: 'delivered', retries: 0, backoff: 'none' },
  },
  {
    id: 'evt-0014', receivedAt: '2026-11-19T10:47:14Z', source: 'Plaid Sandbox',
    hmac: { algorithm: 'HMAC-SHA256', result: 'verified' },
    normalised: { type: 'valuation.account.metadata_changed', externalId: 'plaid-acc-3340', effectiveAt: '2026-11-19T10:46:30Z', source: 'Plaid Sandbox', rawHash: '8d40f2c7e1b3' },
    workflow: null, delivery: { state: 'duplicate_ignored', retries: 0, backoff: 'none', reason: 'Idempotency key already seen: replay ignored' },
  },
];

export interface EventStats {
  received: number;
  /** Rejected signatures plus dead-lettered deliveries. */
  failed: number;
  deadLettered: number;
  /** Events that started a workflow. */
  triggered: number;
}

export function eventStats(): EventStats {
  const rejected = events.filter((e) => e.hmac.result === 'rejected').length;
  const deadLettered = events.filter((e) => e.delivery.state === 'dead_lettered').length;
  return {
    received: events.length,
    failed: rejected + deadLettered,
    deadLettered,
    triggered: events.filter((e) => e.workflow !== null).length,
  };
}

export interface PortOperation { name: string; note: string }

export interface Port {
  id: 'crm' | 'valuation' | 'accounting';
  title: string;
  summary: string;
  operations: PortOperation[];
  adapter: IntegrationSource;
}

export const ports: Port[] = [
  {
    id: 'crm', title: 'CRM port', adapter: 'HubSpot Sandbox',
    summary: 'Starts workflows from CRM events and hands tasks back. It never approves anything.',
    operations: [
      { name: 'subscribe', note: 'Receive signed webhooks' },
      { name: 'getHouseholdSnapshot', note: 'Read one household' },
      { name: 'createTask', note: 'Hand a task to a person' },
      { name: 'createNote', note: 'Attach a receipt link' },
    ],
  },
  {
    id: 'valuation', title: 'Valuation port', adapter: 'Plaid Sandbox',
    summary: 'Read-only market and account data that the calculator uses as inputs.',
    operations: [
      { name: 'getHoldings', note: 'Positions by account' },
      { name: 'getTransactions', note: 'Transactions by date range' },
      { name: 'getAccountMetadata', note: 'Account type and owner' },
    ],
  },
  {
    id: 'accounting', title: 'Accounting port', adapter: 'QuickBooks Sandbox',
    summary: 'Receives the entries a signed proposal produces. Posting waits for a person.',
    operations: [
      { name: 'CreditMemo', note: 'Fee correction as a credit' },
      { name: 'JournalEntry', note: 'Balanced two-sided entry' },
      { name: 'RefundReceipt', note: 'Prepaid-fee refund' },
    ],
  },
];
