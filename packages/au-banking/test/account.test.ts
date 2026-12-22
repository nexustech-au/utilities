import { describe, expect, test } from "bun:test";
import { MAX_ACCOUNT_LENGTH, MIN_SPLIT_ACCOUNT_LENGTH, splitBsbAndAccount } from "../src/index";

describe("splitBsbAndAccount", () => {
  test("splits the usual printed forms", () => {
    const want = { bsb: "062-000", account: "12345678" };
    expect(splitBsbAndAccount("062-000 12345678")).toEqual(want);
    expect(splitBsbAndAccount("062-000-12345678")).toEqual(want);
    expect(splitBsbAndAccount("06200012345678")).toEqual(want);
    expect(splitBsbAndAccount("062 000 12345678")).toEqual(want);
    expect(splitBsbAndAccount("062000 12345678")).toEqual(want);
    expect(splitBsbAndAccount("062 00012345678")).toEqual(want);
  });

  test("ignores whitespace around the value", () => {
    expect(splitBsbAndAccount(" \t062-000 12345678\n ")).toEqual({
      bsb: "062-000",
      account: "12345678",
    });
  });

  test("allows single spaces or hyphens inside the account and keeps leading zeros", () => {
    expect(splitBsbAndAccount("062-000 1234-5678")).toEqual({
      bsb: "062-000",
      account: "12345678",
    });
    expect(splitBsbAndAccount("062-000 00 12 34 5")).toEqual({
      bsb: "062-000",
      account: "0012345",
    });
  });

  test("enforces the account length limits", () => {
    expect(MIN_SPLIT_ACCOUNT_LENGTH).toBe(6);
    expect(MAX_ACCOUNT_LENGTH).toBe(9);
    expect(splitBsbAndAccount("0620001")).toBeNull();
    expect(splitBsbAndAccount("06200012345")).toBeNull();
    expect(splitBsbAndAccount("062000123456")).toEqual({ bsb: "062-000", account: "123456" });
    expect(splitBsbAndAccount("062000123456789")).toEqual({ bsb: "062-000", account: "123456789" });
    expect(splitBsbAndAccount("0620001234567890")).toBeNull();
  });

  test("rejects an all-zero account", () => {
    expect(splitBsbAndAccount("062-000 000000")).toBeNull();
  });

  test("rejects anything else", () => {
    expect(splitBsbAndAccount("")).toBeNull();
    expect(splitBsbAndAccount("062-000")).toBeNull();
    expect(splitBsbAndAccount("062--000 12345678")).toBeNull();
    expect(splitBsbAndAccount("062-000  12345678")).toBeNull();
    expect(splitBsbAndAccount("062-000 - 12345678")).toBeNull();
    expect(splitBsbAndAccount("062-000 1234--5678")).toBeNull();
    expect(splitBsbAndAccount("062-000 12345678-")).toBeNull();
    expect(splitBsbAndAccount("062\t000 12345678")).toBeNull();
    expect(splitBsbAndAccount("062-000 1234a678")).toBeNull();
    expect(splitBsbAndAccount("062_000_12345678")).toBeNull();
    expect(splitBsbAndAccount("62-000 12345678")).toBeNull();
  });

  test("fails fast on long non-matching input", () => {
    const start = performance.now();
    expect(splitBsbAndAccount(`062-000 ${"1 ".repeat(50_000)}x`)).toBeNull();
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
