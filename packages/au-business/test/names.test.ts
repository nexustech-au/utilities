import { describe, expect, test } from "bun:test";
import { normaliseBusinessName } from "../src/index";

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
