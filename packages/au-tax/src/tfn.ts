const WEIGHTS = [1, 4, 3, 7, 5, 8, 6, 9, 10] as const;

export interface TfnOptions {
  /**
   * Also accept the older 8-digit TFNs, checked with the first eight weights. Off by
   * default: new TFNs have nine digits and the 8-digit check is not published by the ATO.
   */
  readonly allowEightDigit?: boolean;
}

/**
 * Strips spaces, hyphens and dots from a TFN. Returns the digits, or `null` when what is
 * left is not 8 or 9 digits. Does not check the check digit; use `isValidTfn` for that.
 */
export function normaliseTfn(input: string): string | null {
  if (typeof input !== "string") return null;
  const digits = input.replace(/[\s.-]/g, "");
  return /^\d{8,9}$/.test(digits) ? digits : null;
}

/**
 * Checks a TFN's length and check digit: the weighted sum of its digits must divide by 11.
 * A passing TFN is well formed; only the ATO can say it belongs to anyone.
 *
 * ```ts
 * isValidTfn("123 456 782"); // true
 * isValidTfn("123 456 789"); // false
 * ```
 */
export function isValidTfn(input: string, options: TfnOptions = {}): boolean {
  const digits = normaliseTfn(input);
  if (digits === null) return false;
  if (digits.length === 8 && options.allowEightDigit !== true) return false;
  if (/^0+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    sum += Number(digits[i]) * (WEIGHTS[i] ?? 0);
  }
  return sum % 11 === 0;
}

/**
 * Formats a valid TFN for display: `123 456 782`, or `12 345 678` for an 8-digit TFN.
 * Throws a `TypeError` if the TFN is not valid. Prefer `maskTfn` wherever you can.
 */
export function formatTfn(input: string, options: TfnOptions = {}): string {
  if (!isValidTfn(input, options)) throw new TypeError("Not a valid TFN");
  return group(normaliseTfn(input) as string);
}

/**
 * Masks all but the last three digits: `*** *** 782`. Anything that is not 8 or 9 digits
 * is masked completely, so a typo never leaks a near-TFN.
 */
export function maskTfn(input: string): string {
  const digits = normaliseTfn(input);
  if (digits === null) return "*** *** ***";
  return group(`${"*".repeat(digits.length - 3)}${digits.slice(-3)}`);
}

function group(value: string): string {
  const head = value.slice(0, value.length - 6);
  return `${head} ${value.slice(-6, -3)} ${value.slice(-3)}`;
}
