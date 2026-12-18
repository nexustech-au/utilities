/**
 * Strip the usual decoration from an identifier: whitespace (including
 * non-breaking spaces), hyphens, dots, slashes and an optional label such as
 * "ABN" or "NZBN:". Returns the remaining characters, which may still contain
 * non-digits. Callers decide whether the result is acceptable.
 */
export function stripIdentifier(input: string, labels: readonly string[] = []): string {
  return stripLabel(input, labels).replace(/[\s\u00a0\u2007\u202f\u2010-\u2015\-./]/g, "");
}

/** Trim the input and remove the first of `labels` that starts it, such as "ACN:". */
function stripLabel(input: string, labels: readonly string[]): string {
  const value = input.trim();
  for (const label of labels) {
    const pattern = new RegExp(`^${label}\\s*[:#.]?\\s*`, "i");
    if (pattern.test(value)) return value.replace(pattern, "");
  }
  return value;
}

/**
 * The digits of a value written the way a number is stored: digits only, with
 * no separators and no leading 0, after trimming whitespace and an optional
 * label. Returns `null` for anything else, including spreadsheet forms such
 * as "4085616.0" or "5.18248E+10". The restore functions use this for the
 * short form of an identifier whose leading zeros were dropped.
 */
export function numberDigits(input: string, labels: readonly string[] = []): string | null {
  const value = stripLabel(input, labels);
  return /^[1-9]\d*$/.test(value) ? value : null;
}

/**
 * True when the input ends like a decimal number from a spreadsheet, such as
 * "614141000012.0" or "4085616.00". The normalisers strip dots, so without
 * this check those would gain a digit. Identifier groups are never one or two
 * zeros after a dot, so this refuses no identifier written with dots.
 */
export function endsLikeDecimal(input: string): boolean {
  return /\.0{1,2}\s*$/.test(input);
}

/**
 * What a restore function returns: the identifier at full length, and whether
 * leading zeros were put back to get it.
 */
export interface RestoredIdentifier {
  /** The digits only, at full length. */
  value: string;
  /** True when leading zeros were added. False when the input was already full length. */
  restored: boolean;
}

/** Convert a string of digits to an array of numbers. */
export function toDigits(value: string): number[] {
  return Array.from(value, (char) => char.charCodeAt(0) - 48);
}

/** True when the value is exactly `length` ASCII digits. */
export function isDigits(value: string, length: number): boolean {
  return value.length === length && /^\d+$/.test(value);
}

/** Group a digit string, for example `group("51824753556", [2, 3, 3, 3])`. */
export function group(value: string, sizes: readonly number[]): string {
  const parts: string[] = [];
  let index = 0;
  for (const size of sizes) {
    parts.push(value.slice(index, index + size));
    index += size;
  }
  return parts.join(" ");
}
