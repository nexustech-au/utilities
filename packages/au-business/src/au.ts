import {
  endsLikeDecimal,
  group,
  isDigits,
  numberDigits,
  type RestoredIdentifier,
  stripIdentifier,
  toDigits,
} from "./digits";

const ABN_WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19] as const;
const ACN_WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 1] as const;

// ---------------------------------------------------------------------------
// ABN
// ---------------------------------------------------------------------------

/**
 * Normalise an ABN: strip spaces, hyphens, dots and an "ABN" label.
 * Returns the 11 digits, or `null` when the input can't be an ABN
 * (wrong length or other characters). The check digits are not tested.
 */
export function normaliseAbn(input: string): string | null {
  const value = stripIdentifier(input, ["ABN"]);
  return isDigits(value, 11) ? value : null;
}

/**
 * True when the input is a valid ABN, using the ABR's published check:
 * subtract 1 from the first digit, weight the digits
 * 10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19, and the sum must divide by 89.
 * The first digit can't be 0.
 */
export function isValidAbn(input: string): boolean {
  const abn = normaliseAbn(input);
  if (abn === null || abn.startsWith("0")) return false;
  const digits = toDigits(abn);
  let sum = 0;
  digits.forEach((digit, index) => {
    sum += (index === 0 ? digit - 1 : digit) * (ABN_WEIGHTS[index] as number);
  });
  return sum % 89 === 0;
}

/** Format a valid ABN as "51 824 753 556". Returns `null` when it isn't valid. */
export function formatAbn(input: string): string | null {
  const abn = normaliseAbn(input);
  return abn !== null && isValidAbn(abn) ? group(abn, [2, 3, 3, 3]) : null;
}

// ---------------------------------------------------------------------------
// GST branch numbers
// ---------------------------------------------------------------------------

/**
 * Normalise a GST branch registration number: the parent's ABN followed by a
 * 3-digit branch number, such as "51 824 753 556 004". Strips spaces,
 * hyphens, dots and an "ABN" or "GST" label. Returns the 14 digits, or `null`
 * when the input has the wrong length or other characters. The ABN's check
 * digits are not tested.
 */
export function normaliseGstBranchNumber(input: string): string | null {
  const value = stripIdentifier(input, ["ABN", "GST"]);
  return isDigits(value, 14) ? value : null;
}

/**
 * Split a valid GST branch number into the parent's ABN and the branch number.
 * Returns `null` unless the first 11 digits are a valid ABN and the branch is
 * 001 to 999 (000 is not a branch).
 */
export function parseGstBranchNumber(input: string): { abn: string; branch: string } | null {
  const value = normaliseGstBranchNumber(input);
  if (value === null) return null;
  const abn = value.slice(0, 11);
  const branch = value.slice(11);
  return branch !== "000" && isValidAbn(abn) ? { abn, branch } : null;
}

/** True when the input is a valid GST branch number: see {@link parseGstBranchNumber}. */
export function isValidGstBranchNumber(input: string): boolean {
  return parseGstBranchNumber(input) !== null;
}

/** Format a valid GST branch number as "51 824 753 556 004". `null` when it isn't valid. */
export function formatGstBranchNumber(input: string): string | null {
  const parsed = parseGstBranchNumber(input);
  return parsed === null ? null : `${formatAbn(parsed.abn)} ${parsed.branch}`;
}

/**
 * The ABN in an ABN or a GST branch number, or `null` when the input is
 * neither. Used by the ABR client, so lookups accept either.
 */
export function abnOf(input: string): string | null {
  const abn = normaliseAbn(input);
  if (abn !== null) return isValidAbn(abn) ? abn : null;
  return parseGstBranchNumber(input)?.abn ?? null;
}

// ---------------------------------------------------------------------------
// ACN, ARBN, ARSN
// ---------------------------------------------------------------------------

function normaliseNine(input: string, labels: readonly string[]): string | null {
  const value = stripIdentifier(input, labels);
  return isDigits(value, 9) ? value : null;
}

/** The ASIC check digit for the first 8 digits of an ACN, ARBN or ARSN. */
export function acnCheckDigit(firstEight: string): number | null {
  if (!isDigits(firstEight, 8)) return null;
  let sum = 0;
  toDigits(firstEight).forEach((digit, index) => {
    sum += digit * (ACN_WEIGHTS[index] as number);
  });
  return (10 - (sum % 10)) % 10;
}

function isValidNine(value: string | null): boolean {
  if (value === null) return false;
  return acnCheckDigit(value.slice(0, 8)) === Number(value[8]);
}

/** Normalise an ACN to its 9 digits, or `null`. The check digit is not tested. */
export function normaliseAcn(input: string): string | null {
  return normaliseNine(input, ["ACN"]);
}

/**
 * True when the input is a valid ACN: weight the first 8 digits 8 down to 1,
 * and the check digit is (10 - sum mod 10) mod 10.
 */
