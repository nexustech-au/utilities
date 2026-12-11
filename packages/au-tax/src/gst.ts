import { assertCents, assertRate, divideAndRound, type Rate, toCents } from "./money";

/**
 * How GST treats a sale or purchase.
 *
 * - `taxable`: GST is included at 10%.
 * - `gst-free`: no GST, but the seller can still claim credits for its costs (basic food,
 *   most health and education).
 * - `export`: a GST-free export of goods. Reported at G2 rather than G3 on the BAS.
 * - `input-taxed`: no GST, and the seller cannot claim credits for its costs (residential
 *   rent, financial supplies).
 */
export type GstCategory = "taxable" | "gst-free" | "export" | "input-taxed";

export const GST_CATEGORIES: readonly GstCategory[] = Object.freeze([
  "taxable",
  "gst-free",
  "export",
  "input-taxed",
]);

/** An amount split into its GST-exclusive part and its GST. `exclusive + gst === total`. */
export interface GstSplit {
  readonly exclusive: number;
  readonly gst: number;
  readonly total: number;
}

export interface RateOptions {
  /**
   * The rate as an exact fraction. Defaults to Australian GST, `{ numerator: 1, denominator: 10 }`.
   * Australian GST is 10%; this option exists for tests and edge cases, not for other rates.
   */
  readonly rate?: Rate;
}

/**
 * Splits a GST-inclusive price. The GST is one eleventh of the total (at 10%), rounded to
 * the nearest cent with half a cent rounded up. The exclusive part is the total less the
 * GST, so the parts always add back to the total.
 *
 * ```ts
 * fromInclusive(1100); // { exclusive: 1000, gst: 100, total: 1100 }
 * fromInclusive(1);    // { exclusive: 1, gst: 0, total: 1 }
 * ```
 */
export function fromInclusive(totalCents: number, options: RateOptions = {}): GstSplit {
  const total = assertCents(totalCents, "totalCents");
  const gst = toCents(gstOfInclusive(BigInt(total), assertRate(options.rate)), "gst");
  return { exclusive: total - gst, gst, total };
}

/**
 * Adds GST to a GST-exclusive price. The GST is 10% of the price, rounded to the nearest
 * cent with half a cent rounded up.
 *
 * ```ts
 * fromExclusive(1000); // { exclusive: 1000, gst: 100, total: 1100 }
 * fromExclusive(5);    // { exclusive: 5, gst: 1, total: 6 }
 * ```
 */
export function fromExclusive(exclusiveCents: number, options: RateOptions = {}): GstSplit {
  const exclusive = assertCents(exclusiveCents, "exclusiveCents");
  const gst = toCents(gstOfExclusive(BigInt(exclusive), assertRate(options.rate)), "gst");
  return { exclusive, gst, total: toCents(BigInt(exclusive) + BigInt(gst), "total") };
}

/** True when `exclusive + gst === total` and all three are whole cents. */
export function isBalanced(split: GstSplit): boolean {
  return (
    Number.isSafeInteger(split.exclusive) &&
    Number.isSafeInteger(split.gst) &&
    Number.isSafeInteger(split.total) &&
    split.exclusive + split.gst === split.total
  );
}

/**
 * Shares a whole number of cents across lines in proportion to `weights`, using the largest
 * remainder method, so the shares add up exactly to `totalCents`. Ties go to the earlier line.
 *
 * Use it to spread an invoice-level GST figure across the lines that make it up.
 *
 * ```ts
 * apportion(100, [1, 1, 1]); // [34, 33, 33]
 * ```
 */
export function apportion(totalCents: number, weights: readonly number[]): number[] {
  const cents = assertCents(totalCents, "totalCents");
  // Share a negative amount as the mirror image of the positive one, so a credit note
  // splits exactly like the invoice it reverses.
  if (cents < 0) return apportion(-cents, weights).map((share) => (share === 0 ? 0 : -share));
  const total = BigInt(cents);
  const big = weights.map((weight, index) => BigInt(assertCents(weight, `weights[${index}]`)));
  const sum = big.reduce((a, b) => a + b, 0n);
  if (sum === 0n) {
    if (total === 0n) return weights.map(() => 0);
    throw new RangeError("Cannot apportion a non-zero amount across weights that add up to zero");
  }
  // Work with a positive divisor so floor division and remainders behave.
  const divisor = sum < 0n ? -sum : sum;
  const signed = sum < 0n ? big.map((w) => -w) : big;
  const shares = signed.map((weight, index) => {
    const product = total * weight;
    let floor = product / divisor;
    let remainder = product % divisor;
    if (remainder < 0n) {
      floor -= 1n;
      remainder += divisor;
    }
    return { index, floor, remainder };
  });
  let left = total - shares.reduce((a, s) => a + s.floor, 0n);
  const order = [...shares].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const share of order) {
    if (left === 0n) break;
    share.floor += 1n;
    left -= 1n;
  }
  return shares.map((share) => toCents(share.floor, "share"));
}

/** GST in a GST-inclusive amount, rounded half away from zero. */
export function gstOfInclusive(total: bigint, rate: Rate): bigint {
  const n = BigInt(rate.numerator);
  return divideAndRound(total * n, BigInt(rate.denominator) + n);
}

/** GST on a GST-exclusive amount, rounded half away from zero. */
export function gstOfExclusive(exclusive: bigint, rate: Rate): bigint {
  return divideAndRound(exclusive * BigInt(rate.numerator), BigInt(rate.denominator));
}

export function assertCategory(value: unknown, name: string): GstCategory {
  if (typeof value === "string" && (GST_CATEGORIES as readonly string[]).includes(value)) {
    return value as GstCategory;
  }
  throw new TypeError(`${name} must be one of ${GST_CATEGORIES.join(", ")}, got ${String(value)}`);
}
