import { describe, expect, test } from "bun:test";
import {
  completeGtin,
  identify,
  isValidAbn,
  isValidAcn,
  isValidGln,
  isValidNzbn,
  normaliseAbn,
  normaliseAcn,
  restoreAcn,
  restoreGln,
} from "../src/index";

describe("restoreAcn", () => {
  test("pads 7 and 8 digits to 9 when the check digit passes", () => {
    expect(restoreAcn("4085616")).toEqual({ value: "004085616", restored: true });
    expect(restoreAcn("2724334")).toEqual({ value: "002724334", restored: true });
    expect(restoreAcn("10499966")).toEqual({ value: "010499966", restored: true });
    expect(restoreAcn(" ACN 4085616 ")).toEqual({ value: "004085616", restored: true });
    expect(restoreAcn("acn: 10499966")).toEqual({ value: "010499966", restored: true });
  });

  test("returns a valid 9-digit ACN unchanged", () => {
    for (const input of ["004085616", "004 085 616", "ACN 004-085-616", "004.085.616"]) {
      expect(restoreAcn(input)).toEqual({ value: "004085616", restored: false });
    }
  });

  test("refuses a padded value that fails the check digit", () => {
    expect(restoreAcn("4085617")).toBeNull();
    expect(restoreAcn("10499967")).toBeNull();
    expect(restoreAcn("004085617")).toBeNull();
  });

  test("refuses other lengths, separators and leading zeros", () => {
    // 000 014 675 stored as a number is 14675: too short to restore.
    for (const input of ["", "14675", "408561", "0408561", "04085616", "4 085 616", "4085-616"]) {
      expect(restoreAcn(input)).toBeNull();
    }
    expect(restoreAcn("1234567890")).toBeNull();
  });

  test("leaves isValidAcn, normaliseAcn and identify alone", () => {
    expect(isValidAcn("4085616")).toBe(false);
    expect(normaliseAcn("4085616")).toBeNull();
    expect(identify("4085616")).toEqual([]);
  });
});

describe("restoreGln", () => {
  test("puts back the 0 of GS1's example GLN", () => {
    expect(restoreGln("614141000012")).toEqual({ value: "0614141000012", restored: true });
    expect(restoreGln(" GLN 614141000012 ")).toEqual({ value: "0614141000012", restored: true });
  });

  test("returns a valid 13-digit GLN unchanged", () => {
    expect(restoreGln("0614141000012")).toEqual({ value: "0614141000012", restored: false });
    expect(restoreGln("GLN 9429 0000 00017")).toEqual({
      value: "9429000000017",
      restored: false,
    });
  });

  test("refuses a padded value that fails the check digit", () => {
    expect(restoreGln("614141000013")).toBeNull();
    expect(restoreGln("0614141000013")).toBeNull();
  });

  test("refuses other lengths, separators and leading zeros", () => {
    // A GTIN-12 that starts with 0 was not stored as a number.
    for (const input of ["", "61414100001", "036000291452", "614 141 000 012"]) {
      expect(restoreGln(input)).toBeNull();
    }
  });

  test("never makes an NZBN", () => {
    // NZBNs start with 9429; a restored GLN always starts with 0.
    const restored = restoreGln("614141000012");
    expect(restored?.value.startsWith("0")).toBe(true);
    expect(isValidNzbn(restored?.value as string)).toBe(false);
  });

  test("reads 12 digits differently from completeGtin", () => {
    // restoreGln: a whole GLN that lost its leading 0. completeGtin: a body without its check digit.
    expect(restoreGln("614141000012")?.value).toBe("0614141000012");
    expect(completeGtin("614141000012")).toBe("6141410000120");
  });

  test("leaves isValidGln alone", () => {
    expect(isValidGln("614141000012")).toBe(false);
  });
});

describe("inputs from old systems", () => {
  test("ABN cases from an old system are still rejected", () => {
    for (const input of ["", "123", "1616997152", "16169$71528"]) {
      expect(normaliseAbn(input)).toBeNull();
      expect(isValidAbn(input)).toBe(false);
    }
  });

  test("spreadsheet number forms are refused everywhere", () => {
    for (const input of ["5.18248E+10", "51824753556.0"]) {
      expect(normaliseAbn(input)).toBeNull();
      expect(isValidAbn(input)).toBe(false);
      expect(isValidAcn(input)).toBe(false);
      expect(isValidGln(input)).toBe(false);
      expect(restoreAcn(input)).toBeNull();
      expect(restoreGln(input)).toBeNull();
      expect(identify(input)).toEqual([]);
    }
    // Without the decimal check, stripping the dot would add a digit and pass by chance.
    expect(isValidGln("614141000012.0")).toBe(true);
    expect(restoreGln("614141000012.0")).toBeNull();
    expect(restoreGln("614141000012.00")).toBeNull();
    expect(restoreAcn("4085616.0")).toBeNull();
    expect(restoreAcn("4.085616E+6")).toBeNull();
  });

  test("a number instead of a string is a TypeError", () => {
    const number = 51824753556 as unknown as string;
    expect(() => isValidAbn(number)).toThrow(TypeError);
    expect(() => normaliseAbn(number)).toThrow(TypeError);
    expect(() => restoreAcn(4085616 as unknown as string)).toThrow(TypeError);
    expect(() => restoreGln(614141000012 as unknown as string)).toThrow(TypeError);
  });
});
