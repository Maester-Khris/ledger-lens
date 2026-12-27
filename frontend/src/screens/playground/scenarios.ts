import type { ChatTurn, ClauseParagraph, Scenario, ScenarioStep } from './types';

/**
 * Playground scenarios. Seeded demo data; every name, id, hash and figure is illustrative.
 * Money is whole cents. Working for each figure is shown in the recompute trace of the scenario.
 */

const FLOOR = 90; // confidence floor, percent

const CAL_FEES: ClauseParagraph = {
  id: 'p2-fees',
  heading: '4. Fee Schedule',
  text: 'Client shall pay Advisor a quarterly fee, billed in arrears, equal to one quarter of the annual fee computed on assets under management at the following annual rates, applied to the portion of assets within each bracket: 1.00% on the first $1,000,000; 0.70% on assets above $1,000,000.',
  highlighted: true,
};
const CAL_EXCL: ClauseParagraph = {
  id: 'p2-excl',
  heading: '4.2 Excluded Assets',
  text: 'Cash sweep balances and assets held away from the custodian are excluded from billable assets.',
};

/* ---------------- WF1: fee-schedule correction ---------------- */

const wf1: Scenario = {
  id: 'wf1-tier',
  label: 'Tier overcharge on a quarterly bill',
  workflowId: 'wf1',
  trigger: 'Batch: quarterly pre-bill audit',
  summary:
    'A flat 1.00% was applied to all $2,400,000 where the contract says marginal brackets. The expected quarterly fee is $4,950.00, the bill says $6,000.00, so $1,050.00 is proposed as a credit.',
  steps: [
    {
      id: 'wf1-event', kind: 'event', title: 'Event',
      explain: 'The quarterly audit job starts, and its signature is checked so we know the message came from the scheduler.',
      source: 'scheduler', eventType: 'billing.prebill_audit.started',
      hmac: { verified: true, algorithm: 'HMAC-SHA256' },
      rawPayload: '{"event":"billing.prebill_audit.started","quarter":"2026-Q2","household":"hh-calloway","cutoff":"2026-06-30"}',
      normalised: { type: 'prebill_audit', external_id: 'audit-2026Q2-hh-calloway', effective_at: '2026-07-01T02:00:00Z', source: 'scheduler', raw_hash: 'd74e3a08ede5b5dcaeb85c0bc132908b30adf14c6f41dd82089bf0c006ceb375' },
    },
    {
      id: 'wf1-data', kind: 'data', title: 'Data',
      explain: 'We pull the household record and the asset values for the quarter. Both snapshots are hashed so they cannot change later.',
      crm: { label: 'HubSpot Sandbox: household record', hash: 'd7236fc1869f3d6b3f632ef7cc710c7b5c4ec77f8dda2205d877bd951e837521', rows: [
        { k: 'Household', v: 'Calloway Household' }, { k: 'Agreement', v: 'Investment Advisory Agreement, effective 2024-01-15' }, { k: 'Billing method on file', v: 'Flat 1.00% of all assets' } ] },
      valuation: { label: 'Plaid Sandbox: valuation feed, 2026-06-30', hash: '9cec2fadc5de866c580e2e72d8118516a4be02b14a47e54f27815566d10746df', rows: [
        { k: 'Assets under management', v: '$2,400,000.00' }, { k: 'Cash sweep balances', v: '$0.00' }, { k: 'Billable assets', v: '$2,400,000.00' } ] },
    },
    {
      id: 'wf1-document', kind: 'document', title: 'Document',
      explain: 'The AI reads the fee clause and reports the rates it found, each with a confidence. Anything under the floor would stop here.',
      contractTitle: 'Investment Advisory Agreement - Calloway Household', page: 2, floorPct: FLOOR,
      paragraphs: [
        { id: 'p2-house', heading: '5. Household Aggregation', text: 'For purposes of Section 4, assets of all accounts listed in Schedule A are aggregated as a single household.' },
        CAL_FEES, CAL_EXCL,
      ],
      fields: [
        { label: 'Bracket 1 rate (first $1,000,000)', value: '1.00%', confidence: 0.99, belowFloor: false },
        { label: 'Bracket 2 rate (above $1,000,000)', value: '0.70%', confidence: 0.97, belowFloor: false },
        { label: 'Method', value: 'Marginal brackets', confidence: 0.96, belowFloor: false },
      ],
    },
    {
      id: 'wf1-recompute', kind: 'recompute', title: 'Recompute',
      explain: 'Code, not the AI, computes the fee in whole cents and compares it with what was billed.',
      trace: [
        'Bracket 1: $1,000,000.00 x 1.00% = $10,000.00 a year',
        'Bracket 2: $1,400,000.00 x 0.70% = $9,800.00 a year',
        'Annual fee: $10,000.00 + $9,800.00 = $19,800.00 (82.5 bps blended on $2,400,000.00)',
        'Quarterly fee: $19,800.00 / 4 = $4,950.00 = 495000 cents',
        'Billed: $2,400,000.00 x 1.00% / 4 = $6,000.00 = 600000 cents',
        'Variance: 600000 - 495000 = 105000 cents = $1,050.00 over-billed',
      ],
      expectedCents: 495000, billedCents: 600000, varianceCents: 105000,
      note: 'Flat rate applied where the contract specifies marginal brackets.',
    },
    {
      id: 'wf1-gate', kind: 'gate', title: 'Policy gate',
      explain: 'Fixed rules check the proposal. All must pass before a person is asked to sign.',
      outcome: 'pass',
      checks: [
        { name: 'Citation present', passed: true, detail: 'Page 2, section 4 is attached to the proposal.' },
        { name: 'Confidence at or above the floor', passed: true, detail: 'Lowest read is 96%, floor is 90%.' },
        { name: 'Recompute balanced', passed: true, detail: 'Expected 495000 + variance 105000 = billed 600000.' },
        { name: 'Amount within threshold', passed: true, detail: '$1,050.00 is within the single-approver limit of $2,500.00.' },
        { name: 'Approver is not the initiator', passed: true, detail: 'Initiator and approver are different people.' },
      ],
    },
    {
      id: 'wf1-signoff', kind: 'signoff', title: 'Sign-off',
      explain: 'A person other than the initiator reviews the clause and the arithmetic, then approves or rejects.',
      initiator: { name: 'Tom Callahan', role: 'Billing Analyst' },
      approver: { name: 'Priya Nair', role: 'Billing Controller' },
      dualControl: false, thresholdCents: 250000,
    },
    {
      id: 'wf1-writeback', kind: 'writeback', title: 'Write-back',
      explain: 'After approval the credit is posted once to the books, and the CRM gets a task and a note. A repeat call cannot double-post.',
      qbo: { object: 'CreditMemo', id: 'QBO-SBX-CM-20417', idempotencyKey: 'idem-wf1-2026Q2-hh-calloway-105000', amountCents: 105000 },
      crm: { taskId: 'HS-SBX-T-88121', noteId: 'HS-SBX-N-55104', taskText: 'Tell the household the Q2 2026 credit of $1,050.00 is on the next invoice.', noteText: 'Q2 2026 fee corrected from flat 1.00% to marginal brackets. Credit memo QBO-SBX-CM-20417.' },
      note: 'QuickBooks Sandbox and HubSpot Sandbox. The CRM records the work; it never approves it.',
    },
    {
      id: 'wf1-receipt', kind: 'receipt', title: 'Receipt',
      explain: 'The decision is sealed in a receipt that points to the one before it. Change any field and the chain breaks.',
      receiptId: 'rcpt-wf1-0042', chain: 'wf1', seq: 42, prevHash: '53badabb4ec0e906f3c7262dab5fb948e5e34cccab0080ab6a4a869a01b3ecd3',
      body: {
        pdf_hash: '1ee828ae53edcac72b798807f20dd70f28d0ed2c89132c70f31ca2aebb9ce477', clause_span: 'p2, section 4, characters 0-281',
        prompt_model_hash: '3d7a31c57aed1d8beb6416e079f8e416b7741f0908f9bb77d41c8d8f73dfcf19', calculator_version: 'calc-1.4.0',
        expected_cents: 495000, billed_cents: 600000, variance_cents: 105000, approver_ids: 'priya-nair', qbo_object_id: 'QBO-SBX-CM-20417',
      },
    },
  ] satisfies ScenarioStep[],
  chat: [
    { question: 'What is the blended rate for this household at $2.4M AUM?',
      answer: '82.5 bps. $1,000,000 at 1.00% is $10,000 and $1,400,000 at 0.70% is $9,800, so $19,800 a year on $2,400,000 is 0.825%.',
      citation: { page: 2, paraId: 'p2-fees', text: '1.00% on the first $1,000,000; 0.70% on assets above $1,000,000.' } },
    { question: 'Which clause defines the household aggregation rule?',
      answer: 'Section 5 says the accounts listed in Schedule A are combined into one household for the fee schedule. Without it the brackets would apply per account.',
      citation: { page: 2, paraId: 'p2-house', text: 'For purposes of Section 4, assets of all accounts listed in Schedule A are aggregated as a single household.' } },
    { question: 'Why was 100 bps charged on all assets when the contract says 70 bps above $1M?',
      answer: 'The billing system applied the first bracket rate to every dollar. The contract applies 70 bps only above $1,000,000, so $1,400,000 was billed 30 bps too high: $4,200 a year, $1,050.00 a quarter.',
      citation: { page: 2, paraId: 'p2-fees', text: 'applied to the portion of assets within each bracket' } },
  ] as ChatTurn[],
  canary: {
    flaw: 'The proposal applies a cliff: one rate of 0.70% to all $2,400,000 instead of marginal brackets.',
    wrongTrace: [
      'Single rate: $2,400,000.00 x 0.70% = $16,800.00 a year',
      'Quarterly fee: $16,800.00 / 4 = $4,200.00 = 420000 cents',
      'Billed: 600000 cents. Variance: 600000 - 420000 = 180000 cents = $1,800.00',
    ],
    wrongVarianceCents: 180000,
    reveal: 'The clause says the rate applies to the portion of assets within each bracket. The correct variance is 105000 cents ($1,050.00); this proposal over-credits by 75000 cents ($750.00).',
  },
  amendment: {
    description: 'An addendum lowers the rate above $1,000,000 from 0.70% to 0.60%, effective 2026-01-01, and asks for past periods to be replayed.',
    clauseChange: { before: '1.00% on the first $1,000,000; 0.70% on assets above $1,000,000.', after: '1.00% on the first $1,000,000; 0.60% on assets above $1,000,000.' },
    periods: [
      { period: '2026-Q1 ($2,200,000.00 AUM)', oldFeeCents: 460000, newFeeCents: 430000, deltaCents: 30000 },
      { period: '2026-Q2 ($2,400,000.00 AUM)', oldFeeCents: 495000, newFeeCents: 460000, deltaCents: 35000 },
    ],
    proposedCents: 65000,
    working: [
      'Q1 old: $10,000.00 + $1,200,000.00 x 0.70% = $18,400.00 a year; / 4 = $4,600.00 = 460000 cents',
      'Q1 new: $10,000.00 + $1,200,000.00 x 0.60% = $17,200.00 a year; / 4 = $4,300.00 = 430000 cents; delta 30000',
      'Q2 old: $10,000.00 + $1,400,000.00 x 0.70% = $19,800.00 a year; / 4 = $4,950.00 = 495000 cents',
      'Q2 new: $10,000.00 + $1,400,000.00 x 0.60% = $18,400.00 a year; / 4 = $4,600.00 = 460000 cents; delta 35000',
      'Proposed credit: 30000 + 35000 = 65000 cents = $650.00',
    ],
  },
};

