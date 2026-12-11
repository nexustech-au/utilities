// National numbering rules for Australia (and Christmas Island and Cocos), New Zealand,
// Norfolk Island, the Australian Antarctic Territory and North America.
// Patterns are for the national significant number: no trunk 0, no calling code.

import type { PhoneType } from "./types";

interface Rule {
  pattern: RegExp;
  type: PhoneType;
}

// Australia: Telecommunications Numbering Plan 2025 (F2025L00409), schedules 1 to 5, as
// reproduced in ACMA's ITU-T E.129 communication of 18 March 2026. The 2025 plan removed
// premium rate (190x), paging (0163) and the 0550 and 0500 ranges; 1900 to 1920 and 0900
// to 0940 are now Internet of Things numbers.
const AU_RULES: readonly Rule[] = [
  // Mobile: all of 04, and 05 (designated as mobile, not yet released).
  { pattern: /^[45]\d{8}$/, type: "mobile" },
  // Geographic: area code 2, 3, 7 or 8 and an 8-digit local number. Only these local
  // number prefixes are designated (schedule 1), so 02 1234 5678 is not a real number.
  {
    pattern:
      /^(?:2[3-9]\d|3(?:3[0-4]|[45]\d|6[0-578]|[7-9]\d)|7(?:[2-4]\d|5[1-8]|7[02-35-9])|8(?:2[015-9]|41|5[1-578]|[6-9]\d))\d{6}$/,
    type: "landline",
  },
  // 0141, 0142, 0143, 0145 and 0147: satellite (schedule 5).
  { pattern: /^14[12357]\d{6}$/, type: "satellite" },
  // 01980, 01982, 01983 and 01989: data network access.
  { pattern: /^198[0239]\d{5}$/, type: "other" },
  // 0900 to 0940 and 1900 to 1920: Internet of Things.
  { pattern: /^(?:9[0-4]0\d{6}|19[0-2]0\d{6})$/, type: "other" },
  // 1800 and 1801 and 6 digits, or 1802 to 1809 and 3 digits: freephone.
  { pattern: /^180(?:[01]\d{6}|[2-9]\d{3})$/, type: "freephone" },
  // 1300 and 6 digits, 1345 and 4 digits, or 13 and 4 digits: local rate.
  { pattern: /^13(?:00\d{6}|45\d{4}|[1-9]\d{3})$/, type: "local-rate" },
];

// New Zealand: ITU-T E.129 communication for New Zealand, dialling plan of 21 July 2025.
const NZ_RULES: readonly Rule[] = [
  // 021 (8 to 10 digits), 020, 022, 027, 028, 029 (9 or 10) and 026 (8 or 9).
  { pattern: /^(?:21\d{6,8}|2[02789]\d{7,8}|26\d{6,7})$/, type: "mobile" },
  // Area codes 3, 4, 6, 7 and 9 and 7 digits; 240 is Scott Base.
  {
    pattern: /^(?:(?:3[2-79]|4[2-9]|6[235-9]|7[2-57-9]|9[2-9])\d{6}|240\d{5})$/,
    type: "landline",
  },
  // 0800, 0508 and 0809: freephone.
  { pattern: /^(?:800\d{6}|508\d{6}|809\d{6,7})$/, type: "freephone" },
  // 0900: premium rate.
  { pattern: /^900\d{6,8}$/, type: "premium" },
  // 070: personal numbers.
  { pattern: /^70\d{7}$/, type: "other" },
];

// Norfolk Island: +672 3 and 5 digits (ITU notice, 2006); 3 5x and 3 8x are mobile.
const NF_RULES: readonly Rule[] = [
  { pattern: /^3[58]\d{4}$/, type: "mobile" },
  { pattern: /^3\d{5}$/, type: "landline" },
];

// Australian Antarctic Territory stations: +672 1 and 5 digits (ITU notice, 2003).
const AQ_RULES: readonly Rule[] = [{ pattern: /^1\d{5}$/, type: "satellite" }];

const NANP_TOLL_FREE = /^8(?:00|33|44|55|66|77|88)/;

// ACMA's numbers for films and TV: (0x) 5550 xxxx, (0x) 7010 xxxx and a list of mobiles,
// freephone and local rate numbers ("Phone numbers for use in TV shows, films and creative
// works", acma.gov.au, 3 September 2026).
const AU_FICTITIOUS = new Set([
  ..."006 156 157 158 159 110 313 737".split(" ").map((n) => `491570${n}`),
  ..."266 491 804".split(" ").map((n) => `491571${n}`),
  ..."549 665 983".split(" ").map((n) => `491572${n}`),
  ..."770 087".split(" ").map((n) => `491573${n}`),
  ..."118 632".split(" ").map((n) => `491574${n}`),
  ..."254 789".split(" ").map((n) => `491575${n}`),
  ..."398 801".split(" ").map((n) => `491576${n}`),
  ..."426 644".split(" ").map((n) => `491577${n}`),
  ..."957 148 888".split(" ").map((n) => `491578${n}`),
  ..."212 760 455".split(" ").map((n) => `491579${n}`),
  "1800160401",
  ..."707 708 709 710 711".split(" ").flatMap((n) => [`1800975${n}`, `1300975${n}`]),
]);

/** Is this an Australian number ACMA keeps for films, TV and examples? */
export function isFictitious(callingCode: string, national: string): boolean {
  if (callingCode !== "61") return false;
  return AU_FICTITIOUS.has(national) || /^[2378](?:5550|7010)\d{4}$/.test(national);
}

/** Classify a national number, or return undefined if it isn't a valid number there. */
export function classify(
  callingCode: string,
  region: string,
  national: string,
): PhoneType | undefined {
  let rules: readonly Rule[] | undefined;
  if (callingCode === "61") rules = AU_RULES;
  else if (callingCode === "64") rules = NZ_RULES;
  else if (region === "NF") rules = NF_RULES;
  else if (region === "AQ") rules = AQ_RULES;
  if (rules) {
    return rules.find((rule) => rule.pattern.test(national))?.type;
  }
  if (callingCode === "1") {
    if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(national)) return undefined;
    if (NANP_TOLL_FREE.test(national)) return "freephone";
    return national.startsWith("900") ? "premium" : "unknown";
  }
  // Elsewhere: ITU-T E.164 allows up to 15 digits including the calling code.
  if (national.length < 4 || callingCode.length + national.length > 15) return undefined;
  return "unknown";
}
