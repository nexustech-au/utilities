/** A tax rate as an exact fraction, so no floating point is involved. */
export interface Rate {
  readonly numerator: number;
  readonly denominator: number;
}

/** The Australian GST rate: 10%, or one tenth of the GST-exclusive price. */
export const GST_RATE: Rate = Object.freeze({ numerator: 1, denominator: 10 });

/**
 * Checks that a value is a whole number of cents that JavaScript can hold exactly.
 * Throws a `TypeError` for anything else, naming the value so the caller can find it.
 */
export function assertCents(value: unknown, name = "amount"): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new TypeError(
      `${name} must be a whole number of cents (an integer), got ${describe(value)}`,
    );
  }
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} is too large to hold exactly: ${value}`);
  }
  return value;
}

/** Like `assertCents`, but also rejects negative amounts. */
export function assertNonNegativeCents(value: unknown, name = "amount"): number {
  const cents = assertCents(value, name);
  if (cents < 0) throw new RangeError(`${name} must not be negative, got ${cents}`);
  return cents;
}

/** Checks a rate and returns it. The default is the GST rate. */
export function assertRate(rate: Rate | undefined): Rate {
  if (rate === undefined) return GST_RATE;
  const { numerator, denominator } = rate;
  if (!Number.isSafeInteger(numerator) || numerator < 0) {
    throw new TypeError(
      `rate.numerator must be a non-negative integer, got ${describe(numerator)}`,
    );
  }
  if (!Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new TypeError(
      `rate.denominator must be a positive integer, got ${describe(denominator)}`,
    );
  }
  return rate;
}

/**
 * Divides two integers and rounds to the nearest whole number, with halves rounded
 * away from zero. For positive amounts that is the ATO's "0.5 cents rounded up".
 * For credit notes (negative amounts) it mirrors the original invoice.
 */
export function divideAndRound(dividend: bigint, divisor: bigint): bigint {
  if (divisor < 0n) return divideAndRound(-dividend, -divisor);
  const negative = dividend < 0n;
  const magnitude = negative ? -dividend : dividend;
  const quotient = (magnitude * 2n + divisor) / (divisor * 2n);
  return negative ? -quotient : quotient;
}

/** Converts a bigint back to a number, checking it is still exact. */
export function toCents(value: bigint, name = "result"): number {
  const cents = Number(value);
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError(`${name} is too large to hold exactly: ${value}`);
  }
  return cents;
}

/** An amount in cents and the whole-dollar figure for a form. */
export interface DollarAmount {
  readonly cents: number;
  /** Whole dollars with the cents dropped, as the ATO asks for on the BAS. */
  readonly dollars: number;
}

/** Drops the cents: `123456` becomes 1234 dollars. Rounds towards zero. */
export function wholeDollars(cents: number): number {
  return Math.trunc(assertCents(cents) / 100);
}

export function dollarAmount(cents: number): DollarAmount {
  return { cents, dollars: wholeDollars(cents) };
}

function describe(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "bigint") return `${value}n`;
  return String(value);
}