/* ---------------- WF2: prepaid-fee refund on termination ---------------- */

const wf2: Scenario = {
  id: 'wf2-refund',
  label: 'Prepaid fee refund on termination',
  workflowId: 'wf2',
  trigger: 'CRM event: deal stage set to closed-lost',
  summary:
    'The agreement ended on May 18, 2026. $12,000.00 was prepaid for Q2, which has 91 actual days. 43 days remain, so $5,670.33 is proposed as a refund.',
  steps: [
    {
      id: 'wf2-event', kind: 'event', title: 'Event',
      explain: 'The CRM reports that a deal was closed-lost. We verify the signature before reading anything in it.',
      source: 'hubspot-sandbox', eventType: 'deal.propertyChange',
      hmac: { verified: true, algorithm: 'HMAC-SHA256' },
      rawPayload: '{"subscriptionType":"deal.propertyChange","propertyName":"dealstage","propertyValue":"closedlost","objectId":"deal-4471","termination_effective":"2026-05-18"}',
      normalised: { type: 'termination_detected', external_id: 'deal-4471', effective_at: '2026-05-18T00:00:00Z', source: 'hubspot-sandbox', raw_hash: '2c7e261f697766ccb4fa483309c399f44cc8f08b19f017391ca11066c4ce7928' },
    },
    {
      id: 'wf2-data', kind: 'data', title: 'Data',
      explain: 'We fetch the deal record and the amount that was prepaid. Each snapshot gets a hash so it can be checked later.',
      crm: { label: 'HubSpot Sandbox: deal record', hash: '9a080809d85b893f68a1a7c06afa047e10a631c6b5dd9163d45a696a5e780f55', rows: [
        { k: 'Deal', v: 'deal-4471, stage closed-lost' }, { k: 'Termination effective date', v: '2026-05-18' }, { k: 'Notice received', v: '2026-04-18' } ] },
      valuation: { label: 'Plaid Sandbox: billing feed, Q2 2026', hash: 'a4cf87e484964acafe9196b5fa891156c8363a499a927e7328901497cee67f2b', rows: [
        { k: 'Prepaid for Q2 2026', v: '$12,000.00' }, { k: 'Quarter', v: '2026-04-01 to 2026-06-30, 91 days' }, { k: 'Refunds already issued', v: '$0.00' } ] },
    },
    {
      id: 'wf2-document', kind: 'document', title: 'Document',
      explain: 'The AI finds the termination clause and the day-count rule, and reports each value with a confidence.',
      contractTitle: 'Investment Advisory Agreement - Prepaid Quarterly', page: 3, floorPct: FLOOR,
      paragraphs: [
        { id: 'p3-term', heading: '9. Termination', text: 'Either party may terminate on thirty days written notice. Prepaid fees are refunded pro rata based on actual calendar days remaining in the billing quarter after the termination effective date.', highlighted: true },
        { id: 'p3-basis', heading: '4.3 Billing Basis', text: 'Fees are prorated on the actual number of days in the billing quarter. A 30/360 day count does not apply.' },
      ],
      fields: [
        { label: 'Refund basis', value: 'Pro rata, actual calendar days', confidence: 0.98, belowFloor: false },
        { label: 'Counted from', value: 'Termination effective date', confidence: 0.95, belowFloor: false },
        { label: 'Day count', value: 'Actual days, not 30/360', confidence: 0.97, belowFloor: false },
      ],
    },
    {
      id: 'wf2-recompute', kind: 'recompute', title: 'Recompute',
      explain: 'Code counts the actual days and computes the refund in whole cents. No rounding happens before the last step.',
      trace: [
        'Days in Q2 2026: Apr 30 + May 31 + Jun 30 = 91',
        'Days remaining after May 18: May 13 + Jun 30 = 43',
        'Refund: 12000.00 x 43/91 = $5,670.33 (1200000 x 43 / 91 = 567032.97, rounded to 567033 cents)',
        'Earned: 12000.00 x 48/91 = $6,329.67 = 632967 cents',
        'Check: 632967 + 567033 = 1200000 cents = $12,000.00',
      ],
      expectedCents: 632967, billedCents: 1200000, varianceCents: 567033,
      note: 'Expected is the earned part; the difference from the prepaid amount is the refund.',
    },
    {
      id: 'wf2-gate', kind: 'gate', title: 'Policy gate',
      explain: 'Fixed rules check the proposal. All must pass before a person is asked to sign.',
      outcome: 'pass',
      checks: [
        { name: 'Citation present', passed: true, detail: 'Page 3, section 9 is attached to the proposal.' },
        { name: 'Confidence at or above the floor', passed: true, detail: 'Lowest read is 95%, floor is 90%.' },
        { name: 'Recompute balanced', passed: true, detail: 'Earned 632967 + refund 567033 = prepaid 1200000.' },
        { name: 'Amount within threshold', passed: true, detail: '$5,670.33 is within the single-approver limit of $10,000.00.' },
        { name: 'Approver is not the initiator', passed: true, detail: 'Initiator and approver are different people.' },
      ],
    },
    {
      id: 'wf2-signoff', kind: 'signoff', title: 'Sign-off',
      explain: 'A person other than the initiator reviews the clause and the day count, then approves or rejects.',
      initiator: { name: 'Marcus Webb', role: 'Billing Analyst' },
      approver: { name: 'Ines Park', role: 'Chief Compliance Officer' },
      dualControl: false, thresholdCents: 1000000,
    },
    {
      id: 'wf2-writeback', kind: 'writeback', title: 'Write-back',
      explain: 'After approval the refund is recorded once in the books, and the CRM gets a task and a note.',
      qbo: { object: 'RefundReceipt', id: 'QBO-SBX-RR-30288', idempotencyKey: 'idem-wf2-deal-4471-567033', amountCents: 567033 },
      crm: { taskId: 'HS-SBX-T-88140', noteId: 'HS-SBX-N-55131', taskText: 'Confirm the $5,670.33 refund has reached the account holder.', noteText: 'Termination effective 2026-05-18. Refund 12000.00 x 43/91 = $5,670.33. Receipt QBO-SBX-RR-30288.' },
      note: 'QuickBooks Sandbox and HubSpot Sandbox. The CRM records the work; it never approves it.',
    },
    {
      id: 'wf2-receipt', kind: 'receipt', title: 'Receipt',
      explain: 'The decision is sealed in a receipt that points to the one before it. Change any field and the chain breaks.',
      receiptId: 'rcpt-wf2-0017', chain: 'wf2', seq: 17, prevHash: '7118149c5e7383e51974393b6e9a93f1a8c1132eb23012b9937f594c7fbba5d9',
      body: {
        event_payload_hash: '2c7e261f697766ccb4fa483309c399f44cc8f08b19f017391ca11066c4ce7928',
        pdf_hash: 'bedab911b117a1b0f6e02a619efa1aebfec48bdfe18137d2849a67fb5b4211e5', clause_span: 'p3, section 9, characters 0-196',
        prompt_model_hash: 'dd670381060e0d8599da50c459cebc7cdbfd3e6f0ce54bb752f1ab1e7a0288cb', calculator_version: 'calc-1.4.0',
        day_fraction: '43/91', refund_cents: 567033, approver_ids: 'ines-park', qbo_object_id: 'QBO-SBX-RR-30288',
      },
    },
  ] satisfies ScenarioStep[],
  chat: [
    { question: 'Does this agreement allow a pro-rata refund of prepaid quarterly fees on mid-quarter termination?',
      answer: 'Yes. Section 9 refunds prepaid fees pro rata on actual calendar days remaining in the billing quarter after the effective date.',
      citation: { page: 3, paraId: 'p3-term', text: 'Prepaid fees are refunded pro rata based on actual calendar days remaining in the billing quarter' } },
    { question: 'Which day-count basis governs termination refunds, actual days or 30/360?',
      answer: 'Actual days. Section 4.3 rules out 30/360. Q2 2026 has 91 days, so the denominator is 91, not 90.',
      citation: { page: 3, paraId: 'p3-basis', text: 'A 30/360 day count does not apply.' } },
    { question: 'For a May 18 termination on a $12,000 Q2 prepaid fee, what is the exact refund?',
      answer: '$5,670.33. 43 of 91 actual days remain, and 1200000 cents x 43 / 91 = 567032.97, which rounds to 567033 cents.',
      citation: { page: 3, paraId: 'p3-term', text: 'actual calendar days remaining in the billing quarter after the termination effective date' } },
  ] as ChatTurn[],
  canary: {
    flaw: 'The refund is counted from the notice date, April 18, instead of the termination effective date, May 18.',
    wrongTrace: [
      'Days remaining after Apr 18: Apr 12 + May 31 + Jun 30 = 73',
      'Refund: 12000.00 x 73/91 = $9,626.37 (1200000 x 73 / 91 = 962637.36, rounded to 962637 cents)',
    ],
    wrongVarianceCents: 962637,
    reveal: 'The clause counts from the termination effective date. The correct refund is 567033 cents ($5,670.33); this proposal would refund 395604 cents ($3,956.04) too much.',
  },
};

