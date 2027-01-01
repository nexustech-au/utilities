import { describe, expect, test } from "bun:test";
import { businessNameSimilarity, normaliseBusinessName } from "../src/index";

describe("normaliseBusinessName", () => {
  test.each([
    ["The Smith Family Trust", ["smith family trust"]],
    ["ACME PTY LTD", ["acme"]],
    ["Acme Pty. Ltd.", ["acme"]],
    ["ACME P/L", ["acme"]],
    ["Acme P / L", ["acme"]],
    ["Acme Proprietary Limited", ["acme"]],
    ["Widgets Inc", ["widgets"]],
    ["Smith & Co", ["smith"]],
    ["Smith & Sons", ["smith and sons"]],
    ["Coca-Cola Amatil Ltd", ["coca cola amatil"]],
    ["Joe's  Café", ["joes café"]],
    ["Joe’s Cafe", ["joes cafe"]],
    ["ＡＣＭＥ", ["acme"]],
    ["  Theatre   Royal  ", ["theatre royal"]],
    ["Bob T/A Bob's Bikes", ["bob", "bobs bikes"]],
    ["Bob t / a Bob's Bikes", ["bob", "bobs bikes"]],
    ["Bob trading as Bob's Bikes", ["bob", "bobs bikes"]],
    ["Smith Pty Ltd ATF Smith Family Trust", ["smith", "smith family trust"]],
    ["Smith Pty Ltd as trustee for The Smith Trust", ["smith", "smith trust"]],
    [
      "J. Smith & Co Pty Ltd ATF The Smith Trust T/A Smith's Plumbing",
      ["j smith", "smith trust", "smiths plumbing"],
    ],
    ["Acme T/A Acme", ["acme"]],
    ["Pty Ltd", []],
    ["The", []],
    ["", []],
  ])("%p", (input, expected) => {
    expect(normaliseBusinessName(input)).toEqual(expected);
  });

  test("leaves words that only contain the legal-form words alone", () => {
    expect(normaliseBusinessName("Copco Limitedness Party")).toEqual(["copco limitedness party"]);
    expect(normaliseBusinessName("Matfield Data")).toEqual(["matfield data"]);
  });

  test("a printed name and the ABR name meet", () => {
    const printed = normaliseBusinessName("Smith's Plumbing");
    const abr = normaliseBusinessName("J SMITH PTY LTD ATF SMITH TRUST T/A SMITHS PLUMBING");
    expect(printed).toEqual(["smiths plumbing"]);
    expect(abr).toContain("smiths plumbing");
  });
});

describe("businessNameSimilarity", () => {
  test.each([
    ["Acme Pty Ltd", "ACME"],
    ["The Acme Company Pty. Limited", "acme company p/l"],
    ["Smith & Sons Limited", "Smith and Sons"],
    ["Joe’s Café", "JOES CAFE\u0301"],
  ])("%p and %p are the same once normalised", (a, b) => {
    expect(businessNameSimilarity(a, b)).toBe(1);
  });

  test("a small typing difference scores high", () => {
    const score = businessNameSimilarity("Acme Building Supplies Pty Ltd", "Acme Bulding Supplies");
    expect(score).toBeGreaterThanOrEqual(0.9);
    expect(score).toBeLessThan(1);
    expect(score).toBeCloseTo(1 - 1 / 22);
  });

  test("a person's name against a business name scores low", () => {
    expect(businessNameSimilarity("J. Smith", "Acme Building Supplies Pty Ltd")).toBeLessThan(0.5);
  });

  test("names with nothing in common score 0", () => {
    expect(businessNameSimilarity("Acme", "Bob's Toyshop")).toBe(0);
    expect(businessNameSimilarity("abc", "xyz pty ltd")).toBe(0);
  });

  test("the score is the same in either order", () => {
    const pairs: [string, string][] = [
      ["Acme Building Supplies Pty Ltd", "Acme Bulding Supplies"],
      ["J. Smith", "Acme Building Supplies Pty Ltd"],
      ["Bob T/A Bob's Bikes", "Bobs Bicycles"],
      ["kitten", "sitting"],
    ];
    for (const [a, b] of pairs) {
      expect(businessNameSimilarity(a, b)).toBe(businessNameSimilarity(b, a));
    }
  });

  test("the best pair of forms wins", () => {
    expect(
      businessNameSimilarity(
        "J. Smith ATF The Smith Trust T/A Smith's Plumbing",
        "Smiths Plumbing",
      ),
    ).toBe(1);
    expect(businessNameSimilarity("Bob T/A Bob's Bikes", "Bobs Bike")).toBeCloseTo(1 - 1 / 10);
    expect(businessNameSimilarity("Bob T/A Bob's Bikes", "Bobs Bike")).toBeGreaterThan(
      businessNameSimilarity("Bob", "Bobs Bike"),
    );
  });

  test("counts code points, not UTF-16 units", () => {
    // "𠮷" (U+20BB7) is a letter outside the BMP that NFKC leaves alone, so it
    // survives normalising as one code point but two UTF-16 units.
    expect(normaliseBusinessName("𠮷a")).toEqual(["𠮷a"]);
    // One substitution in 2 code points gives 0.5; by UTF-16 units it would be 1 - 1/3.
    expect(businessNameSimilarity("𠮷a", "𠮷b")).toBeCloseTo(0.5);
  });

  test.each([
    ["", "Acme"],
    ["Acme", ""],
    ["", ""],
    ["Pty Ltd", "Pty Ltd"],
    ["The", "Acme"],
  ])("%p against %p scores 0", (a, b) => {
    expect(businessNameSimilarity(a, b)).toBe(0);
  });
});
