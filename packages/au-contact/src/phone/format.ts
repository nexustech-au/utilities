import { type ParsePhoneOptions, parsePhone } from "./parse";
import type { ParsedPhone } from "./types";

/** Output forms for {@link formatPhone}. */
export type PhoneFormat = "national" | "international" | "e164" | "rfc3966";

/** Split digits into groups of the given sizes; the last group takes any remainder. */
function group(digits: string, sizes: readonly number[]): string {
  const out: string[] = [];
  let at = 0;
  sizes.forEach((size, index) => {
    const end = index === sizes.length - 1 ? digits.length : at + size;
    if (at < digits.length) out.push(digits.slice(at, end));
    at = end;
  });
  return out.join(" ");
}

/** Groups of three, with a final group of four rather than a lone digit. */
function genericGroups(digits: string): string {
  const sizes: number[] = [];
  let left = digits.length;
  while (left > 4) {
    sizes.push(3);
    left -= 3;
  }
  sizes.push(left);
  return group(digits, sizes);
}

interface Grouped {
  /** The grouped national significant number. */
  body: string;
  /** The trunk prefix written before it in national format ("0" or ""). */
  trunk: string;
}

function australian(n: string): Grouped {
  if (/^1[389]/.test(n) && !n.startsWith("198")) {
    if (n.length === 6) return { body: group(n, [2, 2, 2]), trunk: "" };
    if (n.length === 7) return { body: group(n, [3, 4]), trunk: "" };
    if (n.length === 8) return { body: group(n, [4, 4]), trunk: "" };
    return { body: group(n, [4, 3, 3]), trunk: "" };
  }
  if (/^[2378]/.test(n)) return { body: group(n, [1, 4, 4]), trunk: "0" };
  return { body: group(n, [3, 3, 3]), trunk: "0" };
}

function newZealand(n: string): Grouped {
  if (n.startsWith("240")) return { body: group(n, [3, 5]), trunk: "0" };
  if (/^[34679]/.test(n) && n.length === 8) return { body: group(n, [1, 3, 4]), trunk: "0" };
  if (n.startsWith("2") || n.startsWith("70")) {
    const sizes = n.length === 8 ? [2, 3, 3] : n.length === 9 ? [2, 3, 4] : [2, 4, 4];
    return { body: group(n, sizes), trunk: "0" };
  }
  const sizes = n.length === 9 ? [3, 3, 3] : n.length === 10 ? [3, 3, 4] : [3, 4, 4];
  return { body: group(n, sizes), trunk: "0" };
}

function grouped(phone: ParsedPhone, n: string): Grouped | undefined {
  if (phone.callingCode === "61") return australian(n);
  if (phone.callingCode === "64") return newZealand(n);
  if (phone.country === "NF") return { body: group(n, [1, 5]), trunk: "" };
  if (phone.country === "AQ") return { body: group(n, [2, 4]), trunk: "" };
  return undefined;
}

/**
 * Format a phone number for display or storage. Accepts a string (parsed with
 * `options.defaultCountry`, default "AU") or the result of {@link parsePhone}.
 *
 * - "e164": "+61412345678", for storage.
 * - "international": "+61 412 345 678", "+61 7 3123 4567", "+64 21 123 4567".
 * - "national": "0412 345 678", "07 3123 4567", "1300 123 456", "13 12 34",
 *   "021 123 4567", "(212) 555-0123". Countries without national rules here get the
 *   international form, since their trunk prefixes vary.
 * - "rfc3966": "tel:+61-412-345-678".
 *
 * An invalid number is returned as it was given, trimmed.
 */
export function formatPhone(
  phone: string | ParsedPhone,
  format: PhoneFormat = "international",
  options: ParsePhoneOptions = {},
): string {
  const parsed = typeof phone === "string" ? parsePhone(phone, options) : phone;
  const code = parsed.callingCode;
  const n = parsed.nationalNumber;
  if (!parsed.valid || !code || !n) return parsed.input.trim();
  if (format === "e164") return `+${code}${n}`;

  const known = grouped(parsed, n);
  const nanp = code === "1" && n.length === 10;
  let international: string;
  if (known) international = `+${code} ${known.body}`;
  else if (nanp) international = `+1 ${group(n, [3, 3, 4])}`;
  else international = `+${code} ${genericGroups(n)}`;

  if (format === "rfc3966") return `tel:${international.replace(/ /g, "-")}`;
  if (format === "national") {
    if (known) return `${known.trunk}${known.body}`;
    if (nanp) return `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`;
  }
  return international;
}
