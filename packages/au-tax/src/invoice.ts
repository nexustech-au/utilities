import {
  apportion,
  assertCategory,
  GST_CATEGORIES,
  type GstCategory,
  type GstSplit,
  gstOfExclusive,
  gstOfInclusive,
  isBalanced,
  type RateOptions,
} from "./gst";
import { assertCents, assertRate, divideAndRound, type Rate, toCents } from "./money";

/** One line of an invoice. `amount` is the whole line (unit price times quantity) in cents. */
export interface InvoiceLine {
  readonly amount: number;
  /**
   * The number of units, which may be fractional (`2.5`) or negative. Needed on taxable
   * lines for `unit` rounding, and ignored by the other methods.
   */
  readonly quantity?: number;
  /**
   * One unit's price in cents, on the same basis as `amount` (`pricesInclude`). Needed on
   * taxable lines for `unit` rounding, and ignored by the other methods.
   */
  readonly unitAmount?: number;
  /** Defaults to `taxable`. */
  readonly category?: GstCategory;
  /** Anything you want back on the result line, such as a SKU or row ID. */
  readonly id?: string;
}

/**
 * - `line`: round the GST on each line to the cent, then add the lines up. This is the
 *   ATO's "taxable sale rule" with an accounting system that records whole cents.
 * - `invoice`: add up the unrounded GST and round once. This is the ATO's "total invoice
 *   rule". Each line's GST is then apportioned from the invoice figure so the lines still
 *   add up.
 * - `unit`: round the GST on one unit (`unitAmount`) to the cent, multiply by the
 *   `quantity`, and round that to the cent for the line. Some suppliers' systems work
 *   this way. It can differ from `line` by up to half a cent per unit.
 *
 * In every method `amount` stays the line's price: GST is taken out of it, or added to it.
 */
export type RoundingMethod = "line" | "invoice" | "unit";

/** Whether the line amounts already include GST (`gst`) or have GST added on top (`no-gst`). */
export type PricesInclude = "gst" | "no-gst";

export interface InvoiceOptions extends RateOptions {
  readonly rounding?: RoundingMethod;
  readonly pricesInclude?: PricesInclude;
}

export interface InvoiceLineResult extends GstSplit {
  /** Position of the line in the input. */
  readonly index: number;
  readonly id?: string;
  readonly category: GstCategory;
}

export interface InvoiceResult extends GstSplit {
  readonly rounding: RoundingMethod;
  readonly pricesInclude: PricesInclude;
  readonly lines: readonly InvoiceLineResult[];
  /** Totals for each category. Every category is present, with zeros when unused. */
  readonly byCategory: Readonly<Record<GstCategory, GstSplit>>;
}

/**
 * Works out the GST on an invoice with any mix of taxable, GST-free, export and input-taxed
 * lines. Every line, every category and the invoice balance: `exclusive + gst === total`.
 *
 * ```ts
 * calculateInvoice(
 *   [{ amount: 1999 }, { amount: 450, category: "gst-free" }],
 *   { pricesInclude: "gst", rounding: "invoice" },
 * );
 * ```
 */
export function calculateInvoice(
  lines: readonly InvoiceLine[],
  options: InvoiceOptions = {},
): InvoiceResult {
  const rounding = options.rounding ?? "line";
  const pricesInclude = options.pricesInclude ?? "gst";
  if (rounding !== "line" && rounding !== "invoice" && rounding !== "unit") {
    throw new TypeError(`rounding must be "line", "invoice" or "unit", got ${String(rounding)}`);
  }
  if (pricesInclude !== "gst" && pricesInclude !== "no-gst") {
    throw new TypeError(`pricesInclude must be "gst" or "no-gst", got ${String(pricesInclude)}`);
  }
  const rate = assertRate(options.rate);
  const checked = lines.map((line, index) => ({
    index,
    id: line.id,
    amount: assertCents(line.amount, `lines[${index}].amount`),
    category: assertCategory(line.category ?? "taxable", `lines[${index}].category`),
  }));

  const gstByLine =
    rounding === "line"
      ? checked.map((line) =>
          line.category === "taxable" ? lineGst(line.amount, pricesInclude, rate) : 0,
        )
      : rounding === "unit"
        ? checked.map((line, index) =>
            line.category === "taxable" ? unitGst(lines[index], index, pricesInclude, rate) : 0,
          )
        : invoiceGstByLine(checked, pricesInclude, rate);

  const results: InvoiceLineResult[] = checked.map((line, index) => {
    const gst = gstByLine[index] ?? 0;
    const split =
      pricesInclude === "gst"
        ? { exclusive: line.amount - gst, gst, total: line.amount }
        : { exclusive: line.amount, gst, total: line.amount + gst };
    return {
      index: line.index,
      ...(line.id === undefined ? {} : { id: line.id }),
      category: line.category,
      ...split,
    };
  });

  const byCategory = Object.fromEntries(
    GST_CATEGORIES.map((category) => [
      category,
      sum(results.filter((line) => line.category === category)),
    ]),
  ) as Record<GstCategory, GstSplit>;

  return { rounding, pricesInclude, lines: results, byCategory, ...sum(results) };
}

