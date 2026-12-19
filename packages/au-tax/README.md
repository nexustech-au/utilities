# @nexustech/au-tax

Australian GST in integer cents, BAS labels, and tax file number checks.

- **GST that adds up**: split a GST-inclusive price, or add GST to an exclusive one. The parts always add back to the total.
- **Mixed invoices**: taxable, GST-free, export and input-taxed lines, rounded per line or per invoice, with a parity check between the two.
- **BAS labels**: G1, G2, G3, G10, G11, 1A and 1B for the form, and every label on the GST calculation worksheet (G1 to G20).
- **Supplier checks**: plug in any GST registry, such as the `@nexustech/au-business` ABR client, to see whether the GST on a purchase looks claimable.
- **TFN checks**: validate, format and mask tax file numbers.
- **No dependencies**, and nothing that needs Node. It runs in Cloudflare Workers, browsers, Node 20+ and Bun.

**This is not tax advice.** It does arithmetic the way the ATO describes it. Whether a sale is taxable, whether a purchase is capital, and whether a credit is claimable are judgements for you or your tax agent.

## Install

```sh
bun add @nexustech/au-tax
# or
npm install @nexustech/au-tax
```

ESM only. Needs Node 20 or later.

## Money is integer cents

Every amount in and out is a whole number of cents: `1999` is $19.99. Floats such as `19.99` are rejected with a `TypeError`, and amounts beyond `Number.MAX_SAFE_INTEGER` with a `RangeError`. Arithmetic runs on `bigint` inside, so large totals stay exact.

## GST on one amount

```ts
import { fromExclusive, fromInclusive } from "@nexustech/au-tax";

fromInclusive(1999);
// { exclusive: 1817, gst: 182, total: 1999 }

fromExclusive(1999);
// { exclusive: 1999, gst: 200, total: 2199 }
```

`fromInclusive` takes one eleventh of the total as GST, rounds it, then works out the exclusive part by subtraction. So `exclusive + gst === total`, always.

`fromExclusive` adds 10% and rounds it.

Negative amounts (credit notes) work too, and mirror the original: `fromInclusive(-1999)` gives GST of `-182`.

### Rounding

GST is rounded to the nearest cent, with half a cent rounded up. That is the ATO's rule for tax invoices. For negative amounts, halves round away from zero, so a credit note mirrors its invoice.

The ATO allows two ways to round an invoice with several taxable sales on it:

| ATO name               | What it does                                                                                                                                 | This package          |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| **Total invoice rule** | Add up the unrounded GST on each sale, then round the total once.                                                                            | `rounding: "invoice"` |
| **Taxable sale rule**  | Work out the GST on each sale, rounded to the decimal places your accounting system records, then add them up and round the total to a cent. | `rounding: "line"`    |

With `rounding: "line"` each line is rounded to a whole cent, the case where your system records two decimal places. You and your customer don't have to use the same rule.

Some suppliers' systems go one step further and round the GST on a single unit, then multiply it by the quantity. That's `rounding: "unit"`. It can differ from per-line rounding by up to half a cent per unit: 5 × $25.00 including GST is 5 × $2.27 = $11.35 per unit, but $125.00 ÷ 11 = $11.36 per line. Use it to check a supplier's figure when it doesn't match the other two.

### The rate

The rate is an exact fraction, `{ numerator: 1, denominator: 10 }`, exported as `GST_RATE`. You can pass `{ rate }` to any GST function, but Australian GST is 10% and you should not need to. The option exists for tests.

## Invoices

```ts
import { calculateInvoice } from "@nexustech/au-tax";

const invoice = calculateInvoice(
  [
    { id: "cable", amount: 1999 }, // taxable by default
    { id: "bread", amount: 450, category: "gst-free" },
    { id: "rent", amount: 20_000, category: "input-taxed" },
    { id: "export", amount: 5000, category: "export" },
  ],
  { pricesInclude: "gst", rounding: "invoice" },
);

invoice.gst; // 182
invoice.total; // 27449
invoice.lines[0]; // { index: 0, id: "cable", category: "taxable", exclusive: 1817, gst: 182, total: 1999 }
invoice.byCategory["gst-free"]; // { exclusive: 450, gst: 0, total: 450 }
```

- `amount` is the whole line in cents: work out unit price times quantity yourself.
- `category` is `taxable` (the default), `gst-free`, `export` (a GST-free export, which goes to G2 on the BAS) or `input-taxed`. Only taxable lines carry GST.
- `pricesInclude` is `"gst"` (the default: amounts include GST) or `"no-gst"` (GST is added on top).
- `rounding` is `"line"` (the default), `"invoice"` or `"unit"`. With `"invoice"`, the invoice's GST is shared back across the taxable lines with `apportion`, so the lines still add up. With `"unit"`, each taxable line also needs `quantity` (it may be fractional or negative) and `unitAmount` (one unit's price in cents, on the same basis as `amount`). The GST on one unit is rounded to the cent, multiplied by the quantity, and rounded to the cent again. `amount` is still the line's price.
- Negative lines, such as discounts, are allowed.