export function isValidAcn(input: string): boolean {
  return isValidNine(normaliseAcn(input));
}

/** Format a valid ACN as "000 014 675". Returns `null` when it isn't valid. */
export function formatAcn(input: string): string | null {
  const acn = normaliseAcn(input);
  return isValidNine(acn) ? group(acn as string, [3, 3, 3]) : null;
}

/**
 * Put back the leading zeros of an ACN that was stored as a number, such as
 * 4085616 for ACN 004 085 616. Use it only for a value already known to be an
 * ACN, such as one from an ACN column or labelled "ACN". A random 7 or 8 digit
 * number passes the ACN check about 1 time in 10, so this can't tell an ACN
 * from any other number.
 *
 * - 7 or 8 digits, written as a number (digits only, no leading 0, an optional
 *   "ACN" label), are padded to 9 with zeros. The result must pass the ACN
 *   check, and comes back with `restored: true`.
 * - A valid 9-digit ACN, in any form {@link isValidAcn} accepts, comes back
 *   unchanged with `restored: false`, so callers can use this one function.
 * - Anything else gives `null`, including spreadsheet forms like "4085616.0".
 *
 * Always tell the user, or record, when `restored` is true. {@link isValidAcn}
 * and {@link normaliseAcn} never restore zeros.
 */
export function restoreAcn(input: string): RestoredIdentifier | null {
  if (endsLikeDecimal(input)) return null;
  const acn = normaliseAcn(input);
  if (acn !== null) return isValidNine(acn) ? { value: acn, restored: false } : null;
  const short = numberDigits(input, ["ACN"]);
  if (short === null || short.length < 7 || short.length > 8) return null;
  const padded = short.padStart(9, "0");
  return isValidNine(padded) ? { value: padded, restored: true } : null;
}

/** Normalise an ARBN (Australian Registered Body Number) to 9 digits, or `null`. */
export function normaliseArbn(input: string): string | null {
  return normaliseNine(input, ["ARBN"]);
}

/** True when the input is a valid ARBN. ASIC builds ARBNs with the ACN formula. */
export function isValidArbn(input: string): boolean {
  return isValidNine(normaliseArbn(input));
}

/** Format a valid ARBN as "123 456 789", or `null`. */
export function formatArbn(input: string): string | null {
  const arbn = normaliseArbn(input);
  return isValidNine(arbn) ? group(arbn as string, [3, 3, 3]) : null;
}

/** Normalise an ARSN (Australian Registered Scheme Number) to 9 digits, or `null`. */
export function normaliseArsn(input: string): string | null {
  return normaliseNine(input, ["ARSN"]);
}

/** True when the input is a valid ARSN. ASIC builds ARSNs with the ACN formula. */
export function isValidArsn(input: string): boolean {
  return isValidNine(normaliseArsn(input));
}

/** Format a valid ARSN as "123 456 789", or `null`. */
export function formatArsn(input: string): string | null {
  const arsn = normaliseArsn(input);
  return isValidNine(arsn) ? group(arsn as string, [3, 3, 3]) : null;
}

// ---------------------------------------------------------------------------
// ABN <-> ACN
// ---------------------------------------------------------------------------

/**
 * The ABN a company gets from its ACN: the 9-digit ACN with two check digits
 * in front. Returns `null` when the ACN isn't valid.
 *
 * The ABN check allows two prefixes ("10" and "99") when the weighted sum of
 * the ACN digits divides by 89. This returns "99" in that case, so the prefix
 * is always 11 to 99, matching common practice (python-stdnum does the same).
 * Look the ABN up on the ABR to be sure.
 */
export function abnFromAcn(input: string): string | null {
  const acn = normaliseAcn(input);
  if (acn === null || !isValidNine(acn)) return null;
  let sum = 0;
  toDigits(acn).forEach((digit, index) => {
    sum += digit * (ABN_WEIGHTS[index + 2] as number);
  });
  // We need 10 * (d1 - 1) + d2 + sum ≡ 0 (mod 89), with the prefix in 11..99.
  const prefix = 11 + ((((-sum - 1) % 89) + 89) % 89);
  return `${prefix}${acn}`;
}

/**
 * The ACN that an ABN was possibly built from: its last 9 digits, when the ABN
 * is valid and those digits are a valid ACN. Returns `null` otherwise.
 *
 * This is only a possibility. Many ABNs that aren't company ABNs (sole traders,
 * trusts, partnerships) also end in 9 digits that pass the ACN check by chance,
 * about 1 time in 10. Use the ABR record's `acn` field for the real answer.
 */
export function possibleAcnFromAbn(input: string): string | null {
  const abn = normaliseAbn(input);
  if (abn === null || !isValidAbn(abn)) return null;
  const acn = abn.slice(2);
  return isValidNine(acn) ? acn : null;
}

/** Alias of {@link possibleAcnFromAbn}. The result is only a possible ACN. */
export const acnFromAbn: (input: string) => string | null = possibleAcnFromAbn;
