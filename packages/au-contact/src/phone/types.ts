/** What kind of number a phone number is. */
export type PhoneType =
  | "mobile"
  | "landline"
  | "freephone"
  | "local-rate"
  | "premium"
  | "satellite"
  | "voip"
  | "non-geographic"
  | "other"
  | "unknown";

/** Why a number couldn't be parsed. */
export type PhoneInvalidReason =
  | "empty"
  | "invalid-characters"
  | "too-short"
  | "too-long"
  | "unknown-calling-code"
  | "unknown-default-country"
  | "invalid-number";

/** The result of {@link parsePhone}. */
export interface ParsedPhone {
  /** True when the number fits its country's numbering plan. */
  valid: boolean;
  /** The input, as given. */
  input: string;
  /** E.164 form for storage: "+61412345678". */
  e164?: string;
  /** ISO 3166-1 alpha-2 region, such as "AU", "CX" or "JM". Absent for +800, +881 and so on. */
  country?: string;
  /** Calling code without "+": "61". */
  callingCode?: string;
  /** National significant number, without the trunk 0: "412345678". */
  nationalNumber?: string;
  type: PhoneType;
  /** True for numbers ACMA keeps for films, TV and examples, such as 0491 570 156. */
  fictitious?: boolean;
  /** Why the number is invalid. */
  reason?: PhoneInvalidReason;
}