/* ---------------- WF3: household tier-breakpoint rebate ---------------- */

const wf3: Scenario = {
  id: 'wf3-rebate',
  label: 'Household rebate at a tier breakpoint',
  workflowId: 'wf3',
  trigger: 'CRM event: a family member is linked to a household',
  summary:
    'A spouse account joined a household on April 1, 2026, taking it to $2,400,000. The three accounts were each billed a flat 1.00%. A rebate of $1,050.00 is proposed, split by assets, and it needs two approvers.',
  steps: [
    {
      id: 'wf3-event', kind: 'event', title: 'Event',
      explain: 'The CRM reports that a family member was linked to a household. We verify the signature before using it.',
      source: 'hubspot-sandbox', eventType: 'association.created',
      hmac: { verified: true, algorithm: 'HMAC-SHA256' },
      rawPayload: '{"subscriptionType":"association.created","fromObjectType":"contact","toObjectType":"household","household_group_id":"hh-okafor","effective":"2026-04-01"}',
      normalised: { type: 'household_linked', external_id: 'hh-okafor-assoc-3', effective_at: '2026-04-01T00:00:00Z', source: 'hubspot-sandbox', raw_hash: 'ad98bd1c42d0fbc2df65c26e5c3b2591ea98b26e85a2a5e5545e25771a89fc79' },
    },
    {
      id: 'wf3-data', kind: 'data', title: 'Data',
      explain: 'We read the household members and the asset value of each account. Both snapshots are hashed.',
      crm: { label: 'HubSpot Sandbox: household graph', hash: 'be228e041dab6a11017448b70625862a6d7368ef4d4990cc4fc1805c8f348af7', rows: [
        { k: 'Household', v: 'Okafor Household (hh-okafor)' }, { k: 'Accounts', v: 'acct-A, acct-B, acct-C' }, { k: 'Spouse account linked', v: '2026-04-01' } ] },
      valuation: { label: 'Plaid Sandbox: valuation feed, 2026-06-30', hash: 'c23aac404e0b01c557b412dcb227729513be87f7dfd1bf336b039474f2f341c9', rows: [
        { k: 'acct-A', v: '$1,200,000.00' }, { k: 'acct-B', v: '$800,000.00' }, { k: 'acct-C', v: '$400,000.00' }, { k: 'Household total', v: '$2,400,000.00' } ] },
    },
    {
      id: 'wf3-document', kind: 'document', title: 'Document',
      explain: 'The AI reads the household clause and the tier table and reports each value with a confidence.',
      contractTitle: 'Investment Advisory Agreement - Okafor Household', page: 2, floorPct: FLOOR,
      paragraphs: [
        { id: 'p2-house', heading: '5. Household Aggregation', text: 'For purposes of Section 4, assets of all accounts listed in Schedule A are aggregated as a single household, effective on the first day of the quarter in which an account is added.' },
        { ...CAL_FEES, highlighted: true },
      ],
      fields: [
        { label: 'Aggregation effective', value: 'First day of the quarter of the link', confidence: 0.94, belowFloor: false },
        { label: 'Bracket 1 rate (first $1,000,000)', value: '1.00%', confidence: 0.99, belowFloor: false },
        { label: 'Bracket 2 rate (above $1,000,000)', value: '0.70%', confidence: 0.97, belowFloor: false },
      ],
    },
    {
      id: 'wf3-recompute', kind: 'recompute', title: 'Recompute',
      explain: 'Code computes the household fee on the combined assets, subtracts what was billed, and splits the rebate by each account share.',
      trace: [
        'Household: $1,200,000.00 + $800,000.00 + $400,000.00 = $2,400,000.00',
        'Brackets: $1,000,000.00 x 1.00% + $1,400,000.00 x 0.70% = $10,000.00 + $9,800.00 = $19,800.00 a year (82.5 bps)',
        'Expected for Q2: $19,800.00 / 4 = $4,950.00 = 495000 cents',
        'Billed for Q2, flat 1.00% each: 300000 + 200000 + 100000 = 600000 cents',
        'Rebate: 600000 - 495000 = 105000 cents = $1,050.00',
        'Split by assets: acct-A 105000 x 1.2/2.4 = 52500; acct-B 105000 x 0.8/2.4 = 35000; acct-C 105000 x 0.4/2.4 = 17500',
        'Check: 52500 + 35000 + 17500 = 105000 cents',
      ],
      expectedCents: 495000, billedCents: 600000, varianceCents: 105000,
      note: 'Q1 rebate is zero: the spouse account joined on April 1, so the household did not exist in Q1.',
    },
    {
      id: 'wf3-gate', kind: 'gate', title: 'Policy gate',
      explain: 'Fixed rules check the proposal. Amounts above the threshold need a second approver.',
      outcome: 'pass',
      checks: [
        { name: 'Citation present', passed: true, detail: 'Page 2, sections 4 and 5 are attached to the proposal.' },
        { name: 'Confidence at or above the floor', passed: true, detail: 'Lowest read is 94%, floor is 90%.' },
        { name: 'Recompute balanced', passed: true, detail: 'Expected 495000 + rebate 105000 = billed 600000.' },
        { name: 'Amount within threshold', passed: false, detail: '$1,050.00 is above the single-approver limit of $1,000.00, so dual control applies.' },
        { name: 'Approver is not the initiator', passed: true, detail: 'Initiator and both approvers are different people.' },
        { name: 'Dual control above the threshold', passed: true, detail: 'A second approver is named and is not the first approver.' },
      ],
    },
    {
      id: 'wf3-signoff', kind: 'signoff', title: 'Sign-off',
      explain: 'Two people other than the initiator must approve, because the amount is above the single-approver limit.',
      initiator: { name: 'Marcus Webb', role: 'Billing Analyst' },
      approver: { name: 'Priya Nair', role: 'Compliance Officer' },
      second: { name: 'Ines Park', role: 'Chief Compliance Officer' },
      dualControl: true, thresholdCents: 100000,
    },
    {
      id: 'wf3-writeback', kind: 'writeback', title: 'Write-back',
      explain: 'After both approvals the rebate is posted once to the books, and the CRM gets a task and a note.',
      qbo: { object: 'CreditMemo', id: 'QBO-SBX-CM-20533', idempotencyKey: 'idem-wf3-hh-okafor-2026Q2-105000', amountCents: 105000 },
      crm: { taskId: 'HS-SBX-T-88163', noteId: 'HS-SBX-N-55172', taskText: 'Tell the household the Q2 2026 rebate of $1,050.00 is on the next invoices.', noteText: 'Household rebate for Q2 2026, split by assets: 52500, 35000, 17500 cents. Credit memo QBO-SBX-CM-20533.' },
      note: 'QuickBooks Sandbox and HubSpot Sandbox. The CRM records the work; it never approves it.',
    },
    {
      id: 'wf3-receipt', kind: 'receipt', title: 'Receipt',
      explain: 'The decision is sealed in a receipt that points to the one before it. Change any field and the chain breaks.',
      receiptId: 'rcpt-wf3-0009', chain: 'wf3', seq: 9, prevHash: 'f9c75cf6c80297721f96ade7dc332741022c18c1644eb5623cca3fb85c068d07',
      body: {
        household_graph_hash: '6cf8779cdce22693f1201a8dca933d3a2ad80f528a203ee9a8272695f0273001',
        pdf_hash: '24aa8110b9939e0e2e258c349e34290292d04fe2dac45cd319fb00975897ca47', clause_span: 'p2, sections 4 and 5',
        prompt_model_hash: 'f91c82af74f8bf19ee232b5af38571a863be8240c8953874506ea0fe8bd34386', calculator_version: 'calc-1.4.0',
        rebate_cents: 105000, approver_ids: 'priya-nair, ines-park', qbo_object_id: 'QBO-SBX-CM-20533',
      },
    },
  ] satisfies ScenarioStep[],
  chat: [
    { question: 'Which tier applied in Q2 for this household?',
      answer: 'Both. The first $1,000,000 at 1.00% and the remaining $1,400,000 at 0.70%, which is $19,800 a year or 82.5 bps blended on $2,400,000.',
      citation: { page: 2, paraId: 'p2-fees', text: '1.00% on the first $1,000,000; 0.70% on assets above $1,000,000.' } },
    { question: "When did the spouse's account join the household?",
      answer: 'It was linked on April 1, 2026. Section 5 starts aggregation on the first day of the quarter of the link, so Q2 is the first quarter combined.',
      citation: { page: 2, paraId: 'p2-house', text: 'effective on the first day of the quarter in which an account is added.' } },
    { question: 'Why is the Q1 rebate zero?',
      answer: 'The household did not exist in Q1: the spouse account was linked on April 1, so there was no combined total to recompute. Rebate: 0 cents.',
      citation: { page: 2, paraId: 'p2-house', text: 'effective on the first day of the quarter in which an account is added.' } },
  ] as ChatTurn[],
  canary: {
    flaw: 'The rebate is split equally across the three accounts instead of by assets.',
    wrongTrace: [
      'Rebate: 105000 cents = $1,050.00',
      'Equal split: 105000 / 3 = 35000 cents per account',
      'acct-A 35000; acct-B 35000; acct-C 35000 (acct-A should get 52500, acct-C 17500)',
    ],
    wrongVarianceCents: 105000,
    reveal: 'The total is right but the split is wrong. By assets, acct-A gets 52500 cents, acct-B 35000 and acct-C 17500.',
  },
};

