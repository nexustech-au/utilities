import { describe, expect, test } from "bun:test";
import pkg from "../package.json";
import {
  calculateInvoice,
  type InvoiceLine,
  type InvoiceOptions,
  verifyInvoice,
} from "../src/index";
import vectorFile from "../vectors/invoice.json";

interface Vector {
  name: string;
  lines: InvoiceLine[];
  options: InvoiceOptions;
  expected: unknown;
}

const vectors = vectorFile.vectors as Vector[];

describe("invoice test vectors (vectors/invoice.json)", () => {
  test("the file is versioned, licensed and shipped", () => {
    expect(vectorFile.version).toBe(1);
    expect(vectorFile.license).toBe("CC0-1.0");
    expect(pkg.files).toContain("vectors");
    expect(pkg.exports).toHaveProperty(["./vectors/invoice.json"]);
  });

  test("they cover both rounding methods, both bases, every category and credit notes", () => {
    const options = new Set(vectors.map((v) => `${v.options.rounding}/${v.options.pricesInclude}`));
    expect([...options].sort()).toEqual([
      "invoice/gst",
      "invoice/no-gst",
      "line/gst",
      "line/no-gst",
      "unit/gst",
      "unit/no-gst",
    ]);
    const categories = new Set(vectors.flatMap((v) => v.lines.map((l) => l.category ?? "taxable")));
    expect([...categories].sort()).toEqual(["export", "gst-free", "input-taxed", "taxable"]);
    expect(vectors.some((v) => v.lines.some((l) => l.amount < 0))).toBe(true);
    // At least one pair where the two methods give different GST.
    const gst = (name: string) => vectors.find((v) => v.name === name)?.expected as { gst: number };
    expect(gst("three 5-cent lines plus GST, rounded per line").gst).not.toBe(
      gst("three 5-cent lines plus GST, rounded once for the invoice").gst,
    );
  });

  test("per-unit rounding differs from per-line, and all four methods agree on one item", () => {
    const gst = (name: string) => vectors.find((v) => v.name === name)?.expected as { gst: number };
    expect(gst("5 x $25.00 including GST, rounded per unit: 5 x 2.27").gst).toBe(1135);
    expect(gst("5 x $25.00 including GST, rounded per line: 125 / 11").gst).toBe(1136);
    const agree = vectors.filter((v) => v.name.startsWith("all four agree"));
    expect(agree.map((v) => `${v.options.rounding}/${v.options.pricesInclude}`).sort()).toEqual([
      "invoice/gst",
      "invoice/no-gst",
      "line/gst",
      "unit/gst",
    ]);
    expect(new Set(agree.map((v) => (v.expected as { gst: number }).gst))).toEqual(new Set([400]));
    expect(vectors.some((v) => v.lines.some((l) => !Number.isInteger(l.quantity ?? 1)))).toBe(true);
  });

  test.each(vectors.map((v) => [v.name, v] as const))("%s", (_name, vector) => {
    const result = calculateInvoice(vector.lines, vector.options);
    expect(result).toEqual(vector.expected as ReturnType<typeof calculateInvoice>);
    expect(verifyInvoice(result)).toEqual([]);
  });
});
