import { describe, expect, test } from "bun:test";
import {
  AU_NZ,
  AU_NZ_PACIFIC,
  AU_ONLY,
  callingCodeFor,
  createPhonePolicy,
  formatPhone,
  KNOWN_ABUSE,
  NON_GEOGRAPHIC_CODES,
  parsePhone,
  regionFor,
  regionsForCallingCode,
  toE164,
} from "../src/index";

describe("parsePhone: Australian input forms", () => {
  const forms = [
    "0412 345 678",
    "0412345678",
    "0412.345.678",
    "0412-345-678",
    "(04) 1234 5678",
    "+61 412 345 678",
    "+61 (0)412 345 678",
    "+610412345678",
    "0061 412 345 678",
    "0011 61 412 345 678",
    "0011 61 0412 345 678",
    "61412345678",
    "tel:+61-412-345-678",
    " +61 412 345 678 ",
  ];
  for (const form of forms) {
    test(form, () => {
      const phone = parsePhone(form);
      expect(phone.valid).toBe(true);
      expect(phone.e164).toBe("+61412345678");
      expect(phone.country).toBe("AU");
      expect(phone.callingCode).toBe("61");
      expect(phone.nationalNumber).toBe("412345678");
      expect(phone.type).toBe("mobile");
    });
  }
});

describe("parsePhone: Australian number types (Numbering Plan 2025)", () => {
  const cases: Array<[string, string, string]> = [
    ["02 9876 5432", "+61298765432", "landline"],
    ["03 9123 4567", "+61391234567", "landline"],
    ["07 3123 4567", "+61731234567", "landline"],
    ["08 8123 4567", "+61881234567", "landline"],
    ["05 1234 5678", "+61512345678", "mobile"],
    ["0145 123 456", "+61145123456", "satellite"],
    ["0147 123 456", "+61147123456", "satellite"],
    ["0198 012 345", "+61198012345", "other"],
    ["0900 123 456", "+61900123456", "other"],
    ["1900 123 456", "+611900123456", "other"],
    ["1800 123 456", "+611800123456", "freephone"],
    ["180 2345", "+611802345", "freephone"],
    ["1300 123 456", "+611300123456", "local-rate"],
    ["13 12 34", "+61131234", "local-rate"],
    ["1345 1234", "+6113451234", "local-rate"],
  ];
  for (const [input, e164, type] of cases) {
    test(`${input} is ${type}`, () => {
      const phone = parsePhone(input);
      expect(phone.valid).toBe(true);
      expect(phone.e164).toBe(e164);
      expect(phone.type).toBe(type as never);
    });
  }

  test("local numbers outside the designated ranges are invalid", () => {
    for (const input of ["02 1234 5678", "07 1234 5678", "03 3512 3456", "08 2212 3456"]) {
      const phone = parsePhone(input);
      expect(phone.valid).toBe(false);
      expect(phone.reason).toBe("invalid-number");
      expect(phone.e164).toBeUndefined();
    }
  });

  test("ranges that are not designated are invalid", () => {
    expect(parsePhone("0144 123 456").valid).toBe(false);
    expect(parsePhone("0412 345 67").valid).toBe(false);
    expect(parsePhone("1301 123 456").valid).toBe(false);
  });

  test("ACMA's numbers for films and TV are valid but marked", () => {
    expect(parsePhone("0491 570 156").fictitious).toBe(true);
    expect(parsePhone("02 5550 1234").fictitious).toBe(true);
    expect(parsePhone("03 7010 1234").fictitious).toBe(true);
    expect(parsePhone("1800 160 401").fictitious).toBe(true);
    expect(parsePhone("1300 975 709").fictitious).toBe(true);
    expect(parsePhone("0412 345 678").fictitious).toBeUndefined();
    expect(parsePhone("+64 21 555 0123").fictitious).toBeUndefined();
  });
});

