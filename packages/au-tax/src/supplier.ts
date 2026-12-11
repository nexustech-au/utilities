import { fromInclusive } from "./gst";
import { assertNonNegativeCents } from "./money";
import { LOW_VALUE_PURCHASE_CENTS } from "./tax-invoice";

/**
 * Anything that can say whether an ABN was registered for GST on a date. The
 * `@nexustech/business-id` ABR client fits; so does a stub in your tests.
 */
export interface GstRegistry {
  isRegisteredForGst(abn: string, opts?: { asAt?: Date }): Promise<boolean>;
}

export interface SupplierPurchase {
  /** The date of the purchase. Registration is checked as at this date. */
  readonly asAt?: Date;
  /** The GST shown on the supplier's invoice or receipt, in cents. Defaults to 0. */
  readonly gstCharged?: number;
  /** The GST-inclusive price, in cents. Used for the $82.50 tax invoice threshold. */
  readonly total?: number;
  /** Whether you hold a valid tax invoice for the purchase. */
  readonly hasTaxInvoice?: boolean;
}

export type SupplierWarningCode =
  | "gst-charged-by-unregistered-supplier"
  | "tax-invoice-needed"
  | "no-gst-charged"
  | "gst-exceeds-one-eleventh";

export interface SupplierWarning {
  readonly code: SupplierWarningCode;
  readonly message: string;
}

export interface SupplierGstCheck {
  readonly abn: string;
  /** Whether the registry says the supplier was registered for GST at `asAt`. */
  readonly registered: boolean;
  /** Whether the GST charged looks claimable as a credit, on what you have told us. */
  readonly claimable: boolean;
  /** The GST you could claim, in cents: `gstCharged` when claimable, otherwise 0. */
  readonly claimableGst: number;
  readonly warnings: readonly SupplierWarning[];
}

/**
 * Checks a supplier's GST registration and whether the GST on a purchase looks claimable.
 * Advisory only: it does not know whether the purchase is for your business, whether it
 * relates to input-taxed sales, or anything else that affects a credit.
 *
 * Errors from the registry (network, bad ABN) are passed through, not swallowed.
 *
 * ```ts
 * const check = await checkSupplierGst(abr, "51824753556", {
 *   asAt: new Date("2026-11-27"),
 *   gstCharged: 1500,
 *   total: 16500,
 *   hasTaxInvoice: true,
 * });
 * ```
 */
export async function checkSupplierGst(
  registry: GstRegistry,
  abn: string,
  purchase: SupplierPurchase = {},
): Promise<SupplierGstCheck> {
  const gstCharged = assertNonNegativeCents(purchase.gstCharged ?? 0, "gstCharged");
  const total =
    purchase.total === undefined ? undefined : assertNonNegativeCents(purchase.total, "total");
  const registered = await registry.isRegisteredForGst(
    abn,
    purchase.asAt === undefined ? undefined : { asAt: purchase.asAt },
  );
  const warnings: SupplierWarning[] = [];
  let claimable = registered && gstCharged > 0;

  if (!registered && gstCharged > 0) {
    warnings.push({
      code: "gst-charged-by-unregistered-supplier",
      message:
        "The supplier charged GST but was not registered for GST on that date. You cannot claim it as a credit. Ask the supplier to correct the invoice.",
    });
  }
  if (registered && gstCharged === 0) {
    warnings.push({
      code: "no-gst-charged",
      message: "The supplier is registered for GST but charged none. There is no credit to claim.",
    });
  }
  if (total !== undefined && gstCharged > fromInclusive(total).gst) {
    warnings.push({
      code: "gst-exceeds-one-eleventh",
      message:
        "The GST charged is more than one eleventh of the total. Rounding each line can explain a cent or two; check anything larger with the supplier.",
    });
  }
  // Without a total, assume the purchase is over $82.50 and needs a tax invoice.
  const needsTaxInvoice = total === undefined || total > LOW_VALUE_PURCHASE_CENTS;
  if (claimable && needsTaxInvoice && purchase.hasTaxInvoice !== true) {
    claimable = false;
    warnings.push({
      code: "tax-invoice-needed",
      message:
        "Purchases over $82.50 including GST need a valid tax invoice before you can claim the credit.",
    });
  }

  return { abn, registered, claimable, claimableGst: claimable ? gstCharged : 0, warnings };
}
