import { type ParsePhoneOptions, parsePhone } from "./parse";
import type { ParsedPhone, PhoneType } from "./types";

/**
 * Which numbers to accept. Countries are ISO 3166-1 alpha-2 codes ("AU", "CX", "JM").
 * An entry starting with "+" is a number prefix instead, such as "+88213" or "+1876".
 */
export interface PhonePolicyOptions {
  /** Accept only these countries or prefixes. Leave out to accept every country. */
  allow?: readonly string[];
  /** Refuse these countries or prefixes, even if allowed. */
  deny?: readonly string[];
  /** Accept only these number types. */
  allowTypes?: readonly PhoneType[];
  /** Refuse these number types. */
  denyTypes?: readonly PhoneType[];
  /** Accept ACMA's numbers for films and TV (0491 570 156). Default false. */
  allowFictitious?: boolean;
}

/** Why a number was refused. */
export type PhonePolicyReason =
  | "invalid"
  | "fictitious"
  | "denied-country"
  | "country-not-allowed"
  | "denied-type"
  | "type-not-allowed";

/** The result of a policy check. */
export interface PhonePolicyResult {
  ok: boolean;
  reason?: PhonePolicyReason;
  /** A sentence explaining the refusal. */
  message?: string;
  /** The parsed number. */
  phone: ParsedPhone;
}

/** A set of rules for which phone numbers to accept, for example before sending an SMS. */
export interface PhonePolicy {
  /** Check a number, given as text (parsed with `defaultCountry`, default "AU") or parsed. */
  check(phone: string | ParsedPhone, options?: ParsePhoneOptions): PhonePolicyResult;
  /** The merged rules. */
  readonly options: Readonly<PhonePolicyOptions>;
}

/** Australia and the external territories that share its numbering: CX, CC and NF. */
export const AU_ONLY: PhonePolicyOptions = { allow: ["AU", "CX", "CC", "NF"] };

/** Australia (with CX, CC and NF) and New Zealand. */
export const AU_NZ: PhonePolicyOptions = { allow: [...(AU_ONLY.allow ?? []), "NZ"] };

/**
 * Australia, New Zealand and the Pacific: the Pacific Islands Forum's members (Cook Islands,
 * Fiji, French Polynesia, Kiribati, Marshall Islands, Micronesia, Nauru, New Caledonia,
 * Niue, Palau, Papua New Guinea, Samoa, Solomon Islands, Tonga, Tuvalu, Vanuatu) and
 * associate members (Tokelau, Wallis and Futuna, American Samoa, Guam, Northern Mariana
 * Islands). Timor-Leste, a Forum observer, is left out.
 */
export const AU_NZ_PACIFIC: PhonePolicyOptions = {
  allow: [
    ...(AU_NZ.allow ?? []),
    "CK",
    "FJ",
    "PF",
    "KI",
    "MH",
    "FM",
    "NR",
    "NC",
    "NU",
    "PW",
    "PG",
    "WS",
    "SB",
    "TO",
    "TV",
    "VU",
    "TK",
    "WF",
    "AS",
    "GU",
    "MP",
  ],
};

/**
 * Countries named as SMS pumping or toll fraud targets by at least two independent published
 * sources, as at December 2026, plus non-geographic, premium rate and satellite numbers.
 * Review it before relying on it: providers change their lists often. Sources, and the
 * countries each names, are in the README.
 */
export const KNOWN_ABUSE: PhonePolicyOptions = {
  deny: [
    // Named by three sources.
    "AF",
    "AO",
    "BD",
    "MN",
    "NG",
    "TJ",
    // Named by two sources.
    "AG",
    "AM",
    "AZ",
    "BF",
    "BG",
    "BI",
    "BO",
    "BZ",
    "CD",
    "CF",
    "CI",
    "DZ",
    "GH",
    "GM",
    "GY",
    "ID",
    "IR",
    "JM",
    "KH",
    "KI",
    "MA",
    "MG",
    "MM",
    "PH",
    "RU",
    "SL",
    "TL",
    "UA",
    "UG",
    "ZM",
    "ZW",
  ],
  denyTypes: ["non-geographic", "premium", "satellite"],
};

function union<T>(a: readonly T[] | undefined, b: readonly T[] | undefined): T[] | undefined {
  if (!a && !b) return undefined;
  return [...new Set([...(a ?? []), ...(b ?? [])])];
}

/** Does a country or "+prefix" list include this number? */
function listed(list: readonly string[], phone: ParsedPhone): boolean {
  return list.some((entry) =>
    entry.startsWith("+")
      ? (phone.e164 ?? "").startsWith(`+${entry.replace(/\D/g, "")}`)
      : entry.toUpperCase() === phone.country,
  );
}

/**
 * Build a phone policy from one or more sets of rules. Lists are merged: allow lists and deny
 * lists are each combined, and a deny always beats an allow. So
 * `createPhonePolicy(AU_NZ_PACIFIC, KNOWN_ABUSE)` accepts the Pacific except Kiribati.
 */
export function createPhonePolicy(...rules: PhonePolicyOptions[]): PhonePolicy {
  const options: PhonePolicyOptions = {};
  for (const rule of rules) {
    const allow = union(options.allow, rule.allow);
    const deny = union(options.deny, rule.deny);
    const allowTypes = union(options.allowTypes, rule.allowTypes);
    const denyTypes = union(options.denyTypes, rule.denyTypes);
    if (allow) options.allow = allow;
    if (deny) options.deny = deny;
    if (allowTypes) options.allowTypes = allowTypes;
    if (denyTypes) options.denyTypes = denyTypes;
    if (rule.allowFictitious) options.allowFictitious = true;
  }

  return {
    options,
    check(input, parseOptions) {
      const phone = typeof input === "string" ? parsePhone(input, parseOptions) : input;
      const refuse = (reason: PhonePolicyReason, message: string): PhonePolicyResult => ({
        ok: false,
        reason,
        message,
        phone,
      });
      if (!phone.valid) return refuse("invalid", "Not a valid phone number");
      if (phone.fictitious && !options.allowFictitious) {
        return refuse("fictitious", "This number is reserved for films and TV");
      }
      const where = phone.country ?? `+${phone.callingCode}`;
      if (options.deny && listed(options.deny, phone)) {
        return refuse("denied-country", `Numbers from ${where} are not accepted`);
      }
      if (options.allow && !listed(options.allow, phone)) {
        return refuse("country-not-allowed", `Numbers from ${where} are not accepted`);
      }
      if (options.denyTypes?.includes(phone.type)) {
        return refuse("denied-type", `${phone.type} numbers are not accepted`);
      }
      if (options.allowTypes && !options.allowTypes.includes(phone.type)) {
        return refuse("type-not-allowed", `${phone.type} numbers are not accepted`);
      }
      return { ok: true, phone };
    },
  };
}