describe("parsePhone: regions sharing a calling code", () => {
  const cases: Array<[string, string]> = [
    ["+61 8 9164 1234", "CX"],
    ["+61 8 9162 1234", "CC"],
    ["+61 8 9264 1234", "AU"],
    ["+672 3 51234", "NF"],
    ["+672 10 6123", "AQ"],
    ["+1 212 555 0123", "US"],
    ["+1 416 555 0123", "CA"],
    ["+1 876 555 0123", "JM"],
    ["+1 809 555 0123", "DO"],
    ["+1 268 555 0123", "AG"],
    ["+1 671 555 0123", "GU"],
    ["+7 912 123 4567", "RU"],
    ["+7 701 123 4567", "KZ"],
    ["+44 20 7946 0123", "GB"],
    ["+44 1481 123456", "GG"],
    ["+44 1534 123456", "JE"],
    ["+44 1624 123456", "IM"],
    ["+44 7911 234567", "GB"],
    ["+44 7911 123456", "GG"],
    ["+47 79 12 34 56", "SJ"],
    ["+47 22 12 34 56", "NO"],
    ["+262 269 12 34 56", "YT"],
    ["+262 262 12 34 56", "RE"],
    ["+590 590 27 12 34", "GP"],
    ["+599 9 123 4567", "CW"],
    ["+599 7 123 456", "BQ"],
    ["+358 18 12345", "AX"],
    ["+212 5288 12345", "EH"],
    ["+39 06 698 12345", "VA"],
    ["+39 06 1234 5678", "IT"],
    ["+290 8123", "TA"],
  ];
  for (const [input, country] of cases) {
    test(`${input} is ${country}`, () => {
      const phone = parsePhone(input);
      expect(phone.valid).toBe(true);
      expect(phone.country).toBe(country);
    });
  }

  test("Italian numbers keep their leading 0", () => {
    expect(parsePhone("+39 06 1234 5678").e164).toBe("+390612345678");
  });

  test("non-geographic codes have no country", () => {
    for (const code of NON_GEOGRAPHIC_CODES) {
      const phone = parsePhone(`+${code} 1234 5678`);
      expect(phone.valid).toBe(true);
      expect(phone.type).toBe("non-geographic");
      expect(phone.country).toBeUndefined();
    }
    expect(parsePhone("+882 123").reason).toBe("too-short");
  });

  test("lookups", () => {
    expect(callingCodeFor("au")).toBe("61");
    expect(callingCodeFor("ZZ")).toBeUndefined();
    expect(regionsForCallingCode("61")).toEqual(["AU", "CC", "CX"]);
    expect(regionsForCallingCode("999")).toEqual([]);
    expect(regionFor("672", "312345")).toBe("NF");
    expect(regionFor("999", "1")).toBeUndefined();
  });
});

describe("parsePhone: other countries", () => {
  test("New Zealand", () => {
    const nz = { defaultCountry: "NZ" };
    expect(parsePhone("021 123 4567", nz).e164).toBe("+64211234567");
    expect(parsePhone("021 123 456", nz).type).toBe("mobile");
    expect(parsePhone("022 1234 5678", nz).type).toBe("mobile");
    expect(parsePhone("09 912 3456", nz).type).toBe("landline");
    expect(parsePhone("03 312 3456", nz).type).toBe("landline");
    expect(parsePhone("0800 123 456", nz).type).toBe("freephone");
    expect(parsePhone("0508 123 456", nz).type).toBe("freephone");
    expect(parsePhone("0900 123 456", nz).type).toBe("premium");
    expect(parsePhone("070 123 4567", nz).type).toBe("other");
    expect(parsePhone("+64 240 12345").type).toBe("landline");
    expect(parsePhone("+64 9 123 4567").valid).toBe(false);
    expect(parsePhone("+64 021 123 4567").e164).toBe("+64211234567");
  });

  test("North America", () => {
    const us = { defaultCountry: "US" };
    expect(parsePhone("(212) 555-0123", us).e164).toBe("+12125550123");
    expect(parsePhone("1 212 555 0123", us).e164).toBe("+12125550123");
    expect(parsePhone("011 61 412 345 678", us).e164).toBe("+61412345678");
    expect(parsePhone("+1 800 555 0123").type).toBe("freephone");
    expect(parsePhone("+1 900 555 0123").type).toBe("premium");
    expect(parsePhone("+1 212 055 0123").valid).toBe(false);
    expect(parsePhone("+1 212 555 0123").type).toBe("unknown");
  });

  test("Russia written with its trunk 8", () => {
    expect(parsePhone("8 912 123 4567", { defaultCountry: "RU" }).e164).toBe("+79121234567");
  });

  test("generic countries check only length", () => {
    expect(parsePhone("+49 30 1234567").valid).toBe(true);
    expect(parsePhone("030 1234567", { defaultCountry: "DE" }).e164).toBe("+49301234567");
    expect(parsePhone("+49 123").valid).toBe(false);
    expect(parsePhone("+49 1234 5678 9012 34").reason).toBe("too-long");
  });
});

