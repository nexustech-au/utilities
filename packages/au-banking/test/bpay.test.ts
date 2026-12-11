import { describe, expect, test } from "bun:test";
import {
  CRN_ROUTINES,
  crnCheckDigit,
  generateCrn,
  isValidBillerCode,
  isValidCrn,
  MAX_CRN_LENGTH,
  MIN_CRN_LENGTH,
} from "../src/index";

describe("MOD10V01 (Luhn)", () => {
  test("matches published examples", () => {
    // fontis/bpay-ref-generator README: calcMod10V1("10000456") is "100004563".
    expect(generateCrn("10000456")).toBe("100004563");
    // Tcler's Wiki bpay page: get 2007050100001 is 1.
    expect(crnCheckDigit("2007050100001", "MOD10V01")).toBe("1");
    expect(isValidCrn("20070501000011")).toBe(true);
    expect(isValidCrn("20070501000012")).toBe(false);
    // Visa test card number, a well-known Luhn example.
    expect(isValidCrn("4111111111111111")).toBe(true);
  });

  test("keeps a zero check digit", () => {
    expect(generateCrn("0")).toBe("00");
    expect(generateCrn("1234 5")).toBe("123455");
  });
});

describe("MOD10V05", () => {
  test("matches published examples", () => {
    // fontis/bpay-ref-generator README: calcMod10V5("40007923") is "400079231".
    expect(generateCrn("40007923", "MOD10V05")).toBe("400079231");
    // Xero Community: the MOD10V05 check digit for 1666 is 5.
    expect(isValidCrn("16665", "MOD10V05")).toBe(true);
    expect(isValidCrn("16661", "MOD10V05")).toBe(false);
    expect(CRN_ROUTINES.MOD10V05).toBe("W04M100F7");
  });
});

describe("BPAY rule codes", () => {
  test("matches the Tcler's Wiki examples for W17M971F1", () => {
    expect(crnCheckDigit("2007050100001", "W17M971F1")).toBe("49");
    expect(isValidCrn("200705010000149", "W17M971F1")).toBe(true);
    expect(isValidCrn("200705010500149", "W17M971F1")).toBe(false);
  });

  test("pads 2-digit check digits", () => {
    expect(crnCheckDigit("1", "W17M970F1")).toBe("03");
  });

  test("keeps only the last digit of a product with flag T", () => {
    expect(crnCheckDigit("9", "W01M101F5")).toBe("2");
    expect(crnCheckDigit("9", "W01M101F3")).toBe("1");
  });

  test("uses modulus 11 translations", () => {
    expect(crnCheckDigit("6", "W09M111F1d")).toBe("0");
    expect(crnCheckDigit("0", "W09M111F0b")).toBe("0");
    expect(crnCheckDigit("0", "w09m111f0C")).toBe("1");
  });

  test("throws when the routine cannot make a check digit", () => {
    expect(() => crnCheckDigit("6", "W09M111F1")).toThrow("cannot make a check digit");
    expect(() => crnCheckDigit("0", "W01M101F2")).toThrow("cannot make a check digit");
    expect(() => crnCheckDigit("12345678", "W20M110F1")).toThrow("cannot make a check digit");
    expect(isValidCrn("60", "W09M111F1")).toBe(false);
  });

  test("rejects unknown routines", () => {
    expect(() => isValidCrn("123", "MOD11V99")).toThrow("Unknown BPAY check digit routine");
    expect(() => isValidCrn("123", "W99M101F3")).toThrow("Unknown");
    expect(() => isValidCrn("123", "W01M999F3")).toThrow("Unknown");
    expect(() => isValidCrn("123", "W01M101F3d")).toThrow("modulus 11 only");
  });
});

describe("CRN format", () => {
  test("is 2 to 20 digits", () => {
    expect(MIN_CRN_LENGTH).toBe(2);
    expect(MAX_CRN_LENGTH).toBe(20);
    expect(isValidCrn("0")).toBe(false);
    expect(isValidCrn("12a45")).toBe(false);
    expect(isValidCrn("4111 1111 1111 1111")).toBe(true);
    const nineteen = "1234567890123456789";
    expect(generateCrn(nineteen)).toHaveLength(20);
    expect(isValidCrn(`${generateCrn(nineteen)}0`)).toBe(false);
    expect(() => generateCrn(`${nineteen}0`)).toThrow("at most 20 digits");
  });

  test("generateCrn rejects a base that is not digits", () => {
    expect(() => generateCrn("12-34")).toThrow("must be digits");
  });

  test("checks for a 2-digit check digit too", () => {
    expect(isValidCrn("9", "W17M971F1")).toBe(false);
    expect(isValidCrn("10", "W17M971F1")).toBe(false);
  });
});

describe("isValidBillerCode", () => {
  test("accepts 3 to 10 digits", () => {
    expect(isValidBillerCode("75556")).toBe(true);
    expect(isValidBillerCode("123")).toBe(true);
    expect(isValidBillerCode("1234567890")).toBe(true);
    expect(isValidBillerCode("12")).toBe(false);
    expect(isValidBillerCode("12345678901")).toBe(false);
    expect(isValidBillerCode("12A45")).toBe(false);
  });
});