/** The result of comparing per-line and per-invoice rounding for the same lines. */
export interface ParityReport {
  /** True when every line, category and invoice total balances under both methods. */
  readonly balanced: boolean;
  /** Descriptions of anything that did not balance. Empty when `balanced` is true. */
  readonly problems: readonly string[];
  readonly line: InvoiceResult;
  readonly invoice: InvoiceResult;
  /** GST under per-line rounding less GST under per-invoice rounding, in cents. */
  readonly gstDifference: number;
  /** Total under per-line rounding less total under per-invoice rounding, in cents. */
  readonly totalDifference: number;
  /** True when both methods give the customer the same total and GST. */
  readonly sameResult: boolean;
}

/**
 * Works the invoice out both ways and checks that everything balances. Use it to decide
 * which figure to show the customer, and to catch a total that would differ between your
 * quote, your invoice and your accounting system.
 */
export function checkParity(
  lines: readonly InvoiceLine[],
  options: Omit<InvoiceOptions, "rounding"> = {},
): ParityReport {
  const line = calculateInvoice(lines, { ...options, rounding: "line" });
  const invoice = calculateInvoice(lines, { ...options, rounding: "invoice" });
  const problems = [...verifyInvoice(line), ...verifyInvoice(invoice)];
  const gstDifference = line.gst - invoice.gst;
  const totalDifference = line.total - invoice.total;
  return {
    balanced: problems.length === 0,
    problems,
    line,
    invoice,
    gstDifference,
    totalDifference,
    sameResult: gstDifference === 0 && totalDifference === 0,
  };
}

/**
 * Checks an invoice result, from this package or rebuilt from your own records: each line,
 * each category and the invoice must balance, and the lines must add up to the totals.
 * Returns a list of problems, empty when all is well.
 */
export function verifyInvoice(result: InvoiceResult): string[] {
  const problems: string[] = [];
  const label = `${result.rounding} rounding`;
  for (const line of result.lines) {
    if (!isBalanced(line)) {
      problems.push(`${label}: line ${line.index} does not balance (${describeSplit(line)})`);
    }
  }
  for (const category of GST_CATEGORIES) {
    const split = result.byCategory[category];
    if (!isBalanced(split)) {
      problems.push(`${label}: ${category} total does not balance (${describeSplit(split)})`);
    }
    if (category !== "taxable" && split.gst !== 0) {
      problems.push(`${label}: ${category} lines carry GST of ${split.gst}`);
    }
  }
  if (!isBalanced(result)) {
    problems.push(`${label}: invoice does not balance (${describeSplit(result)})`);
  }
  const added = sum(result.lines);
  for (const key of ["exclusive", "gst", "total"] as const) {
    if (added[key] !== result[key]) {
      problems.push(`${label}: lines add up to ${key} ${added[key]}, invoice says ${result[key]}`);
    }
  }
  return problems;
}

function lineGst(amount: number, pricesInclude: PricesInclude, rate: Rate): number {
  const value = BigInt(amount);
  return toCents(
    pricesInclude === "gst" ? gstOfInclusive(value, rate) : gstOfExclusive(value, rate),
    "gst",
  );
}

function unitGst(
  line: InvoiceLine | undefined,
  index: number,
  pricesInclude: PricesInclude,
  rate: Rate,
): number {
  const unitAmount = assertCents(line?.unitAmount, `lines[${index}].unitAmount`);
  const quantity = exactQuantity(line?.quantity, `lines[${index}].quantity`);
  const perUnit = BigInt(lineGst(unitAmount, pricesInclude, rate));
  return toCents(divideAndRound(perUnit * quantity.units, 10n ** quantity.scale), "gst");
}

/** A quantity as an exact decimal: `units / 10^scale`, read from the number's shortest form. */
function exactQuantity(value: unknown, name: string): { units: bigint; scale: bigint } {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${name} must be a finite number for unit rounding, got ${String(value)}`);
  }
  // String() of a finite number always has this shape, such as 2.5, -3 or 1.5e-7.
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(value)) as RegExpExecArray;
  const [, sign = "", whole = "0", fraction = "", exponent = "0"] = match;
  let units = BigInt(`${sign}${whole}${fraction}`);
  let scale = BigInt(fraction.length) - BigInt(exponent);
  if (scale < 0n) {
    units *= 10n ** -scale;
    scale = 0n;
  }
  return { units, scale };
}

function invoiceGstByLine(
  lines: readonly { amount: number; category: GstCategory }[],
  pricesInclude: PricesInclude,
  rate: Rate,
): number[] {
  const weights = lines.map((line) => (line.category === "taxable" ? line.amount : 0));
  const base = weights.reduce((a, b) => a + BigInt(b), 0n);
  const invoiceGst = toCents(
    pricesInclude === "gst" ? gstOfInclusive(base, rate) : gstOfExclusive(base, rate),
    "gst",
  );
  if (invoiceGst === 0) return weights.map(() => 0);
  return apportion(invoiceGst, weights);
}

function sum(splits: readonly GstSplit[]): GstSplit {
  let exclusive = 0n;
  let gst = 0n;
  let total = 0n;
  for (const split of splits) {
    exclusive += BigInt(split.exclusive);
    gst += BigInt(split.gst);
    total += BigInt(split.total);
  }
  return {
    exclusive: toCents(exclusive, "exclusive"),
    gst: toCents(gst, "gst"),
    total: toCents(total, "total"),
  };
}

function describeSplit(split: GstSplit): string {
  return `exclusive ${split.exclusive} + GST ${split.gst} vs total ${split.total}`;
}
