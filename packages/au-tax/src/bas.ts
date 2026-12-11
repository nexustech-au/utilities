import { assertCategory, type GstCategory, gstOfInclusive } from "./gst";
import {
  assertNonNegativeCents,
  type DollarAmount,
  divideAndRound,
  dollarAmount,
  GST_RATE,
  toCents,
} from "./money";

/** A sale in the reporting period. Amounts are GST-inclusive cents. */
export interface BasSale {
  readonly type: "sale";
  readonly category: GstCategory;
  /** The GST-inclusive price in cents. For exports, the free on board value. */
  readonly total: number;
  /** The GST in `total`. Worked out as one eleventh when left out. Only taxable sales carry GST. */
  readonly gst?: number;
}

/** A purchase in the reporting period. Amounts are GST-inclusive cents. */
export interface BasPurchase {
  readonly type: "purchase";
  /**
   * `taxable` when the price includes GST you can see on the invoice. Anything else
   * (GST-free, input-taxed, or bought from a supplier not registered for GST) goes to G14.
   */
  readonly category: "taxable" | "gst-free" | "input-taxed";
  /** The GST-inclusive price in cents. */
  readonly total: number;
  /** The GST in `total`. Worked out as one eleventh when left out. Only taxable purchases carry GST. */
  readonly gst?: number;
  /** A capital purchase (plant, equipment, vehicles, land, buildings) goes to G10, not G11. */
  readonly capital?: boolean;
  /** The part of `total`, in cents, that relates to making input-taxed sales (G13). */
  readonly inputTaxedPortion?: number;
  /** The part of `total`, in cents, that is private or not income tax deductible (G15). */
  readonly privatePortion?: number;
}

export type BasTransaction = BasSale | BasPurchase;

/**
 * - `accounts`: 1A and 1B are the GST actually recorded on your sales and purchases.
 * - `worksheet`: 1A and 1B come from the ATO's GST calculation worksheet (G9 and G20),
 *   which divides the GST-inclusive totals by eleven.
 */
export type BasMethod = "accounts" | "worksheet";

export interface BasOptions {
  /** Defaults to `accounts`. */
  readonly method?: BasMethod;
  /**
   * Whether G1, G10 and G11 include GST. Defaults to `true`. Only the accounts method may
   * report them without GST; the worksheet method must include it.
   */
  readonly includeGst?: boolean;
  /** Increasing adjustments (G7), GST-inclusive cents. */
  readonly increasingAdjustments?: number;
  /** Decreasing adjustments (G18), GST-inclusive cents. */
  readonly decreasingAdjustments?: number;
}

/** The labels that go on the BAS form itself. */
export interface BasLabels {
  readonly G1: DollarAmount;
  readonly G2: DollarAmount;
  readonly G3: DollarAmount;
  readonly G10: DollarAmount;
  readonly G11: DollarAmount;
  readonly "1A": DollarAmount;
  readonly "1B": DollarAmount;
}

/** Every label on the GST calculation worksheet. All GST-inclusive. */
export interface BasWorksheet {
  readonly G1: DollarAmount;
  readonly G2: DollarAmount;
  readonly G3: DollarAmount;
  readonly G4: DollarAmount;
  readonly G5: DollarAmount;
  readonly G6: DollarAmount;
  readonly G7: DollarAmount;
  readonly G8: DollarAmount;
  readonly G9: DollarAmount;
  readonly G10: DollarAmount;
  readonly G11: DollarAmount;
  readonly G12: DollarAmount;
  readonly G13: DollarAmount;
  readonly G14: DollarAmount;
  readonly G15: DollarAmount;
  readonly G16: DollarAmount;
  readonly G17: DollarAmount;
  readonly G18: DollarAmount;
  readonly G19: DollarAmount;
  readonly G20: DollarAmount;
}

export interface BasSummary {
  readonly method: BasMethod;
  /** Whether G1, G10 and G11 on `bas` include GST (the "Does the amount at G1 include GST?" box). */
  readonly includesGst: boolean;
  readonly bas: BasLabels;
  readonly worksheet: BasWorksheet;
  /** 1A less 1B, in cents. Positive means you owe the ATO; negative means a refund. */
  readonly netGst: number;
}

/**
 * Groups a period's sales and purchases into the GST labels of the business activity
 * statement. Each label carries the exact cents and the whole-dollar figure with cents
 * dropped, as the form asks.
 *
 * ```ts
 * const summary = basSummary([
 *   { type: "sale", category: "taxable", total: 110_000 },
 *   { type: "sale", category: "gst-free", total: 20_000 },
 *   { type: "purchase", category: "taxable", total: 55_000, capital: true },
 * ]);
 * summary.bas.G1;   // { cents: 130000, dollars: 1300 }
 * summary.bas["1A"]; // { cents: 10000, dollars: 100 }
 * ```
 */
