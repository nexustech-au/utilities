import { describe, expect, test } from "bun:test";
import {
  abnFromAcn,
  acnCheckDigit,
  acnFromAbn,
  completeGtin,
  formatAbn,
  formatAcn,
  formatArbn,
  formatArsn,
  formatGstBranchNumber,
  formatIrdNumber,
  formatNzbn,
  gs1CheckDigit,
  IRD_NUMBER_RANGE,
  identify,
  irdCheckDigit,
  isValidAbn,
  isValidAcn,
  isValidArbn,
  isValidArsn,
  isValidGln,
  isValidGstBranchNumber,
  isValidGtin,
  isValidIrdNumber,
  isValidNzbn,
  isValidNzGstNumber,
  normaliseAbn,
  normaliseAcn,
  normaliseArbn,
  normaliseArsn,
  normaliseGstBranchNumber,
  normaliseGtin,
  normaliseIrdNumber,
  normaliseNzbn,
  parseGstBranchNumber,
  possibleAcnFromAbn,
} from "../src/index";

describe("ABN", () => {
  test("validates the ABR's worked example and real ABNs", () => {
    expect(isValidAbn("51 824 753 556")).toBe(true); // ABR's own example (the ATO)
    expect(isValidAbn("33 051 775 556")).toBe(true); // Telstra
    expect(isValidAbn("88 000 014 675")).toBe(true); // Woolworths
  });

  test("rejects bad check digits, lengths, characters and a leading 0", () => {
    expect(isValidAbn("51 824 753 557")).toBe(false);
    expect(isValidAbn("5182475355")).toBe(false);
    expect(isValidAbn("51824753556a")).toBe(false);
    expect(isValidAbn("01824753556")).toBe(false);
    expect(isValidAbn("")).toBe(false);
  });

  test("normalises spaces, hyphens and the ABN label", () => {
    expect(normaliseAbn("ABN 51 824 753 556")).toBe("51824753556");
    expect(normaliseAbn("abn: 51-824-753-556")).toBe("51824753556");
    expect(normaliseAbn("ABN51824753556")).toBe("51824753556");
    expect(normaliseAbn("51 824 753 556")).toBe("51824753556");
    expect(normaliseAbn("51 824 753")).toBeNull();
  });

  test("formats", () => {
    expect(formatAbn("51824753556")).toBe("51 824 753 556");
    expect(formatAbn("51824753557")).toBeNull();
  });
});

describe("GST branch numbers", () => {
  test("are a valid ABN and a branch from 001 to 999", () => {
    expect(isValidGstBranchNumber("51 824 753 556 004")).toBe(true);
    expect(isValidGstBranchNumber("GST 51824753556001")).toBe(true);
    expect(isValidGstBranchNumber("51 824 753 556 999")).toBe(true);
    expect(isValidGstBranchNumber("51 824 753 556 000")).toBe(false);
    expect(isValidGstBranchNumber("51 824 753 557 004")).toBe(false);
    expect(isValidGstBranchNumber("51 824 753 556")).toBe(false);
    expect(isValidGstBranchNumber("51 824 753 556 04")).toBe(false);
  });

  test("normalise, parse and format", () => {
    expect(normaliseGstBranchNumber("ABN 51-824-753-556-004")).toBe("51824753556004");
    expect(normaliseGstBranchNumber("51 824 753 557 004")).toBe("51824753557004");
    expect(normaliseGstBranchNumber("51824753556")).toBeNull();
    expect(parseGstBranchNumber("51824753556004")).toEqual({ abn: "51824753556", branch: "004" });
    expect(parseGstBranchNumber("51824753556000")).toBeNull();
    expect(parseGstBranchNumber("x")).toBeNull();
    expect(formatGstBranchNumber("51824753556004")).toBe("51 824 753 556 004");
    expect(formatGstBranchNumber("51824753557004")).toBeNull();
  });

  test("identify finds them", () => {
    expect(identify("51 824 753 556 004")).toContainEqual({
      type: "gst-branch",
      value: "51824753556004",
      formatted: "51 824 753 556 004",
    });
    expect(identify("51 824 753 556 000").map((match) => match.type)).not.toContain("gst-branch");
  });
});