Every line, every category and the invoice balance: `exclusive + gst === total`.

### Parity check

Rounding per line and per invoice can differ by a few cents. `checkParity` works the invoice out both ways, checks that everything balances, and tells you the difference, so you can pick one figure and show the customer the same total on the quote, the invoice and the receipt.

```ts
import { checkParity } from "@nexustech/au-tax";

const report = checkParity([{ amount: 6 }, { amount: 6 }, { amount: 6 }], { pricesInclude: "gst" });

report.balanced; // true: every line and total adds up under both methods
report.line.gst; // 3
report.invoice.gst; // 2
report.gstDifference; // 1 (per line less per invoice)
report.totalDifference; // 0: prices include GST, so the customer pays 18c either way
report.sameResult; // false
```

When prices exclude GST, the difference shows up in the total the customer pays as well.

`verifyInvoice(result)` runs the same checks on a single result, including one you rebuilt from your own records. It returns a list of problems, empty when all is well.

### Apportioning

`apportion(totalCents, weights)` shares a whole number of cents in proportion to the weights, using the largest remainder method. The shares always add up to the total, and ties go to the earlier line.

```ts
import { apportion } from "@nexustech/au-tax";

apportion(100, [1, 1, 1]); // [34, 33, 33]
apportion(-100, [1, 1, 1]); // [-34, -33, -33]
```

### Test vectors

`vectors/invoice.json` holds invoice GST cases for checking another implementation, in another language, against this one:

```ts
import vectors from "@nexustech/au-tax/vectors/invoice.json" with { type: "json" };

// { license: "CC0-1.0", version: 1,
//   vectors: [{ name, lines: [{ amount: 1100 }], options: { rounding: "line", pricesInclude: "gst" },
//               expected: { rounding, pricesInclude, lines, byCategory, exclusive, gst, total } }, ...] }
```

Each entry gives the `lines` and `options` for `calculateInvoice`, and its whole `expected` result. The cases cover:

- per-line, per-invoice and per-unit rounding, including cases where they give different GST, and one where all of them agree;
- fractional quantities;
- prices with and without GST;
- every category;
- half-cent rounding;
- credit notes and refund lines;
- an empty invoice.

The expected results were worked out with exact fractions, independently of this package. The package's tests check every entry, so the file can't drift from the code. The file covers GST only: a line's `amount` is already the whole line, so quantity times unit price is the caller's job. `quantity` and `unitAmount` are used only for per-unit rounding.

## Tax invoice thresholds

```ts
import { taxInvoiceRules } from "@nexustech/au-tax";

taxInvoiceRules(150_000);
// { mustIssueOnRequest: true, buyerNeedsTaxInvoice: true, buyerIdentityOrAbnRequired: true }
```

| Constant                        | Value    | Rule                                                                                                                               |
| ------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `LOW_VALUE_PURCHASE_CENTS`      | `8250`   | At $82.50 or less (including GST), a receipt or docket is enough to claim the credit, and the seller need not issue a tax invoice. |
| `TAX_INVOICE_DAYS`              | `28`     | Above $82.50, the seller must issue a tax invoice within 28 days of being asked.                                                   |
| `BUYER_DETAILS_THRESHOLD_CENTS` | `100000` | From $1,000 (including GST), the tax invoice must also show the buyer's identity or ABN.                                           |

A tax invoice for a sale under $1,000 must show: that it is intended to be a tax invoice, the seller's identity, the seller's ABN, the date, a description of what was sold with quantity and price, the GST (if any), and the extent to which each sale is taxable.

## BAS

`basSummary` groups a period's sales and purchases into the GST labels of the business activity statement.

```ts
import { basSummary } from "@nexustech/au-tax";

const summary = basSummary([
  { type: "sale", category: "taxable", total: 110_000 }, // GST worked out as 1/11
  { type: "sale", category: "gst-free", total: 20_000 },
  { type: "sale", category: "export", total: 50_000 },
  { type: "purchase", category: "taxable", total: 55_000, gst: 5000, capital: true },
  { type: "purchase", category: "taxable", total: 22_000, privatePortion: 2200 },
  { type: "purchase", category: "gst-free", total: 3300 },
]);

summary.bas.G1; // { cents: 180000, dollars: 1800 }
summary.bas.G10; // { cents: 55000, dollars: 550 }
summary.bas.G11; // { cents: 25300, dollars: 253 }
summary.bas["1A"]; // { cents: 10000, dollars: 100 }
summary.bas["1B"]; // { cents: 6800, dollars: 68 }
summary.netGst; // 3200: you owe $32.00
summary.worksheet.G14; // { cents: 3300, dollars: 33 }
```

