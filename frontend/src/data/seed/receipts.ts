import { buildChain } from '../../lib/hash';
import type { SeedFragment } from '../types';

/** Historical receipts. Bodies use integers and strings only (cents, never floats). */
const base = { calculatorVersion: 'calc-1.0.0', promptVersion: 'p-2026-08', modelId: 'extractor-sim-1', approverId: 'rev-ines' };

export const receipts: SeedFragment = {
  receipts: {
    // The first draft is identical to the one in core-min, so rcpt-wf1-0001 keeps its id, body and hash.
    wf1: buildChain('wf1', [
      {
        id: 'rcpt-wf1-0001',
        body: {
          proposalId: 'prop-hist-0001', workflowId: 'wf1', contractId: 'ctr-calloway', expectedCents: 558_000, billedCents: 600_000,
          varianceCents: 42_000, calculatorVersion: 'calc-1.0.0', promptVersion: 'p-2026-08', modelId: 'extractor-sim-1',
          approverId: 'rev-ines', postingId: 'post-hist-0001',
        },
      },
      {
        id: 'rcpt-wf1-0002',
        body: {
          ...base, proposalId: 'prop-hist-0002', workflowId: 'wf1', contractId: 'ctr-calloway', disposition: 'approved',
          expectedCents: 312_500, billedCents: 325_000, varianceCents: 12_500, postingId: 'post-hist-0002', note: '',
        },
      },
      {
        id: 'rcpt-wf1-0003',
        body: {
          ...base, proposalId: 'prop-hist-0003', workflowId: 'wf1', contractId: 'ctr-calloway', disposition: 'rejected',
          expectedCents: 441_250, billedCents: 441_250, varianceCents: 0, reason: 'Bill already matches the schedule',
        },
      },
      {
        id: 'rcpt-wf1-0004',
        body: {
          ...base, proposalId: 'prop-hist-0004', workflowId: 'wf1', contractId: 'ctr-calloway', disposition: 'corrected',
          expectedCents: 275_000, billedCents: 290_000, varianceCents: 15_000, path: 'tiers.1.rateBps', to: '70',
        },
      },
      {
        id: 'rcpt-wf1-0005',
        body: {
          ...base, proposalId: 'prop-hist-0004', workflowId: 'wf1', contractId: 'ctr-calloway', disposition: 'approved',
          expectedCents: 275_000, billedCents: 290_000, varianceCents: 15_000, postingId: 'post-hist-0004', note: 'Rate corrected to 70 bps',
        },
      },
    ]),
    wf2: buildChain('wf2', [
      {
        id: 'rcpt-wf2-0001',
        body: {
          ...base, proposalId: 'prop-hist-w2-0001', workflowId: 'wf2', contractId: 'ctr-vance', disposition: 'approved',
          expectedCents: 612_000, billedCents: 600_000, varianceCents: 12_000, postingId: 'post-hist-w2-0001', note: '',
        },
      },
      {
        id: 'rcpt-wf2-0002',
        body: {
          ...base, proposalId: 'prop-hist-w2-0002', workflowId: 'wf2', contractId: 'ctr-vance', disposition: 'rejected',
          expectedCents: 480_000, billedCents: 480_000, varianceCents: 0, reason: 'Refund already issued in full',
        },
      },
      {
        id: 'rcpt-wf2-0003',
        body: {
          ...base, proposalId: 'prop-hist-w2-0003', workflowId: 'wf2', contractId: 'ctr-vance', disposition: 'approved',
          expectedCents: 905_500, billedCents: 900_000, varianceCents: 5_500, postingId: 'post-hist-w2-0003', note: '',
        },
      },
    ]),
    wf3: buildChain('wf3', [
      {
        id: 'rcpt-wf3-0001',
        body: {
          ...base, proposalId: 'prop-hist-w3-0001', workflowId: 'wf3', contractId: 'ctr-ortega-hh', disposition: 'approved',
          expectedCents: 1_050_000, billedCents: 1_080_000, varianceCents: 30_000, postingId: 'post-hist-w3-0001', note: '',
        },
      },
      {
        id: 'rcpt-wf3-0002',
        body: {
          ...base, proposalId: 'prop-hist-w3-0002', workflowId: 'wf3', contractId: 'ctr-ortega-hh', disposition: 'rejected',
          expectedCents: 1_050_000, billedCents: 1_050_000, varianceCents: 0, reason: 'No household overlap this quarter',
        },
      },
      {
        id: 'rcpt-wf3-0003',
        body: {
          ...base, proposalId: 'prop-hist-w3-0003', workflowId: 'wf3', contractId: 'ctr-ortega-hh', disposition: 'approved',
          expectedCents: 1_062_500, billedCents: 1_100_000, varianceCents: 37_500, postingId: 'post-hist-w3-0003', note: '',
        },
      },
      {
        id: 'rcpt-wf3-0004',
        body: {
          ...base, proposalId: 'prop-hist-w3-0004', workflowId: 'wf3', contractId: 'ctr-ortega-hh', disposition: 'approved',
          expectedCents: 1_075_000, billedCents: 1_090_000, varianceCents: 15_000, postingId: 'post-hist-w3-0004', note: '',
        },
      },
    ]),
  },
};
