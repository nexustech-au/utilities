import { assertCents } from "./money";

/**
 * At or below this GST-inclusive price ($82.50) a buyer can claim a GST credit with a
 * receipt or cash register docket, and a seller does not have to issue a tax invoice on
 * request.
 */
export const LOW_VALUE_PURCHASE_CENTS = 8250;

/** From this GST-inclusive price ($1,000) a tax invoice must also show the buyer's identity or ABN. */
export const BUYER_DETAILS_THRESHOLD_CENTS = 100_000;

/** Days a seller has to issue a tax invoice after the buyer asks for one. */
export const TAX_INVOICE_DAYS = 28;

export interface TaxInvoiceRules {
  /** The seller must issue a tax invoice within 28 days if the buyer asks for one. */
  readonly mustIssueOnRequest: boolean;
  /** The buyer needs a tax invoice (not just a receipt) to claim the GST credit. */
  readonly buyerNeedsTaxInvoice: boolean;
  /** The tax invoice must show the buyer's identity or ABN. */
  readonly buyerIdentityOrAbnRequired: boolean;
}

/**
 * What the ATO's tax invoice rules ask for, given a sale's GST-inclusive total in cents.
 * Only applies to taxable sales by a GST-registered seller.
 *
 * ```ts
 * taxInvoiceRules(150_000);
 * // { mustIssueOnRequest: true, buyerNeedsTaxInvoice: true, buyerIdentityOrAbnRequired: true }
 * ```
 */
export function taxInvoiceRules(totalCents: number): TaxInvoiceRules {
  const total = assertCents(totalCents, "totalCents");
  const aboveLowValue = total > LOW_VALUE_PURCHASE_CENTS;
  return {
    mustIssueOnRequest: aboveLowValue,
    buyerNeedsTaxInvoice: aboveLowValue,
    buyerIdentityOrAbnRequired: total >= BUYER_DETAILS_THRESHOLD_CENTS,
  };
}
