import { describe, expect, test } from "bun:test";
import {
  bsbInfo,
  createBsbDirectory,
  findInstitution,
  INSTITUTIONS_AS_OF,
  isValidAccountNumber,
  isValidBsb,
  listInstitutions,
  MAX_ACCOUNT_LENGTH,
  normaliseAccountNumber,
  normaliseBsb,
  parseBsbDirectory,
  restoreBsb,
} from "../src/index";

describe("normaliseBsb", () => {
  test("accepts the usual ways of writing a BSB", () => {
    expect(normaliseBsb("062000")).toBe("062-000");
    expect(normaliseBsb("062-000")).toBe("062-000");
    expect(normaliseBsb("062 000")).toBe("062-000");
    expect(normaliseBsb(" 062-000 ")).toBe("062-000");
  });

  test("accepts a hyphen with whitespace on either side or both", () => {
    expect(normaliseBsb("000 - 000")).toBe("000-000");
    expect(normaliseBsb("000 -000")).toBe("000-000");
    expect(normaliseBsb("000- 000")).toBe("000-000");
    expect(normaliseBsb("062  -  000")).toBe("062-000");
    expect(normaliseBsb("062\t-\t000")).toBe("062-000");
    expect(isValidBsb("062 - 000")).toBe(true);
  });

  test("accepts a run of whitespace between the groups", () => {
    expect(normaliseBsb("062  000")).toBe("062-000");
    expect(normaliseBsb("062\t000")).toBe("062-000");
  });

  test("rejects anything else", () => {
    const badForms = ["", "06200", "0620000", "062--000", "062 -- 000", "062 - - 000"];
    for (const bad of [...badForms, "062-00a", "62-000", "062/000", "062 / 000"]) {
      expect(normaliseBsb(bad)).toBeNull();
      expect(isValidBsb(bad)).toBe(false);
    }
    expect(isValidBsb("062-000")).toBe(true);
  });

  test("handles long runs of whitespace in linear time", () => {
    const run = " ".repeat(100_000);
    const bad = [`062${run}x`, `062${run}-${run}x`, `${run}x`, `062-000${run}x`, `062${run}0x`];
    const start = performance.now();
    for (const input of bad) expect(normaliseBsb(input)).toBeNull();
    expect(normaliseBsb(`${run}062${run}-${run}000${run}`)).toBe("062-000");
    expect(normaliseBsb(`062${run}000`)).toBe("062-000");
    // The old pattern took seconds on the first input; this one takes milliseconds.
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("restoreBsb", () => {
  // A small directory: 012-003 is listed (as merged), 062-000 is open, 083-004 is not listed.
  const directory = createBsbDirectory(
    parseBsbDirectory(
      [
        '"012-003","ANZ","Merged","Refer to BSB 012-019","Sydney","NSW","2000","PEH"',
        '"062-000","CBA","48 Martin Place Sydney","48 Martin Place","Sydney","NSW","2000","PENH"',
      ].join("\n"),
    ),
  );

  test("puts back the leading 0 when the prefix belongs to an institution", () => {
    expect(restoreBsb("12003")).toEqual({
      bsb: "012-003",
      restored: true,
      confirmedBy: "institution",
    });
    expect(restoreBsb(" 12003 ")?.bsb).toBe("012-003");
    expect(restoreBsb("62000")?.bsb).toBe("062-000");
    expect(restoreBsb("33000")?.bsb).toBe("033-000");
    expect(restoreBsb("83004")?.bsb).toBe("083-004");
  });

  test("returns a six-digit BSB unchanged, without checking it", () => {
    for (const input of ["012003", "012-003", "012 003", " 012-003 "]) {
      expect(restoreBsb(input)).toEqual({ bsb: "012-003", restored: false, confirmedBy: null });
    }
    // Not looked up, even with a directory, and even when no institution owns the prefix.
    expect(restoreBsb("083-004", directory)).toEqual({
      bsb: "083-004",
      restored: false,
      confirmedBy: null,
    });
    expect(restoreBsb("992-000")?.restored).toBe(false);
  });

  test("refuses a padded BSB that no institution owns", () => {
    // 071-234: no institution has 07. 021-000: 02 is only Northern Trust's 020.
    expect(restoreBsb("71234")).toBeNull();
    expect(restoreBsb("21000")).toBeNull();
  });

  test("with a directory, the padded BSB must be listed", () => {
    expect(restoreBsb("12003", directory)).toEqual({
      bsb: "012-003",
      restored: true,
      confirmedBy: "directory",
    });
    expect(restoreBsb("62000", directory)?.confirmedBy).toBe("directory");
    // 083-004 is in NAB's range, but the directory doesn't list it.
    expect(restoreBsb("83004", directory)).toBeNull();
  });

  test("refuses other lengths, separators, leading zeros and spreadsheet forms", () => {
    for (const input of ["", "1200", "120", "01200", "12-003", "12 003", "12003.0", "1.2003E+4"]) {
      expect(restoreBsb(input)).toBeNull();
    }
  });

  test("leaves normaliseBsb and isValidBsb alone", () => {
    expect(normaliseBsb("12003")).toBeNull();
    expect(isValidBsb("12003")).toBe(false);
  });

  test("a number instead of a string is a TypeError", () => {
    expect(() => restoreBsb(12003 as unknown as string)).toThrow(TypeError);
    expect(restoreBsb(String(12003))?.bsb).toBe("012-003");
    // normaliseBsb keeps its old behaviour: no error, and no restore.
    expect(normaliseBsb(12003 as unknown as string)).toBeNull();
  });
});

describe("bsbInfo", () => {
  test("reads a 2-digit institution code and the state digit", () => {
    expect(bsbInfo("062000")).toEqual({
      bsb: "062-000",
      institution: { prefix: "06", mnemonic: "CBA", name: "Commonwealth Bank of Australia" },
      stateDigit: "2",
      states: ["NSW", "ACT"],
    });
    expect(bsbInfo("033-000")?.states).toEqual(["VIC"]);
    expect(bsbInfo("084-000")?.states).toEqual(["QLD"]);
    expect(bsbInfo("035-000")?.states).toEqual(["SA", "NT"]);
    expect(bsbInfo("036-000")?.states).toEqual(["WA"]);
    expect(bsbInfo("037-000")?.states).toEqual(["TAS"]);
  });

  test("gives no state for digits 0, 1, 8 and 9", () => {
    expect(bsbInfo("030-000")).toMatchObject({ stateDigit: "0", states: [] });
    expect(bsbInfo("088-000")).toMatchObject({ stateDigit: "8", states: [] });
  });

  test("has no state digit when the institution code is 3 digits", () => {
    expect(bsbInfo("633-000")).toMatchObject({
      institution: { prefix: "633", mnemonic: "BBL" },
      stateDigit: null,
      states: [],
    });
    expect(bsbInfo("020-000")?.institution?.mnemonic).toBe("NTA");
  });

  test("still reads the state when the institution is not in the table", () => {
    expect(bsbInfo("992-000")).toEqual({
      bsb: "992-000",
      institution: null,
      stateDigit: "2",
      states: ["NSW", "ACT"],
    });
  });

  test("returns null for an invalid BSB", () => {
    expect(bsbInfo("12345")).toBeNull();
    expect(findInstitution("nope")).toBeNull();
  });

  test("lists the bundled institutions", () => {
    const all = listInstitutions();
    expect(all.length).toBeGreaterThan(100);
    expect(all.find((i) => i.mnemonic === "WBC")?.prefix).toBe("03");
    expect(INSTITUTIONS_AS_OF).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("account numbers", () => {
  test("normalise strips spaces and hyphens and keeps leading zeros", () => {
    expect(normaliseAccountNumber("00-1234")).toBe("001234");
    expect(normaliseAccountNumber("1234 5678")).toBe("12345678");
    expect(normaliseAccountNumber("12a4")).toBeNull();
    expect(normaliseAccountNumber(" - ")).toBeNull();
  });

  test("valid means 1 to 9 digits and not all zeros", () => {
    expect(MAX_ACCOUNT_LENGTH).toBe(9);
    expect(isValidAccountNumber("1")).toBe(true);
    expect(isValidAccountNumber("123-456-789")).toBe(true);
    expect(isValidAccountNumber("1234567890")).toBe(false);
    expect(isValidAccountNumber("000000")).toBe(false);
    expect(isValidAccountNumber("ABC")).toBe(false);
  });
});