Each label has the exact `cents` and the `dollars` figure for the form. The ATO asks you to round down to whole dollars and not show cents, so `dollars` drops the cents.

### Transactions

All amounts are GST-inclusive cents and must not be negative. Record credit notes and other changes as adjustments (below).

- **Sale**: `{ type: "sale", category, total, gst? }`. `category` is `taxable`, `gst-free`, `export` or `input-taxed`. For exports, `total` is the free on board value; record freight and insurance for the export as a separate `gst-free` sale, which goes to G3.
- **Purchase**: `{ type: "purchase", category, total, gst?, capital?, inputTaxedPortion?, privatePortion? }`. `category` is `taxable` when the price includes GST. Anything else (`gst-free`, `input-taxed`, or bought from a supplier not registered for GST) goes to G14.
- `gst` defaults to one eleventh of `total` for taxable transactions. Pass the figure from the invoice when you have it.
- `inputTaxedPortion` and `privatePortion` are the parts of a taxable purchase, in cents, that you can't claim a credit for.

### Labels

| Label | Name                                                             | Worked out as                                                                                                                   |
| ----- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| G1    | Total sales                                                      | Every sale: taxable (with GST), GST-free, export and input-taxed                                                                |
| G2    | Export sales                                                     | Sales with category `export` (free on board value)                                                                              |
| G3    | Other GST-free sales                                             | Sales with category `gst-free`                                                                                                  |
| G4    | Input taxed sales                                                | Sales with category `input-taxed`                                                                                               |
| G5    |                                                                  | G2 + G3 + G4                                                                                                                    |
| G6    | Total sales subject to GST                                       | G1 − G5                                                                                                                         |
| G7    | Adjustments                                                      | `increasingAdjustments`                                                                                                         |
| G8    | Total sales subject to GST after adjustments                     | G6 + G7                                                                                                                         |
| G9    | GST on sales                                                     | G8 ÷ 11, rounded to the cent                                                                                                    |
| G10   | Capital purchases                                                | Purchases with `capital: true`                                                                                                  |
| G11   | Non-capital purchases                                            | Every other purchase                                                                                                            |
| G12   |                                                                  | G10 + G11                                                                                                                       |
| G13   | Purchases for making input taxed sales                           | Sum of `inputTaxedPortion`                                                                                                      |
| G14   | Purchases without GST in the price                               | Purchases whose category is not `taxable`                                                                                       |
| G15   | Estimated purchases for private use or not income tax deductible | Sum of `privatePortion`                                                                                                         |
| G16   |                                                                  | G13 + G14 + G15                                                                                                                 |
| G17   | Total purchases subject to GST                                   | G12 − G16                                                                                                                       |
| G18   | Adjustments                                                      | `decreasingAdjustments`                                                                                                         |
| G19   | Total purchases subject to GST after adjustments                 | G17 + G18                                                                                                                       |
| G20   | GST on purchases                                                 | G19 ÷ 11, rounded to the cent                                                                                                   |
| 1A    | GST on sales                                                     | Accounts method: GST recorded on sales, plus 1/11 of G7. Worksheet method: G9                                                   |
| 1B    | GST on purchases                                                 | Accounts method: GST recorded on purchases less the GST on the portions at G13 and G15, plus 1/11 of G18. Worksheet method: G20 |

Only G1, G2, G3, G10, G11, 1A and 1B go on the form (in `summary.bas`). The rest are worksheet labels you keep with your records (in `summary.worksheet`).

### Options

```ts
basSummary(transactions, {
  method: "accounts", // or "worksheet"
  includeGst: true, // G1, G10 and G11 on the form include GST
  increasingAdjustments: 0, // G7, GST-inclusive cents
  decreasingAdjustments: 0, // G18, GST-inclusive cents
});
```

- `method: "accounts"` (the default) reports the GST actually on your invoices at 1A and 1B. `method: "worksheet"` uses the calculation worksheet (G9 and G20), which divides totals by eleven. The two differ only by rounding when your figures are right.
- `includeGst: false` reports G1, G10 and G11 without GST. Only the accounts method allows that; tick "No" in the "Does the amount at G1 include GST?" box. The worksheet labels always include GST.
- Annual and simpler BAS reporters may not need every label. Leave out the ones your statement doesn't ask for.

## Supplier GST checks

A GST credit needs a supplier who is registered for GST, and a valid tax invoice for purchases over $82.50. `checkSupplierGst` checks both, given any object with an `isRegisteredForGst` method:

