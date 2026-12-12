import { callingCodeFor, regionFor, splitCallingCode } from "./calling-codes";
import { classify, isFictitious } from "./national";
import type { ParsedPhone, PhoneInvalidReason } from "./types";

/** Options for {@link parsePhone}. */
export interface ParsePhoneOptions {
  /** The country a number without "+" or an international prefix is from. Default "AU". */
  defaultCountry?: string;
}

// Calling codes whose national numbers never start with 0, so a stray trunk 0 written
// after the calling code ("+61 (0)412", "+610412") can be dropped safely.
const TRUNK_ZERO = new Set(
  (
    "20 27 30 31 32 33 34 41 43 44 46 49 60 61 62 63 64 66 81 82 84 86 90 91 92 93 94 95 98 " +
    "233 234 254 255 256 353 358 880 961 962 963 964 966 971 972"
  ).split(" "),
);
// Countries whose trunk prefix is 0 (for national numbers written without "+").
const TRUNK_ZERO_REGIONS = new Set(
  (
    "AU CX CC NZ GB GG JE IM DE FR NL BE CH AT SE FI AX IE IN PK BD LK ID MY PH TH VN JP " +
    "KR CN TR EG ZA NG KE TZ UG GH IR IL AE SA JO LB SY IQ AF MM"
  ).split(" "),
);

function invalid(input: string, reason: PhoneInvalidReason): ParsedPhone {
  return { valid: false, input, type: "unknown", reason };
}

/** The international prefixes people type in place of "+", for a home country. */
function stripInternationalPrefix(digits: string, home: string): string | undefined {
  if (["AU", "CX", "CC"].includes(home) && digits.startsWith("0011")) return digits.slice(4);
  if (callingCodeFor(home) === "1" && digits.startsWith("011")) return digits.slice(3);
  if (digits.startsWith("00")) return digits.slice(2);
  return undefined;
}

/**
 * Parse a phone number written any common way: spaces, dots, hyphens, brackets,
 * "+61 (0)412 345 678", "+610412345678", "0061 412 345 678", "0011 61 412 345 678",
 * "tel:+61-412-345-678", or a national number such as "0412 345 678".
 * Numbers without a "+" or an international prefix are read as `defaultCountry` numbers.
 */
export function parsePhone(input: string, options: ParsePhoneOptions = {}): ParsedPhone {
  if (typeof input !== "string" || input.trim() === "")
    return invalid(String(input ?? ""), "empty");
  const home = (options.defaultCountry ?? "AU").toUpperCase();
  let text = input.trim().replace(/^tel:/i, "");
  // "+61 (0)412": the bracketed trunk 0 is not dialled from overseas.
  text = text.replace(/\(\s*0\s*\)/g, "");
  if (!/^\+?[\d\s().\-/ ]+$/.test(text)) return invalid(input, "invalid-characters");
  let digits = text.replace(/\D/g, "");
  if (digits.length > 17) return invalid(input, "too-long");
  if (digits.length < 3) return invalid(input, "too-short");

  let international = text.startsWith("+");
  if (!international) {
    const stripped = stripInternationalPrefix(digits, home);
    if (stripped !== undefined) {
      digits = stripped;
      international = true;
    }
  }

  let callingCode: string;
  let national: string;
  let nonGeographic = false;
  if (international) {
    const split = splitCallingCode(digits);
    if (!split) return invalid(input, "unknown-calling-code");
    callingCode = split.code;
    national = split.rest;
    nonGeographic = split.nonGeographic;
    if (TRUNK_ZERO.has(callingCode) && national.startsWith("0")) national = national.slice(1);
  } else {
    const code = callingCodeFor(home);
    if (!code) return invalid(input, "unknown-default-country");
    callingCode = code;
    national = digits;
    if (TRUNK_ZERO_REGIONS.has(home) && national.startsWith("0")) national = national.slice(1);
    else if (
      // "61412345678", or "1 212 555 0123" in North America: the calling code without "+".
      national.startsWith(code) &&
      classify(code, home, national) === undefined &&
      classify(code, home, national.slice(code.length)) !== undefined
    ) {
      national = national.slice(code.length);
    } else if (code === "7" && national.length === 11 && national.startsWith("8")) {
      national = national.slice(1);
    }
  }

  if (national.length < 3) return invalid(input, "too-short");
  if (callingCode.length + national.length > 15) return invalid(input, "too-long");

  if (nonGeographic) {
    if (national.length < 6) return invalid(input, "too-short");
    return {
      valid: true,
      input,
      e164: `+${callingCode}${national}`,
      callingCode,
      nationalNumber: national,
      type: "non-geographic",
    };
  }

  const country = regionFor(callingCode, national) ?? "";
  const type = classify(callingCode, country, national);
  if (type === undefined) {
    return { ...invalid(input, "invalid-number"), country, callingCode, nationalNumber: national };
  }
  const result: ParsedPhone = {
    valid: true,
    input,
    e164: `+${callingCode}${national}`,
    country,
    callingCode,
    nationalNumber: national,
    type,
  };
  if (isFictitious(callingCode, national)) result.fictitious = true;
  return result;
}

/** Shorthand: the E.164 form of a valid number, or undefined. */
export function toE164(input: string, options: ParsePhoneOptions = {}): string | undefined {
  const parsed = parsePhone(input, options);
  return parsed.valid ? parsed.e164 : undefined;
}
