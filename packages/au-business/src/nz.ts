import { group, stripIdentifier, toDigits } from "./digits";

const IRD_PRIMARY_WEIGHTS = [3, 2, 7, 6, 5, 4, 3, 2] as const;
const IRD_SECONDARY_WEIGHTS = [7, 4, 3, 2, 5, 2, 7, 6] as const;

/**
 * The lowest and highest IRD numbers Inland Revenue treats as valid.
 * The upper limit rose from 150,000,000 to 200,000,000 in 2026.
 */
export const IRD_NUMBER_RANGE = { min: 10_000_000, max: 200_000_000 } as const;

/**
 * Normalise an IRD number (also the New Zealand GST number): strip spaces,
 * hyphens and an "IRD" or "GST" label, and drop leading zeros beyond 9 digits.
 * Returns 8 or 9 digits, or `null`. The check digit is not tested.
 */
export function normaliseIrdNumber(input: string): string | null {
  const value = stripIdentifier(input, ["IRD(?:\\s*(?:no|number))?", "GST(?:\\s*(?:no|number))?"]);
  if (!/^\d{8,9}$/.test(value)) return null;
  // "049-091-850" is written with a leading zero; the number is 49091850.
  return value.length === 9 && value.startsWith("0") ? value.slice(1) : value;
}

function irdCheck(base: readonly number[], weights: readonly number[]): number {
  let sum = 0;
  base.forEach((digit, index) => {
    sum += digit * (weights[index] as number);
  });
  const remainder = sum % 11;
  return remainder === 0 ? 0 : 11 - remainder;
}

/**
 * The check digit for an IRD base number (7 or 8 digits), following Inland
 * Revenue's published steps: weights 3, 2, 7, 6, 5, 4, 3, 2 on the base padded
 * to 8 digits; if that gives 10, the secondary weights 7, 4, 3, 2, 5, 2, 7, 6;
 * if that also gives 10, no check digit exists and this returns `null`.
 */
export function irdCheckDigit(base: string): number | null {
  if (!/^\d{7,8}$/.test(base)) return null;
  const digits = toDigits(base.padStart(8, "0"));
  const primary = irdCheck(digits, IRD_PRIMARY_WEIGHTS);
  if (primary !== 10) return primary;
  const secondary = irdCheck(digits, IRD_SECONDARY_WEIGHTS);
  return secondary === 10 ? null : secondary;
}

/**
 * True when the input is a valid IRD number (which is also the NZ GST number):
 * in Inland Revenue's valid range and with a matching check digit.
 */
export function isValidIrdNumber(input: string): boolean {
  const ird = normaliseIrdNumber(input);
  if (ird === null) return false;
  const value = Number(ird);
  if (value < IRD_NUMBER_RANGE.min || value > IRD_NUMBER_RANGE.max) return false;
  return irdCheckDigit(ird.slice(0, -1)) === Number(ird.slice(-1));
}

/** Format a valid IRD number as "049-091-850" (9 digits with a leading zero). */
export function formatIrdNumber(input: string): string | null {
  const ird = normaliseIrdNumber(input);
  if (ird === null || !isValidIrdNumber(ird)) return null;
  return group(ird.padStart(9, "0"), [3, 3, 3]).replaceAll(" ", "-");
}

/** Alias: the NZ GST number is the IRD number. */
export const isValidNzGstNumber: (input: string) => boolean = isValidIrdNumber;