```ts
import { checkSupplierGst, type GstRegistry } from "@nexustech/au-tax";

// The @nexustech/au-business ABR client has this method. So can a stub in your tests.
const registry: GstRegistry = {
  async isRegisteredForGst(abn, opts) {
    return abn === "51824753556";
  },
};

const check = await checkSupplierGst(registry, "51824753556", {
  asAt: new Date("2026-11-27"), // the purchase date
  gstCharged: 1500,
  total: 16_500,
  hasTaxInvoice: true,
});
// { abn: "51824753556", registered: true, claimable: true, claimableGst: 1500, warnings: [] }
```

Warnings have a `code` and a `message`:

| Code                                   | Meaning                                                                                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| `gst-charged-by-unregistered-supplier` | The supplier charged GST but wasn't registered on that date. Not claimable.               |
| `tax-invoice-needed`                   | Over $82.50 (or no total given) and no tax invoice yet. Not claimable until you have one. |
| `no-gst-charged`                       | The supplier is registered but charged no GST. Nothing to claim.                          |
| `gst-exceeds-one-eleventh`             | The GST is more than one eleventh of the total. A cent or two can be rounding.            |

The check is advisory. It doesn't know whether the purchase is for your business, relates to input-taxed sales, or is private. Errors from the registry are passed through.

## Tax file numbers

```ts
import { formatTfn, isValidTfn, maskTfn, normaliseTfn } from "@nexustech/au-tax";

isValidTfn("123 456 782"); // true
isValidTfn("123 456 789"); // false
normaliseTfn("123-456-782"); // "123456782"
formatTfn("123456782"); // "123 456 782"
maskTfn("123456782"); // "*** *** 782"
```

- `isValidTfn` checks the length and the check digit: multiply the nine digits by 1, 4, 3, 7, 5, 8, 6, 9 and 10, add them up, and the sum must divide by 11. All zeros is rejected. A pass means the number is well formed, not that it belongs to anyone.
- `normaliseTfn` strips spaces, hyphens and dots, and returns `null` unless 8 or 9 digits are left.
- `formatTfn` throws a `TypeError` for an invalid TFN.
- `maskTfn` shows the last three digits only, and masks anything malformed completely.
- Older TFNs have 8 digits. They're rejected unless you pass `{ allowEightDigit: true }`, which checks them with the first eight weights. The ATO doesn't publish the algorithm, and no official source confirms the 8-digit weights, so treat 8-digit results as a hint.
- Payroll TFN exemption codes such as `111 111 111` are not TFNs and are out of scope.

### Handle TFNs with care

TFNs are regulated by the [Privacy (Tax File Number) Rule 2015](https://www.legislation.gov.au/F2015L00249/latest/text):

- Collect a TFN only when a tax, superannuation or personal assistance law authorises you to.
- Don't log them. [`@nexustech/logger`](https://github.com/nexustech-au/logger) redacts `tfn` keys, but don't rely on that alone.
- Mask them for display with `maskTfn`, store them protected, and destroy them when you no longer need them.

## Out of scope

This package does GST arithmetic and TFN checks. It deliberately doesn't do:

- payroll, or PAYG withholding
- superannuation
- payroll tax
- no-ABN withholding
- income tax

They are full of thresholds, tables and exceptions that change every year, and mistakes are costly. Use the ATO's own [calculators and tools](https://www.ato.gov.au/calculators-and-tools), or payroll software, or ask a registered tax agent.

## Sources

Checked on 12 December 2026.

- Rounding, tax invoice contents, the $82.50 and $1,000 thresholds, and 28 days: ATO, [Tax invoices](https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/tax-invoices), particularly "When and how to issue tax invoices" and "What your invoice needs to include".
- Receipts at $82.50 or less, and registered suppliers: ATO, [When you can claim a GST credit](https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/claiming-gst-credits/when-you-can-claim-a-gst-credit).
- BAS labels, whole dollars and no negative figures: ATO, [Complete your BAS](https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/completing-your-bas-for-gst/complete-your-bas), with [Step 1: Sales](https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/completing-your-bas-for-gst/complete-your-bas/step-1-sales) and [Step 3: Purchases](https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/completing-your-bas-for-gst/complete-your-bas/step-3-purchases).
- G1 to G20 and their formulas: ATO, GST calculation worksheet for BAS, and _GST: completing your activity statement_ (NAT 7392).
- TFNs: OAIC, [Tax file numbers](https://www.oaic.gov.au/privacy/privacy-legislation/the-privacy-act/tax-file-numbers). The check digit weights are not published by the ATO; they're the widely used ones in [python-stdnum](https://arthurdejong.org/python-stdnum/doc/stdnum.au.tfn) and elsewhere.

## Development

This package lives in the [nexustech-au/utilities](https://github.com/nexustech-au/utilities) monorepo and is developed with [Bun](https://bun.sh).

```sh
bun install
bunx biome check packages/au-tax
bun test --coverage packages/au-tax
cd packages/au-tax && bunx tsc --noEmit && bun run build
```

## Licence

Apache 2.0. See [LICENSE](../../LICENSE).
