import { describe, expect, test } from "bun:test";
import { formatTfn, isValidTfn, maskTfn, normaliseTfn } from "../src";

describe("normaliseTfn", () => {
  test("strips spaces, hyphens and dots", () => {
    expect(normaliseTfn(" 123 456 782 ")).toBe("123456782");
    expect(normaliseTfn("123-456-782")).toBe("123456782");
    expect(normaliseTfn("123.456.782")).toBe("123456782");
    expect(normaliseTfn("12345678")).toBe("12345678");
  });

  test("returns null for anything that is not 8 or 9 digits", () => {
    expect(normaliseTfn("1234567")).toBeNull();
    expect(normaliseTfn("1234567890")).toBeNull();
    expect(normaliseTfn("12345678a")).toBeNull();
    expect(normaliseTfn("")).toBeNull();
    expect(normaliseTfn(123456782 as unknown as string)).toBeNull();
  });
});

describe("isValidTfn", () => {
  test("accepts TFNs whose weighted sum divides by 11", () => {
    // 1*1 + 2*4 + 3*3 + 4*7 + 5*5 + 6*8 + 7*6 + 8*9 + 2*10 = 253 = 11 * 23
    expect(isValidTfn("123 456 782")).toBe(true);
    expect(isValidTfn("876 543 210")).toBe(true);
  });

  test("rejects a wrong check digit", () => {
    expect(isValidTfn("123 456 789")).toBe(false);
    expect(isValidTfn("999 999 999")).toBe(false);
  });

  test("rejects all zeros and wrong lengths", () => {
    expect(isValidTfn("000 000 000")).toBe(false);
    expect(isValidTfn("1234")).toBe(false);
  });

  test("accepts 8-digit TFNs only when asked", () => {
    // 3*1 + 7*4 + 1*3 + 1*7 + 8*5 + 6*8 + 0*6 + 4*9 = 165 = 11 * 15
    expect(isValidTfn("37118604", { allowEightDigit: true })).toBe(true);
    expect(isValidTfn("37118605", { allowEightDigit: true })).toBe(false);
    expect(isValidTfn("37118604")).toBe(false);
    expect(isValidTfn("00000000", { allowEightDigit: true })).toBe(false);
  });
});

describe("formatTfn", () => {
  test("groups the digits", () => {
    expect(formatTfn("123456782")).toBe("123 456 782");
    expect(formatTfn("37118604", { allowEightDigit: true })).toBe("37 118 604");
  });

  test("throws for an invalid TFN", () => {
    expect(() => formatTfn("123456789")).toThrow("Not a valid TFN");
  });
});

describe("maskTfn", () => {
  test("shows only the last three digits", () => {
    expect(maskTfn("123456782")).toBe("*** *** 782");
    expect(maskTfn("37118604")).toBe("** *** 604");
  });

  test("masks anything else completely", () => {
    expect(maskTfn("12345")).toBe("*** *** ***");
    expect(maskTfn("not a tfn")).toBe("*** *** ***");
  });
});
