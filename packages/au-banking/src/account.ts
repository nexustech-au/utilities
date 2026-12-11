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