describe("parsePhone: invalid input", () => {
  test("reasons", () => {
    expect(parsePhone("").reason).toBe("empty");
    expect(parsePhone("   ").reason).toBe("empty");
    expect(parsePhone(undefined as unknown as string).reason).toBe("empty");
    expect(parsePhone(42 as unknown as string).reason).toBe("empty");
    expect(parsePhone("0412 345 678 ext 9").reason).toBe("invalid-characters");
    expect(parsePhone("call me").reason).toBe("invalid-characters");
    expect(parsePhone("12").reason).toBe("too-short");
    expect(parsePhone("+61 12").reason).toBe("too-short");
    expect(parsePhone("123456789012345678").reason).toBe("too-long");
    expect(parsePhone("+61 4123 4567 8901 23").reason).toBe("too-long");
    expect(parsePhone("+999 1234 5678").reason).toBe("unknown-calling-code");
    expect(parsePhone("0412 345 678", { defaultCountry: "ZZ" }).reason).toBe(
      "unknown-default-country",
    );
  });

  test("toE164", () => {
    expect(toE164("0412 345 678")).toBe("+61412345678");
    expect(toE164("nope")).toBeUndefined();
  });
});

describe("formatPhone", () => {
  const cases: Array<[string, string, string]> = [
    ["0412345678", "0412 345 678", "+61 412 345 678"],
    ["0731234567", "07 3123 4567", "+61 7 3123 4567"],
    ["0298765432", "02 9876 5432", "+61 2 9876 5432"],
    ["1300123456", "1300 123 456", "+61 1300 123 456"],
    ["1800123456", "1800 123 456", "+61 1800 123 456"],
    ["131234", "13 12 34", "+61 13 12 34"],
    ["1802345", "180 2345", "+61 180 2345"],
    ["13451234", "1345 1234", "+61 1345 1234"],
    ["0145123456", "0145 123 456", "+61 145 123 456"],
    ["+64211234567", "021 123 4567", "+64 21 123 4567"],
    ["+6421123456", "021 123 456", "+64 21 123 456"],
    ["+642212345678", "022 1234 5678", "+64 22 1234 5678"],
    ["+6499123456", "09 912 3456", "+64 9 912 3456"],
    ["+6424012345", "0240 12345", "+64 240 12345"],
    ["+64800123456", "0800 123 456", "+64 800 123 456"],
    ["+648091234567", "0809 123 4567", "+64 809 123 4567"],
    ["+6490012345678", "0900 1234 5678", "+64 900 1234 5678"],
    ["+64701234567", "070 123 4567", "+64 70 123 4567"],
    ["+672351234", "3 51234", "+672 3 51234"],
    ["+672106123", "10 6123", "+672 10 6123"],
    ["+12125550123", "(212) 555-0123", "+1 212 555 0123"],
    ["+33612345678", "+33 612 345 678", "+33 612 345 678"],
    ["+4930123456", "+49 301 234 56", "+49 301 234 56"],
    ["+88212345678", "+882 123 456 78", "+882 123 456 78"],
  ];
  for (const [input, national, international] of cases) {
    test(input, () => {
      expect(formatPhone(input, "national")).toBe(national);
      expect(formatPhone(input, "international")).toBe(international);
      expect(formatPhone(input)).toBe(international);
    });
  }

  test("e164 and rfc3966", () => {
    expect(formatPhone("0412 345 678", "e164")).toBe("+61412345678");
    expect(formatPhone("0412 345 678", "rfc3966")).toBe("tel:+61-412-345-678");
    expect(formatPhone(parsePhone("021 123 4567", { defaultCountry: "NZ" }), "rfc3966")).toBe(
      "tel:+64-21-123-4567",
    );
  });

  test("a parsed number, or another default country", () => {
    expect(formatPhone(parsePhone("+61 7 3123 4567"), "national")).toBe("07 3123 4567");
    expect(formatPhone("09 912 3456", "international", { defaultCountry: "NZ" })).toBe(
      "+64 9 912 3456",
    );
  });

  test("invalid numbers come back unchanged", () => {
    expect(formatPhone("  02 1234 5678 ", "international")).toBe("02 1234 5678");
    expect(formatPhone("abc", "e164")).toBe("abc");
  });
});

