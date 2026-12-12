import { describe, expect, test } from "bun:test";
import { type BasTransaction, basSummary } from "../src";

const period: BasTransaction[] = [
  { type: "sale", category: "taxable", total: 110_000 },
  { type: "sale", category: "gst-free", total: 20_000 },
  { type: "sale", category: "export", total: 50_000 },
  { type: "sale", category: "input-taxed", total: 30_000 },
  { type: "purchase", category: "taxable", total: 55_000, gst: 5000, capital: true },
  { type: "purchase", category: "taxable", total: 22_000, privatePortion: 2200 },
  { type: "purchase", category: "gst-free", total: 3300 },
  { type: "purchase", category: "taxable", total: 11_000, inputTaxedPortion: 11_000 },
];

const cents = (labels: object) =>
  Object.fromEntries(
    Object.entries(labels).map(([label, value]) => [label, (value as { cents: number }).cents]),
  );

describe("basSummary", () => {
  test("fills the calculation worksheet", () => {
    const summary = basSummary(period);
    expect(cents(summary.worksheet)).toEqual({
      G1: 210_000,
      G2: 50_000,
      G3: 20_000,
      G4: 30_000,
      G5: 100_000,
      G6: 110_000,
      G7: 0,
      G8: 110_000,
      G9: 10_000,
      G10: 55_000,
      G11: 36_300,
      G12: 91_300,
      G13: 11_000,
      G14: 3300,
      G15: 2200,
      G16: 16_500,
      G17: 74_800,
      G18: 0,
      G19: 74_800,
      G20: 6800,
    });
  });

  test("fills the BAS labels with the GST actually recorded", () => {
    const summary = basSummary(period);
    expect(summary.method).toBe("accounts");
    expect(summary.includesGst).toBe(true);
    expect(cents(summary.bas)).toEqual({
      G1: 210_000,
      G2: 50_000,
      G3: 20_000,
      G10: 55_000,
      G11: 36_300,
      "1A": 10_000,
      "1B": 6800,
    });
    expect(summary.netGst).toBe(3200);
  });

  test("drops the cents for the form", () => {
    const summary = basSummary([
      { type: "sale", category: "taxable", total: 12_399 },
      { type: "purchase", category: "taxable", total: 199 },
    ]);
    expect(summary.bas.G1).toEqual({ cents: 12_399, dollars: 123 });
    expect(summary.bas["1A"]).toEqual({ cents: 1127, dollars: 11 });
    expect(summary.bas["1B"]).toEqual({ cents: 18, dollars: 0 });
  });

  test("can report G1, G10 and G11 without GST under the accounts method", () => {
    const summary = basSummary(period, { includeGst: false });
    expect(summary.includesGst).toBe(false);
    expect(summary.bas.G1.cents).toBe(200_000);
    expect(summary.bas.G10.cents).toBe(50_000);
    expect(summary.bas.G11.cents).toBe(33_300);
    // The worksheet always includes GST.
    expect(summary.worksheet.G1.cents).toBe(210_000);
  });

  test("uses G9 and G20 for 1A and 1B under the worksheet method", () => {
    const summary = basSummary(
      [
        { type: "sale", category: "taxable", total: 6, gst: 1 },
        { type: "sale", category: "taxable", total: 6, gst: 1 },
        { type: "purchase", category: "taxable", total: 6, gst: 1 },
      ],
      { method: "worksheet" },
    );
    expect(summary.bas["1A"].cents).toBe(1); // 12 / 11 = 1.09
    expect(summary.bas["1B"].cents).toBe(1);
    expect(summary.method).toBe("worksheet");
  });

  test("applies adjustments", () => {
    const accounts = basSummary(period, {
      increasingAdjustments: 1100,
      decreasingAdjustments: 2200,
    });
    expect(accounts.worksheet.G7.cents).toBe(1100);
    expect(accounts.worksheet.G8.cents).toBe(111_100);
    expect(accounts.worksheet.G9.cents).toBe(10_100);
    expect(accounts.worksheet.G18.cents).toBe(2200);
    expect(accounts.worksheet.G19.cents).toBe(77_000);
    expect(accounts.bas["1A"].cents).toBe(10_100);
    expect(accounts.bas["1B"].cents).toBe(7000);
    const worksheet = basSummary(period, { method: "worksheet", increasingAdjustments: 1100 });
    expect(worksheet.bas["1A"].cents).toBe(10_100);
  });

  test("handles a zero-dollar purchase", () => {
    const summary = basSummary([{ type: "purchase", category: "taxable", total: 0 }]);
    expect(summary.bas["1B"].cents).toBe(0);
  });

  test("rejects input it cannot place", () => {
    expect(() => basSummary([], { method: "cash" as unknown as "accounts" })).toThrow("method");
    expect(() => basSummary([], { method: "worksheet", includeGst: false })).toThrow(
      "must report amounts including GST",
    );
    expect(() => basSummary([], { increasingAdjustments: -1 })).toThrow("increasingAdjustments");
    expect(() => basSummary([{ type: "sale", category: "taxable", total: -100 }])).toThrow(
      "transactions[0].total must not be negative",
    );
    expect(() => basSummary([{ type: "sale", category: "taxable", total: 10.5 }])).toThrow(
      "whole number of cents",
    );
    expect(() =>
      basSummary([{ type: "refund", category: "taxable", total: 1 } as unknown as BasTransaction]),
    ).toThrow('type must be "sale" or "purchase"');
    expect(() =>
      basSummary([{ type: "purchase", category: "export" } as unknown as BasTransaction]),
    ).toThrow();
    expect(() =>
      basSummary([{ type: "purchase", category: "export", total: 1 } as unknown as BasTransaction]),
    ).toThrow("a purchase cannot be an export");
    expect(() => basSummary([{ type: "sale", category: "gst-free", total: 100, gst: 9 }])).toThrow(
      "only taxable transactions carry GST",
    );
    expect(() => basSummary([{ type: "sale", category: "taxable", total: 100, gst: 101 }])).toThrow(
      "gst exceeds total",
    );
    expect(() =>
      basSummary([{ type: "purchase", category: "gst-free", total: 100, privatePortion: 10 }]),
    ).toThrow("goes wholly to G14");
    expect(() =>
      basSummary([
        {
          type: "purchase",
          category: "taxable",
          total: 100,
          privatePortion: 60,
          inputTaxedPortion: 60,
        },
      ]),
    ).toThrow("exceeds total");
  });

  test("accepts explicit zero GST on non-taxable transactions", () => {
    const summary = basSummary([{ type: "sale", category: "gst-free", total: 100, gst: 0 }]);
    expect(summary.bas.G3.cents).toBe(100);
  });
});