describe("ACN, ARBN and ARSN", () => {
  test("validates ASIC's worked example", () => {
    expect(isValidAcn("004 085 616")).toBe(true);
    expect(acnCheckDigit("00408561")).toBe(6);
    expect(isValidAcn("000 014 675")).toBe(true);
    expect(isValidAcn("010 499 966")).toBe(true);
  });

  test("handles a complement of 10 becoming 0", () => {
    // Find a body whose remainder is 0, so the check digit is 0.
    expect(acnCheckDigit("00000000")).toBe(0);
    expect(isValidAcn("000000000")).toBe(true);
    expect(acnCheckDigit("1234567")).toBeNull();
  });

  test("rejects bad input", () => {
    expect(isValidAcn("004 085 617")).toBe(false);
    expect(isValidAcn("00408561")).toBe(false);
    expect(normaliseAcn("ACN 004-085-616")).toBe("004085616");
    expect(normaliseAcn("ACN 004 085")).toBeNull();
  });

  test("formats", () => {
    expect(formatAcn("000014675")).toBe("000 014 675");
    expect(formatAcn("000014676")).toBeNull();
  });

  test("ARBN and ARSN use the same formula", () => {
    expect(isValidArbn("ARBN 004 085 616")).toBe(true);
    expect(isValidArsn("ARSN 004 085 616")).toBe(true);
    expect(isValidArbn("004 085 617")).toBe(false);
    expect(isValidArsn("004 085 617")).toBe(false);
    expect(normaliseArbn("ARBN: 004085616")).toBe("004085616");
    expect(normaliseArsn("12345")).toBeNull();
    expect(formatArbn("004085616")).toBe("004 085 616");
    expect(formatArsn("004085616")).toBe("004 085 616");
    expect(formatArbn("004085617")).toBeNull();
    expect(formatArsn("004085617")).toBeNull();
  });
});

describe("ABN from ACN", () => {
  test("matches real company ABNs", () => {
    expect(abnFromAcn("000 014 675")).toBe("88000014675"); // Woolworths
    expect(abnFromAcn("051 775 556")).toBe("33051775556"); // Telstra
    expect(abnFromAcn("002 724 334")).toBe("43002724334");
  });

  test("always gives a valid ABN with a prefix of 11 to 99", () => {
    for (let n = 1; n < 3000; n += 7) {
      const body = String(n * 9973)
        .padStart(8, "0")
        .slice(-8);
      const acn = `${body}${acnCheckDigit(body)}`;
      const abn = abnFromAcn(acn) as string;
      expect(isValidAbn(abn)).toBe(true);
      expect(Number(abn.slice(0, 2))).toBeGreaterThanOrEqual(11);
    }
  });

  test("picks 99 rather than 10 when both would pass", () => {
    expect(abnFromAcn("000000000")).toBe("99000000000");
    expect(isValidAbn("10000000000")).toBe(true);
  });

  test("returns null for an invalid ACN", () => {
    expect(abnFromAcn("000 014 676")).toBeNull();
    expect(abnFromAcn("nope")).toBeNull();
  });

  test("gives a possible ACN from an ABN", () => {
    expect(possibleAcnFromAbn("88 000 014 675")).toBe("000014675");
    expect(acnFromAbn("33051775556")).toBe("051775556");
    // The ATO's ABN is valid, but its last 9 digits are not a valid ACN.
    expect(possibleAcnFromAbn("51 824 753 556")).toBeNull();
    expect(possibleAcnFromAbn("88 000 014 676")).toBeNull();
  });
});

describe("GTIN and GLN", () => {
  test("validates GTIN-8, 12, 13 and 14", () => {
    expect(isValidGtin("96385074")).toBe(true);
    expect(isValidGtin("036000291452")).toBe(true);
    expect(isValidGtin("4006381333931")).toBe(true);
    expect(isValidGtin("10012345678902")).toBe(true);
    expect(isValidGtin("4006381333932")).toBe(false);
    expect(isValidGtin("4006381333931", 13)).toBe(true);
    expect(isValidGtin("4006381333931", 14)).toBe(false);
    expect(isValidGtin("123")).toBe(false);
  });

  test("computes check digits", () => {
    expect(gs1CheckDigit("400638133393")).toBe(1);
    expect(gs1CheckDigit("abc")).toBeNull();
    expect(completeGtin("400638133393")).toBe("4006381333931");
    expect(completeGtin("1001234567890")).toBe("10012345678902");
    expect(completeGtin("12345")).toBeNull();
    expect(completeGtin("12a")).toBeNull();
  });

  test("normalises", () => {
    expect(normaliseGtin("EAN 4006381 333931")).toBe("4006381333931");
    expect(normaliseGtin("12345")).toBeNull();
  });

  test("GLNs are 13-digit GS1 keys", () => {
    expect(isValidGln("GLN 9429000000017")).toBe(true);
    expect(isValidGln("96385074")).toBe(false);
  });
});