describe("createPhonePolicy", () => {
  test("AU only (with CX, CC and NF)", () => {
    const policy = createPhonePolicy(AU_ONLY);
    expect(policy.check("0412 345 678").ok).toBe(true);
    expect(policy.check("+61 8 9164 1234").ok).toBe(true);
    expect(policy.check("+672 3 51234").ok).toBe(true);
    const nz = policy.check("+64 21 123 4567");
    expect(nz.ok).toBe(false);
    expect(nz.reason).toBe("country-not-allowed");
    expect(nz.message).toBe("Numbers from NZ are not accepted");
    expect(policy.check("+882 1234 5678").message).toBe("Numbers from +882 are not accepted");
  });

  test("AU and NZ", () => {
    const policy = createPhonePolicy(AU_NZ);
    expect(policy.check("+64 21 123 4567").ok).toBe(true);
    expect(policy.check("+679 912 3456").ok).toBe(false);
  });

  test("AU, NZ and the Pacific", () => {
    const policy = createPhonePolicy(AU_NZ_PACIFIC);
    expect(policy.check("+679 912 3456").ok).toBe(true);
    expect(policy.check("+675 7012 3456").ok).toBe(true);
    expect(policy.check("+1 671 555 0123").ok).toBe(true);
    expect(policy.check("+65 6123 4567").ok).toBe(false);
  });

  test("everything except KNOWN_ABUSE", () => {
    const policy = createPhonePolicy(KNOWN_ABUSE);
    expect(policy.check("+44 20 7946 0123").ok).toBe(true);
    expect(policy.check("+1 212 555 0123").ok).toBe(true);
    expect(policy.check("+234 803 123 4567").reason).toBe("denied-country");
    expect(policy.check("+1 876 555 0123").reason).toBe("denied-country");
    expect(policy.check("+7 912 123 4567").reason).toBe("denied-country");
    expect(policy.check("+7 701 123 4567").ok).toBe(true);
    expect(policy.check("+882 1234 5678").reason).toBe("denied-type");
    expect(policy.check("0145 123 456").reason).toBe("denied-type");
    expect(policy.check("+64 900 123 456").reason).toBe("denied-type");
  });

  test("combining presets: a deny beats an allow", () => {
    const policy = createPhonePolicy(AU_NZ_PACIFIC, KNOWN_ABUSE);
    expect(policy.check("+679 912 3456").ok).toBe(true);
    expect(policy.check("+686 7312 3456").reason).toBe("denied-country");
    expect(policy.options.allow).toContain("FJ");
    expect(policy.options.deny).toContain("KI");
  });

  test("custom lists and prefixes", () => {
    const policy = createPhonePolicy(AU_ONLY, { allow: ["SG", "+64 21"], deny: ["+6141234"] });
    expect(policy.check("+65 6123 4567").ok).toBe(true);
    expect(policy.check("+64 21 123 4567").ok).toBe(true);
    expect(policy.check("+64 22 123 4567").ok).toBe(false);
    expect(policy.check("0412 345 678").reason).toBe("denied-country");
    expect(policy.check("0413 345 678").ok).toBe(true);
  });

  test("number types", () => {
    const mobiles = createPhonePolicy({ allowTypes: ["mobile"] });
    expect(mobiles.check("0412 345 678").ok).toBe(true);
    expect(mobiles.check("07 3123 4567").reason).toBe("type-not-allowed");
    const noFree = createPhonePolicy({ denyTypes: ["freephone"] }, { denyTypes: ["local-rate"] });
    expect(noFree.check("1800 123 456").reason).toBe("denied-type");
    expect(noFree.check("13 12 34").message).toBe("local-rate numbers are not accepted");
  });

  test("invalid and fictitious numbers", () => {
    const policy = createPhonePolicy();
    expect(policy.check("nope").reason).toBe("invalid");
    expect(policy.check("0491 570 156").reason).toBe("fictitious");
    expect(createPhonePolicy({ allowFictitious: true }).check("0491 570 156").ok).toBe(true);
  });

  test("parse options and parsed numbers", () => {
    const policy = createPhonePolicy(AU_NZ);
    expect(policy.check("021 123 4567", { defaultCountry: "NZ" }).ok).toBe(true);
    const parsed = parsePhone("0412 345 678");
    expect(policy.check(parsed).phone).toBe(parsed);
  });
});
