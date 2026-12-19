import { describe, expect, test } from "bun:test";
import {
  calculateInvoice,
  checkParity,
  type InvoiceLine,
  type InvoiceResult,
  verifyInvoice,
} from "../src";

const mixed: InvoiceLine[] = [
  { amount: 1999, id: "widget" },
  { amount: 450, category: "gst-free", id: "bread" },
  { amount: 6 },
  { amount: 6 },
  { amount: 6 },
  { amount: 20_000, category: "input-taxed" },
  { amount: 5000, category: "export" },
];

describe("calculateInvoice", () => {
  test("defaults to GST-inclusive prices and per-line rounding", () => {
    const result = calculateInvoice([{ amount: 1100 }]);
    expect(result.rounding).toBe("line");
    expect(result.pricesInclude).toBe("gst");
    expect(result.lines).toEqual([
      { index: 0, category: "taxable", exclusive: 1000, gst: 100, total: 1100 },
    ]);
    expect(result).toMatchObject({ exclusive: 1000, gst: 100, total: 1100 });
  });

  test("rounds each line, then adds", () => {
    const result = calculateInvoice(mixed, { rounding: "line" });
    expect(result.lines.map((line) => line.gst)).toEqual([182, 0, 1, 1, 1, 0, 0]);
    expect(result.gst).toBe(185);
    expect(result.total).toBe(27_467);
    expect(result.lines[0]?.id).toBe("widget");
    expect(result.lines[2]).not.toHaveProperty("id");
    expect(result.byCategory.taxable).toEqual({ exclusive: 1832, gst: 185, total: 2017 });
    expect(result.byCategory["gst-free"]).toEqual({ exclusive: 450, gst: 0, total: 450 });
    expect(result.byCategory["input-taxed"]).toEqual({ exclusive: 20_000, gst: 0, total: 20_000 });
    expect(result.byCategory.export).toEqual({ exclusive: 5000, gst: 0, total: 5000 });
    expect(verifyInvoice(result)).toEqual([]);
  });

  test("rounds once for the whole invoice and apportions the GST", () => {
    const result = calculateInvoice(mixed, { rounding: "invoice" });
    // 2017 / 11 = 183.36c, so 183.
    expect(result.gst).toBe(183);
    expect(result.lines.reduce((a, line) => a + line.gst, 0)).toBe(183);
    expect(result.lines[1]?.gst).toBe(0);
    expect(verifyInvoice(result)).toEqual([]);
  });

  test("adds GST on top of exclusive prices", () => {
    const lines = [{ amount: 5 }, { amount: 5 }, { amount: 5 }];
    const byLine = calculateInvoice(lines, { pricesInclude: "no-gst", rounding: "line" });
    expect(byLine).toMatchObject({ exclusive: 15, gst: 3, total: 18 });
    const byInvoice = calculateInvoice(lines, { pricesInclude: "no-gst", rounding: "invoice" });
    expect(byInvoice).toMatchObject({ exclusive: 15, gst: 2, total: 17 });
    expect(byInvoice.lines.map((line) => line.gst)).toEqual([1, 1, 0]);
  });

  test("handles an invoice with no taxable lines", () => {
    const result = calculateInvoice([{ amount: 900, category: "gst-free" }], {
      rounding: "invoice",
    });
    expect(result).toMatchObject({ exclusive: 900, gst: 0, total: 900 });
  });

  test("handles an empty invoice", () => {
    expect(calculateInvoice([])).toMatchObject({ exclusive: 0, gst: 0, total: 0, lines: [] });
  });

  test("handles discount lines", () => {
    const result = calculateInvoice([{ amount: 11_000 }, { amount: -1100 }], {
      rounding: "invoice",
    });
    expect(result).toMatchObject({ exclusive: 9000, gst: 900, total: 9900 });
    expect(result.lines.map((line) => line.gst)).toEqual([1000, -100]);
  });

  test("rejects bad input", () => {
    expect(() => calculateInvoice([{ amount: 1.5 }])).toThrow("lines[0].amount");
    expect(() =>
      calculateInvoice([{ amount: 1, category: "zero-rated" as unknown as "taxable" }]),
    ).toThrow("lines[0].category must be one of");
    expect(() => calculateInvoice([], { rounding: "nearest" as unknown as "line" })).toThrow(
      "rounding",
    );
    expect(() => calculateInvoice([], { pricesInclude: "yes" as unknown as "gst" })).toThrow(
      "pricesInclude",
    );
  });

  test("per-unit rounding needs a quantity and a unit price on taxable lines only", () => {
    const unit = { rounding: "unit" } as const;
    expect(() => calculateInvoice([{ amount: 12500, quantity: 5 }], unit)).toThrow(
      "lines[0].unitAmount",
    );
    expect(() => calculateInvoice([{ amount: 12500, unitAmount: 2500 }], unit)).toThrow(
      "lines[0].quantity must be a finite number",
    );
    expect(() =>
      calculateInvoice([{ amount: 1, quantity: Number.NaN, unitAmount: 1 }], unit),
    ).toThrow("lines[0].quantity");
    expect(calculateInvoice([{ amount: 450, category: "gst-free" }], unit).gst).toBe(0);
    // The other methods ignore quantity and unit price.
    expect(calculateInvoice([{ amount: 12500, quantity: 5 }]).gst).toBe(1136);
  });

  test("per-unit rounding reads a quantity exactly, whatever its written form", () => {
    const gst = (quantity: number, unitAmount: number) =>
      calculateInvoice([{ amount: 1, quantity, unitAmount }], { rounding: "unit" }).gst;
    // 1e-7 x the GST on $10,000,000.00 (90,909,091 cents) is 9.09 cents.
    expect(gst(1e-7, 1_000_000_000)).toBe(9);
    // 1e21 units at 1 cent of GST each is more cents than a number holds exactly.
    expect(() => gst(1e21, 11)).toThrow("gst is too large");
    expect(gst(2.5, 1998)).toBe(455);
    expect(gst(-0.5, 1100)).toBe(-50);
  });
});