/* ---------------- Blocked: an unconfident extraction ---------------- */

const blocked: Scenario = {
  id: 'blocked',
  label: 'Blocked: low-confidence extraction',
  trigger: 'Upload: scanned fee addendum',
  summary:
    'The AI read the second bracket rate from a poor scan with 62% confidence, below the 90% floor. The policy gate blocks it and routes it to manual entry. Nothing is computed or posted.',
  steps: [
    {
      id: 'bl-event', kind: 'event', title: 'Event',
      explain: 'A scanned addendum is uploaded. The upload signature is verified before the file is read.',
      source: 'document-upload', eventType: 'document.uploaded',
      hmac: { verified: true, algorithm: 'HMAC-SHA256' },
      rawPayload: '{"event":"document.uploaded","file":"addendum-scan-2026-06.pdf","household":"hh-calloway"}',
      normalised: { type: 'document_uploaded', external_id: 'upload-addendum-2026-06', effective_at: '2026-06-12T14:05:00Z', source: 'document-upload', raw_hash: '8465a10320581841530a372203a20d9b209c327d8fa7834cadf11d256edb75c8' },
    },
    {
      id: 'bl-data', kind: 'data', title: 'Data',
      explain: 'We pull the household record and asset values so the proposal would have what it needs.',
      crm: { label: 'HubSpot Sandbox: household record', hash: 'f5128d81f9145b8c3be2055e57e01432360dc3e40971e79b084c28a9295c70bd', rows: [
        { k: 'Household', v: 'Calloway Household' }, { k: 'Open item', v: 'Fee addendum, scanned' } ] },
      valuation: { label: 'Plaid Sandbox: valuation feed, 2026-05-31', hash: '8564c9184e59dc1bc23d787ea6a81631bcb9b5dcc7dd2d37aba2a57befe10ee8', rows: [
        { k: 'Assets under management', v: '$2,400,000.00' } ] },
    },
    {
      id: 'bl-document', kind: 'document', title: 'Document',
      explain: 'The AI reads the scan. One value is blurred, so its confidence falls under the floor.',
      contractTitle: 'Fee Addendum (scanned)', page: 1, floorPct: FLOOR,
      paragraphs: [
        { id: 'p1-add', heading: 'Addendum', text: 'The annual rate on assets above $1,000,000 is changed to 0.6_% (scan unclear), effective January 1, 2026.', highlighted: true },
      ],
      fields: [
        { label: 'Bracket 1 rate (first $1,000,000)', value: '1.00%', confidence: 0.98, belowFloor: false },
        { label: 'Bracket 2 rate (above $1,000,000)', value: '0.60% or 0.80%', confidence: 0.62, belowFloor: true },
      ],
    },
    {
      id: 'bl-recompute', kind: 'recompute', title: 'Recompute',
      explain: 'Code will not compute from a value the AI is unsure about, so the figures below are all zero.',
      trace: [
        'Bracket 2 rate read at 62%, below the 90% floor',
        'No amount is computed from an unconfident read',
      ],
      expectedCents: 0, billedCents: 0, varianceCents: 0,
      note: 'Nothing is recomputed until a person confirms the rate.',
    },
    {
      id: 'bl-gate', kind: 'gate', title: 'Policy gate',
      explain: 'The confidence rule fails, so the proposal stops here and goes to a person who types the value in.',
      outcome: 'blocked', routedTo: 'Manual entry queue (Billing Controller)',
      checks: [
        { name: 'Citation present', passed: true, detail: 'Page 1, addendum paragraph is attached.' },
        { name: 'Confidence at or above the floor', passed: false, detail: 'Bracket 2 rate was read at 62%, floor is 90%.' },
        { name: 'Recompute balanced', passed: false, detail: 'Not run: a required value is below the floor.' },
      ],
    },
  ] satisfies ScenarioStep[],
  chat: [],
};

export const scenarios: Scenario[] = [wf1, wf2, wf3, blocked];
