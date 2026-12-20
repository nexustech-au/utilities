import type { BsbDirectory } from "./directory";
import { INSTITUTION_ROWS } from "./institutions";

/** A financial institution that owns a range of BSBs. */
export interface Institution {
  /** BSB prefix that identifies the institution: 2 or 3 digits, e.g. "06" or "633". */
  readonly prefix: string;
  /** AusPayNet mnemonic, e.g. "CBA". */
  readonly mnemonic: string;
  /** Institution name, as AusPayNet publishes it. */
  readonly name: string;
}

/** What the digits of a BSB say about it. */
export interface BsbInfo {
  /** The BSB as NNN-NNN. */
  readonly bsb: string;
  /** The institution that owns the BSB's prefix, or null if the prefix is not in the bundled table. */
  readonly institution: Institution | null;
  /**
   * The state digit (the third digit). Null when the institution has a 3-digit prefix,
   * because then the third digit is part of the institution code.
   */
  readonly stateDigit: string | null;
  /**
   * States the digit is conventionally used for, e.g. ["NSW", "ACT"] for 2.
   * Empty for 0, 1, 8 and 9, and when there is no state digit. This is a convention, not a rule:
   * many institutions use one BSB for the whole country.
   */
  readonly states: readonly string[];
}

const institutionsByPrefix = new Map<string, Institution>(
  INSTITUTION_ROWS.map(([prefix, mnemonic, name]) => [prefix, { prefix, mnemonic, name }]),
);

/**
 * Australian state for each BSB state digit. Westpac's Australian Direct Entry file format guide
 * lists 2 NSW, 3 VIC, 4 QLD, 5 SA, 6 WA, 7 TAS, and says 0, 1, 8 and 9 are also valid.
 * ACT branches share 2 with NSW and NT branches share 5 with SA.
 */
const STATES: Readonly<Record<string, readonly string[]>> = {
  "2": ["NSW", "ACT"],
  "3": ["VIC"],
  "4": ["QLD"],
  "5": ["SA", "NT"],
  "6": ["WA"],
  "7": ["TAS"],
};

/**
 * Put a BSB in the standard NNN-NNN form. Accepts "062000", "062-000", "062 000" and
 * "062 - 000": between the two groups of three digits there may be one hyphen, with or without
 * whitespace on either side, or whitespace alone. Returns null for anything else, such as two
 * hyphens or another separator.
 */
export function normaliseBsb(bsb: string): string | null {
  // The separator is a hyphen with optional whitespace around it, or whitespace alone. Don't
  // write it as \s*-?\s*: with the hyphen optional, the two adjacent \s* runs can split a long run
  // of whitespace every possible way, and a non-matching input then takes quadratic time.
  const match = /^\s*(\d{3})(?:\s*-\s*|\s+)?(\d{3})\s*$/.exec(bsb);
  if (!match) return null;
  return `${match[1]}-${match[2]}`;
}

/** True if the BSB is six digits in a form {@link normaliseBsb} accepts. Checks format only. */
export function isValidBsb(bsb: string): boolean {
  return normaliseBsb(bsb) !== null;
}

/** Find the institution that owns a BSB, from the bundled AusPayNet table. */
export function findInstitution(bsb: string): Institution | null {
  const normal = normaliseBsb(bsb);
  if (normal === null) return null;
  return (
    institutionsByPrefix.get(normal.slice(0, 3)) ??
    institutionsByPrefix.get(normal.slice(0, 2)) ??
    null
  );
}

/** All institutions in the bundled table, ordered by prefix. */
export function listInstitutions(): readonly Institution[] {
  return [...institutionsByPrefix.values()];
}

/**
 * Read the institution and state from a BSB's digits. Returns null if the BSB is not valid.
 * This does not say whether the branch exists: use a BSB directory for that.
 */
export function bsbInfo(bsb: string): BsbInfo | null {
  const normal = normaliseBsb(bsb);
  if (normal === null) return null;
  const institution = findInstitution(normal);
  const stateDigit = institution?.prefix.length === 3 ? null : normal.charAt(2);
  const states = stateDigit === null ? [] : (STATES[stateDigit] ?? []);
  return { bsb: normal, institution, stateDigit, states };
}

/**
 * What {@link restoreBsb} returns. When `restored` is true, `confirmedBy` says what proved the
 * restored BSB: `"directory"` when it is listed in the directory you passed, `"institution"` when
 * its prefix belongs to an institution in the bundled table. When `restored` is false the BSB
 * was already six digits, nothing was checked, and `confirmedBy` is null.
 */
export type RestoredBsb =
  | {
      /** The BSB as NNN-NNN. */
      readonly bsb: string;
      readonly restored: false;
      readonly confirmedBy: null;
    }
  | {
      /** The BSB as NNN-NNN, with its leading 0 put back. */
      readonly bsb: string;
      readonly restored: true;
      readonly confirmedBy: "directory" | "institution";
    };

/**
 * Put back the leading 0 of a BSB that was stored as a number, such as 12003 for 012-003.
 * BSBs that start with 0 belong to ANZ (01), Westpac (03, 04), NAB (05, 08), CBA (06), the
 * Reserve Bank (09) and Northern Trust (020).
 *
 * - Five digits with no leading 0, optionally with whitespace around them, get a 0 in front.
 *   With a `directory`, the padded BSB must be listed in it (closed and merged BSBs count).
 *   Without one, its prefix must belong to an institution in the bundled table. Otherwise the
 *   result is null: a directory is never overruled by the table.
 * - A six-digit BSB, in any form {@link normaliseBsb} accepts, comes back as NNN-NNN with
 *   `restored: false`. It is not looked up, even when you pass a directory: this function only
 *   decides about the missing 0. Use `directory.lookup` to check that a BSB exists.
 * - Anything else gives null, including spreadsheet forms like "12003.0".
 * - A number instead of a string throws a TypeError, as the `@nexustech/au-business` restore
 *   functions do. Convert it with `String(value)` if you mean it.
 *
 * Always tell the user, or record, when `restored` is true. {@link normaliseBsb} and
 * {@link isValidBsb} never restore zeros.
 */
export function restoreBsb(value: string, directory?: BsbDirectory): RestoredBsb | null {
  if (typeof value !== "string") throw new TypeError("restoreBsb: the BSB must be a string");
  const bsb = normaliseBsb(value);
  if (bsb !== null) return { bsb, restored: false, confirmedBy: null };
  const match = /^\s*([1-9]\d{4})\s*$/.exec(value);
  if (!match) return null;
  const padded = normaliseBsb(`0${match[1]}`) as string;
  if (directory !== undefined) {
    return directory.lookup(padded) === null
      ? null
      : { bsb: padded, restored: true, confirmedBy: "directory" };
  }
  return findInstitution(padded) === null
    ? null
    : { bsb: padded, restored: true, confirmedBy: "institution" };
}