describe("checkParity", () => {
  test("reports the difference between the two rounding methods", () => {
    const report = checkParity([{ amount: 6 }, { amount: 6 }, { amount: 6 }]);
    expect(report.balanced).toBe(true);
    expect(report.problems).toEqual([]);
    expect(report.line.gst).toBe(3);
    expect(report.invoice.gst).toBe(2);
    expect(report.gstDifference).toBe(1);
    // Prices include GST, so the customer pays the same either way.
    expect(report.totalDifference).toBe(0);
    expect(report.sameResult).toBe(false);
  });

  test("shows a different total when GST is added on top", () => {
    const report = checkParity([{ amount: 5 }, { amount: 5 }, { amount: 5 }], {
      pricesInclude: "no-gst",
    });
    expect(report.totalDifference).toBe(1);
  });

  test("agrees when rounding makes no difference", () => {
    const report = checkParity([{ amount: 1100 }, { amount: 2200 }]);
    expect(report.sameResult).toBe(true);
  });
});

describe("verifyInvoice", () => {
  test("finds every kind of imbalance", () => {
    const good = calculateInvoice([{ amount: 1100 }, { amount: 500, category: "gst-free" }]);
    const bad: InvoiceResult = {
      ...good,
      gst: 101,
      lines: [
        { ...(good.lines[0] as InvoiceResult["lines"][number]), gst: 99 },
        ...good.lines.slice(1),
      ],
      byCategory: {
        ...good.byCategory,
        "gst-free": { exclusive: 500, gst: 1, total: 500 },
      },
    };
    const problems = verifyInvoice(bad);
    expect(problems).toContain(
      "line rounding: line 0 does not balance (exclusive 1000 + GST 99 vs total 1100)",
    );
    expect(problems).toContain(
      "line rounding: gst-free total does not balance (exclusive 500 + GST 1 vs total 500)",
    );
    expect(problems).toContain("line rounding: gst-free lines carry GST of 1");
    expect(problems).toContain(
      "line rounding: invoice does not balance (exclusive 1500 + GST 101 vs total 1600)",
    );
    expect(problems).toContain("line rounding: lines add up to gst 99, invoice says 101");
  });
});
