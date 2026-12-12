import { group, isDigits, stripIdentifier, toDigits } from "./digits";

/** GTIN lengths that GS1 defines. */
export type GtinLength = 8 | 12 | 13 | 14;

const GTIN_LENGTHS: readonly number[] = [8, 12, 13, 14];

/**
 * The GS1 check digit for the digits before it (7, 11, 12 or 13 digits, or
 * any other length up to 17 for SSCC and similar keys). Weights 3 and 1
 * alternate from the right, starting with 3. Returns `null` for non-digits.
 */
export function gs1CheckDigit(body: string): number | null {
  if (!/^\d{1,17}$/.test(body)) return null;
  let sum = 0;
  toDigits(body)
    .reverse()
    .forEach((digit, index) => {
      sum += digit * (index % 2 === 0 ? 3 : 1);
    });
  return (10 - (sum % 10)) % 10;
}

/** Normalise a GTIN: strip spaces and hyphens. Returns the digits, or `null`. */
export function normaliseGtin(input: string): string | null {
  const value = stripIdentifier(input, ["GTIN", "EAN", "UPC"]);
  return /^\d+$/.test(value) && GTIN_LENGTHS.includes(value.length) ? value : null;
}

/**
 * True when the input is a valid GTIN-8, GTIN-12 (UPC-A), GTIN-13 (EAN-13)
 * or GTIN-14. Pass `length` to accept only one of them.
 */
export function isValidGtin(input: string, length?: GtinLength): boolean {
  const gtin = normaliseGtin(input);
  if (gtin === null) return false;
  if (length !== undefined && gtin.length !== length) return false;
  return gs1CheckDigit(gtin.slice(0, -1)) === Number(gtin.slice(-1));
}

/**
 * Append the GS1 check digit to a GTIN body of 7, 11, 12 or 13 digits.
 * Returns `null` for any other input.
 */
export function completeGtin(body: string): string | null {
  const value = stripIdentifier(body);
  if (!/^\d+$/.test(value) || !GTIN_LENGTHS.includes(value.length + 1)) return null;
  return `${value}${gs1CheckDigit(value)}`;
}

/** True when the input is a valid GLN (Global Location Number): a 13-digit GS1 key. */
export function isValidGln(input: string): boolean {
  const value = stripIdentifier(input, ["GLN"]);
  return isDigits(value, 13) && isValidGtin(value, 13);
}

// ---------------------------------------------------------------------------
// NZBN
// ---------------------------------------------------------------------------

/**
 * Normalise an NZBN: strip spaces, hyphens and an "NZBN" label. Returns the
 * 13 digits, or `null`. The check digit is not tested.
 */
export function normaliseNzbn(input: string): string | null {
  const value = stripIdentifier(input, ["NZBN"]);
  return isDigits(value, 13) ? value : null;
}

/**
 * True when the input is a valid NZBN: a 13-digit GS1 Global Location Number
 * with a valid check digit, under GS1 New Zealand's prefix 94.
 */
export function isValidNzbn(input: string): boolean {
  const nzbn = normaliseNzbn(input);
  if (nzbn === null || !nzbn.startsWith("94")) return false;
  return isValidGtin(nzbn, 13);
}

/**
 * Format a valid NZBN. The register and the NZBN website show NZBNs as 13
 * digits with no spaces, so that is the default. Pass `{ grouped: true }` for
 * "9429 041 925 676", which is easier to read aloud. Returns `null` when the
 * NZBN isn't valid.
 */
export function formatNzbn(input: string, options: { grouped?: boolean } = {}): string | null {
  const nzbn = normaliseNzbn(input);
  if (nzbn === null || !isValidNzbn(nzbn)) return null;
  return options.grouped === true ? group(nzbn, [4, 3, 3, 3]) : nzbn;
}
