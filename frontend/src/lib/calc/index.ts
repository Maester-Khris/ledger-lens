/**
 * Deterministic money math. The model extracts terms; this code computes the fee, never the model.
 * All amounts are integer cents. Division happens once, at the end, half-up, using BigInt so no float is involved.
 */

/** Annual rate in basis points for the slice of AUM from floorCents up to capCents (null = unbounded). */
export type Tier = { floorCents: number; capCents: number | null; rateBps: number };

function assertCents(n: number, label: string): void {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${label} must be a non-negative integer number of cents`);
}

/** Round-half-up integer division for non-negative operands. */
function divHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

/** Marginal brackets: each slice of AUM is charged its own tier rate. Result is the annual fee in cents. */
export function marginalFeeCents(aumCents: number, tiers: Tier[]): number {
  assertCents(aumCents, 'aumCents');
  let weighted = 0n; // cents * bps; divided by 10_000 once
  for (const t of tiers) {
    const cap = t.capCents ?? aumCents;
    const slice = Math.max(0, Math.min(aumCents, cap) - t.floorCents);
    weighted += BigInt(slice) * BigInt(t.rateBps);
  }
  return Number(divHalfUp(weighted, 10_000n));
}

/** Cliff: the single rate of the tier the total AUM falls in applies to all AUM. A breakpoint belongs to the lower tier. */
export function cliffFeeCents(aumCents: number, tiers: Tier[]): number {
  assertCents(aumCents, 'aumCents');
  const sorted = [...tiers].sort((a, b) => a.floorCents - b.floorCents);
  const tier = [...sorted].reverse().find((t) => aumCents > t.floorCents) ?? sorted[0];
  return Number(divHalfUp(BigInt(aumCents) * BigInt(tier.rateBps), 10_000n));
}

/** Effective annual rate in basis points, rounded to 0.1 bps. */
export function blendedBps(feeCents: number, aumCents: number): number {
  assertCents(feeCents, 'feeCents');
  assertCents(aumCents, 'aumCents');
  if (aumCents === 0) return 0;
  return Number(divHalfUp(BigInt(feeCents) * 100_000n, BigInt(aumCents))) / 10;
}

/** Actual calendar days in a quarter (89, 90, 91 or 92); never a 30/360 shortcut. */
export function daysInQuarter(year: number, quarter: 1 | 2 | 3 | 4): number {
  const start = Date.UTC(year, (quarter - 1) * 3, 1);
  const end = Date.UTC(year, quarter * 3, 1);
  return Math.round((end - start) / 86_400_000);
}

/** Unearned portion of a prepaid fee: prepaid x daysRemaining / daysInQuarter, half-up to the cent. */
export function prorateRefundCents(prepaidCents: number, daysRemaining: number, quarterDays: number): number {
  assertCents(prepaidCents, 'prepaidCents');
  if (!Number.isInteger(daysRemaining) || daysRemaining < 0 || daysRemaining > quarterDays) {
    throw new Error('daysRemaining must be an integer between 0 and the days in the quarter');
  }
  return Number(divHalfUp(BigInt(prepaidCents) * BigInt(daysRemaining), BigInt(quarterDays)));
}

/** Split totalCents by weights (largest remainder), so the parts always sum exactly to the total. */
export function allocateProRata(totalCents: number, weights: number[]): number[] {
  assertCents(totalCents, 'totalCents');
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0 || sum <= 0 || weights.some((w) => w < 0)) throw new Error('weights must be non-negative with a positive sum');
  const total = BigInt(totalCents);
  const w = weights.map((x) => BigInt(x));
  const wSum = w.reduce((a, b) => a + b, 0n);
  const base = w.map((x) => (total * x) / wSum);
  let left = Number(total - base.reduce((a, b) => a + b, 0n));
  const order = w
    .map((x, i) => ({ i, rem: (total * x) % wSum }))
    .sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
  const out = base.map(Number);
  for (const { i } of order) {
    if (left-- <= 0) break;
    out[i] += 1;
  }
  return out;
}

/** Quarterly fee from an annual fee, half-up to the cent. */
export function quarterlyFromAnnualCents(annualCents: number): number {
  assertCents(annualCents, 'annualCents');
  return Number(divHalfUp(BigInt(annualCents), 4n));
}
