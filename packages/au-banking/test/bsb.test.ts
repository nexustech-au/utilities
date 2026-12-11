import { describe, expect, test } from "bun:test";
import {
  bsbInfo,
  findInstitution,
  INSTITUTIONS_AS_OF,
  isValidAccountNumber,
  isValidBsb,
  listInstitutions,
  MAX_ACCOUNT_LENGTH,
  normaliseAccountNumber,
  normaliseBsb,
} from "../src/index";

describe("normaliseBsb", () => {
  test("accepts the usual ways of writing a BSB", () => {
    expect(normaliseBsb("062000")).toBe("062-000");
    expect(normaliseBsb("062-000")).toBe("062-000");
    expect(normaliseBsb("062 000")).toBe("062-000");
    expect(normaliseBsb(" 062-000 ")).toBe("062-000");
  });

  test("rejects anything else", () => {
    for (const bad of ["", "06200", "0620000", "062--000", "062-00a", "62-000", "062/000"]) {
      expect(normaliseBsb(bad)).toBeNull();
      expect(isValidBsb(bad)).toBe(false);
    }
    expect(isValidBsb("062-000")).toBe(true);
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
