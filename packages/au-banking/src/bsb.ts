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
 * Put a BSB in the standard NNN-NNN form. Accepts "062000", "062-000" and "062 000".
 * Returns null if the input is not six digits once spaces and one hyphen are removed.
 */
export function normaliseBsb(bsb: string): string | null {
  const match = /^\s*(\d{3})[\s-]?(\d{3})\s*$/.exec(bsb);
  if (!match) return null;
  return `${match[1]}-${match[2]}`;
}

/** True if the BSB is six digits, written as NNNNNN, NNN-NNN or NNN NNN. Checks format only. */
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