export function basSummary(
  transactions: readonly BasTransaction[],
  options: BasOptions = {},
): BasSummary {
  const method = options.method ?? "accounts";
  if (method !== "accounts" && method !== "worksheet") {
    throw new TypeError(`method must be "accounts" or "worksheet", got ${String(method)}`);
  }
  const includesGst = options.includeGst ?? true;
  if (method === "worksheet" && !includesGst) {
    throw new RangeError("The calculation worksheet method must report amounts including GST");
  }
  const g7 = big(
    assertNonNegativeCents(options.increasingAdjustments ?? 0, "increasingAdjustments"),
  );
  const g18 = big(
    assertNonNegativeCents(options.decreasingAdjustments ?? 0, "decreasingAdjustments"),
  );

  let g1 = 0n;
  let g2 = 0n;
  let g3 = 0n;
  let g4 = 0n;
  let gstOnSales = 0n;
  let g10 = 0n;
  let g11 = 0n;
  let g13 = 0n;
  let g14 = 0n;
  let g15 = 0n;
  let gstOnCapital = 0n;
  let gstOnNonCapital = 0n;
  let creditableGst = 0n;

  transactions.forEach((transaction, index) => {
    const name = `transactions[${index}]`;
    const total = big(assertNonNegativeCents(transaction.total, `${name}.total`));
    if (transaction.type === "sale") {
      const category = assertCategory(transaction.category, `${name}.category`);
      const gst = gstOf(transaction.gst, category === "taxable", total, name);
      g1 += total;
      gstOnSales += gst;
      if (category === "export") g2 += total;
      else if (category === "gst-free") g3 += total;
      else if (category === "input-taxed") g4 += total;
      return;
    }
    if (transaction.type !== "purchase") {
      throw new TypeError(`${name}.type must be "sale" or "purchase"`);
    }
    const category = assertCategory(transaction.category, `${name}.category`);
    if (category === "export") {
      throw new TypeError(`${name}.category: a purchase cannot be an export`);
    }
    const taxable = category === "taxable";
    const gst = gstOf(transaction.gst, taxable, total, name);
    const inputTaxed = big(
      assertNonNegativeCents(transaction.inputTaxedPortion ?? 0, `${name}.inputTaxedPortion`),
    );
    const personal = big(
      assertNonNegativeCents(transaction.privatePortion ?? 0, `${name}.privatePortion`),
    );
    if (!taxable && inputTaxed + personal > 0n) {
      throw new RangeError(
        `${name}: a purchase without GST goes wholly to G14, so it takes no input-taxed or private portion`,
      );
    }
    if (inputTaxed + personal > total) {
      throw new RangeError(`${name}: inputTaxedPortion plus privatePortion exceeds total`);
    }
    if (transaction.capital === true) {
      g10 += total;
      gstOnCapital += gst;
    } else {
      g11 += total;
      gstOnNonCapital += gst;
    }
    if (!taxable) g14 += total;
    g13 += inputTaxed;
    g15 += personal;
    // The GST on the portions you cannot claim, worked out in proportion.
    const blocked = total === 0n ? 0n : divideAndRound(gst * (inputTaxed + personal), total);
    creditableGst += gst - blocked;
  });

  const g5 = g2 + g3 + g4;
  const g6 = g1 - g5;
  const g8 = g6 + g7;
  const g9 = gstOfInclusive(g8, GST_RATE);
  const g12 = g10 + g11;
  const g16 = g13 + g14 + g15;
  const g17 = g12 - g16;
  const g19 = g17 + g18;
  const g20 = gstOfInclusive(g19, GST_RATE);

  const oneA = method === "worksheet" ? g9 : gstOnSales + gstOfInclusive(g7, GST_RATE);
  const oneB = method === "worksheet" ? g20 : creditableGst + gstOfInclusive(g18, GST_RATE);

  const amount = (value: bigint, label: string) => dollarAmount(toCents(value, label));
  const formG1 = includesGst ? g1 : g1 - gstOnSales;
  const formG10 = includesGst ? g10 : g10 - gstOnCapital;
  const formG11 = includesGst ? g11 : g11 - gstOnNonCapital;

  return {
    method,
    includesGst,
    bas: {
      G1: amount(formG1, "G1"),
      G2: amount(g2, "G2"),
      G3: amount(g3, "G3"),
      G10: amount(formG10, "G10"),
      G11: amount(formG11, "G11"),
      "1A": amount(oneA, "1A"),
      "1B": amount(oneB, "1B"),
    },
    worksheet: {
      G1: amount(g1, "G1"),
      G2: amount(g2, "G2"),
      G3: amount(g3, "G3"),
      G4: amount(g4, "G4"),
      G5: amount(g5, "G5"),
      G6: amount(g6, "G6"),
      G7: amount(g7, "G7"),
      G8: amount(g8, "G8"),
      G9: amount(g9, "G9"),
      G10: amount(g10, "G10"),
      G11: amount(g11, "G11"),
      G12: amount(g12, "G12"),
      G13: amount(g13, "G13"),
      G14: amount(g14, "G14"),
      G15: amount(g15, "G15"),
      G16: amount(g16, "G16"),
      G17: amount(g17, "G17"),
      G18: amount(g18, "G18"),
      G19: amount(g19, "G19"),
      G20: amount(g20, "G20"),
    },
    netGst: toCents(oneA - oneB, "netGst"),
  };
}

function big(value: number): bigint {
  return BigInt(value);
}

function gstOf(given: number | undefined, taxable: boolean, total: bigint, name: string): bigint {
  if (!taxable) {
    if (given !== undefined && given !== 0) {
      throw new RangeError(`${name}.gst: only taxable transactions carry GST`);
    }
    return 0n;
  }
  if (given === undefined) return gstOfInclusive(total, GST_RATE);
  const gst = big(assertNonNegativeCents(given, `${name}.gst`));
  if (gst > total) throw new RangeError(`${name}.gst exceeds total`);
  return gst;
}
