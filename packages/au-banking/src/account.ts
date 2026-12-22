/**
 * Longest account number that fits the account field of an ABA (direct entry) detail record.
 * The field is 9 characters (positions 9 to 17).
 */
export const MAX_ACCOUNT_LENGTH = 9;

/**
 * Remove spaces and hyphens from an account number. Returns null if anything other than digits
 * is left, or nothing is left. Leading zeros are kept, because they are part of the number.
 */
export function normaliseAccountNumber(account: string): string | null {
  const digits = account.replace(/[\s-]/g, "");
  return /^\d+$/.test(digits) ? digits : null;
}

/**
 * True if the account number is 1 to 9 digits (after removing spaces and hyphens) and is not all
 * zeros. This checks format only. Australia has no public, universal check digit for account
 * numbers: each institution has its own rules, so only the bank can say an account exists.
 */
export function isValidAccountNumber(account: string): boolean {
  const digits = normaliseAccountNumber(account);
  return digits !== null && digits.length <= MAX_ACCOUNT_LENGTH && /[1-9]/.test(digits);
}

/**
 * Shortest account number {@link splitBsbAndAccount} accepts. Without a floor, any run of 7 or
 * more digits would split into a BSB and an account. Six digits is a common shortest length for
 * Australian account numbers.
 */
export const MIN_SPLIT_ACCOUNT_LENGTH = 6;

/** A BSB and an account number, as split by {@link splitBsbAndAccount}. */
export interface BsbAndAccount {
  /** The BSB as NNN-NNN. */
  readonly bsb: string;
  /** The account number, digits only. Leading zeros are kept. */
  readonly account: string;
}

/**
 * Split a BSB and account number printed as one value, as on a cheque: "062-000 12345678",
 * "062-000-12345678" or "06200012345678". Whitespace around the value is ignored. The BSB is
 * 3 digits, an optional single space or hyphen, then 3 digits. An optional single space or hyphen
 * may follow. The account is digits, with single spaces or hyphens allowed between them, and must
 * be {@link MIN_SPLIT_ACCOUNT_LENGTH} to {@link MAX_ACCOUNT_LENGTH} digits and pass
 * {@link isValidAccountNumber}. Returns null for anything else.
 */
export function splitBsbAndAccount(value: string): BsbAndAccount | null {
  // Each repetition of the account group consumes exactly one digit, so matching is linear.
  const match = /^(\d{3})[ -]?(\d{3})[ -]?(\d(?:[ -]?\d)*)$/.exec(value.trim());
  if (!match) return null;
  const account = (match[3] as string).replace(/[ -]/g, "");
  if (account.length < MIN_SPLIT_ACCOUNT_LENGTH || !isValidAccountNumber(account)) return null;
  return { bsb: `${match[1]}-${match[2]}`, account };
}