describe("NZBN", () => {
  test("validates GS1 NZ GLNs starting with 94", () => {
    expect(isValidNzbn("9429046393920")).toBe(true);
    expect(isValidNzbn("NZBN 9429 000 000 017")).toBe(true);
    expect(isValidNzbn("9429046393921")).toBe(false);
    // A valid GTIN-13 outside GS1 NZ's prefix.
    expect(isValidNzbn("4006381333931")).toBe(false);
    expect(normaliseNzbn("942900000001")).toBeNull();
  });

  test("formats", () => {
    expect(formatNzbn("9429 0000 00017")).toBe("9429000000017");
    expect(formatNzbn("9429000000017", { grouped: true })).toBe("9429 000 000 017");
    expect(formatNzbn("9429000000018")).toBeNull();
  });
});

describe("IRD number", () => {
  // The examples from Inland Revenue's Payroll Calculations and Business Rules
  // Specification 2026, section 6.1.
  test.each([
    ["49091850", true],
    ["35901981", true],
    ["49098576", true],
    ["136410132", true],
    ["136410133", false],
    ["9125568", false],
  ])("Inland Revenue example %s is %p", (ird, valid) => {
    expect(isValidIrdNumber(ird)).toBe(valid);
  });

  test("uses the 200,000,000 upper limit", () => {
    expect(IRD_NUMBER_RANGE.max).toBe(200_000_000);
    const base = "15000001";
    const check = irdCheckDigit(base);
    expect(check).not.toBeNull();
    expect(isValidIrdNumber(`${base}${check}`)).toBe(true);
    // 200,000,001 and up are out of range, whatever the check digit.
    for (const base9 of ["20000001", "99999999"]) {
      const digit = irdCheckDigit(base9);
      if (digit !== null) expect(isValidIrdNumber(`${base9}${digit}`)).toBe(false);
    }
  });

  test("rejects numbers whose secondary check digit is also 10", () => {
    let found = false;
    for (let n = 1_000_000; n < 1_200_000 && !found; n++) {
      if (irdCheckDigit(String(n)) === null) found = true;
    }
    expect(found).toBe(true);
  });

  test("normalises and formats", () => {
    expect(normaliseIrdNumber("IRD no. 049-091-850")).toBe("49091850");
    expect(normaliseIrdNumber("GST number 49 091 850")).toBe("49091850");
    expect(normaliseIrdNumber("1234")).toBeNull();
    expect(irdCheckDigit("12")).toBeNull();
    expect(formatIrdNumber("49091850")).toBe("049-091-850");
    expect(formatIrdNumber("136410132")).toBe("136-410-132");
    expect(formatIrdNumber("136410133")).toBeNull();
    expect(isValidNzGstNumber("49-091-850")).toBe(true);
    expect(isValidIrdNumber("abc")).toBe(false);
  });
});

describe("identify", () => {
  test("recognises an ABN", () => {
    expect(identify("ABN 51 824 753 556")).toEqual([
      { type: "abn", value: "51824753556", formatted: "51 824 753 556" },
    ]);
  });

  test("an ACN could also be an ARBN or ARSN", () => {
    expect(identify("004 085 616").map((match) => match.type)).toEqual(["acn", "arbn", "arsn"]);
  });

  test("an NZBN is also a GTIN-13", () => {
    expect(identify("9429000000017").map((match) => match.type)).toEqual(["nzbn", "gtin13"]);
  });

  test("an IRD number", () => {
    expect(identify("049-091-850")).toEqual([
      { type: "ird", value: "49091850", formatted: "049-091-850" },
    ]);
    expect(identify("136410132")[0]).toEqual({
      type: "ird",
      value: "136410132",
      formatted: "136-410-132",
    });
  });

  test("GTINs", () => {
    expect(identify("96385074").map((match) => match.type)).toEqual(["gtin8"]);
    expect(identify("036000291452").map((match) => match.type)).toEqual(["gtin12"]);
    expect(identify("10012345678902").map((match) => match.type)).toEqual(["gtin14"]);
  });

  test("nothing", () => {
    expect(identify("hello")).toEqual([]);
    expect(identify("51 824 753 557")).toEqual([]);
  });
});
