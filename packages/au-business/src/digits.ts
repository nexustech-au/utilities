/**
 * Strip the usual decoration from an identifier: whitespace (including
 * non-breaking spaces), hyphens, dots, slashes and an optional label such as
 * "ABN" or "NZBN:". Returns the remaining characters, which may still contain
 * non-digits. Callers decide whether the result is acceptable.
 */
export function stripIdentifier(input: string, labels: readonly string[] = []): string {
  let value = input.trim();
  for (const label of labels) {
    const pattern = new RegExp(`^${label}\\s*[:#.]?\\s*`, "i");
    if (pattern.test(value)) {
      value = value.replace(pattern, "");
      break;
    }
  }
  return value.replace(/[\s\u00a0\u2007\u202f\u2010-\u2015\-./]/g, "");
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
