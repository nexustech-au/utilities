import { describe, expect, test } from "bun:test";
import {
  BUYER_DETAILS_THRESHOLD_CENTS,
  checkSupplierGst,
  type GstRegistry,
  LOW_VALUE_PURCHASE_CENTS,
  TAX_INVOICE_DAYS,
  taxInvoiceRules,
} from "../src";

/** A fake registry: one ABN registered from 1 July 2025. */
function fakeRegistry() {
  const calls: { abn: string; asAt?: Date }[] = [];
  const registry: GstRegistry = {
    async isRegisteredForGst(abn, opts) {
      calls.push({ abn, ...(opts?.asAt ? { asAt: opts.asAt } : {}) });
      if (abn !== "51824753556") return false;
      const asAt = opts?.asAt ?? new Date("2026-12-12");
      return asAt >= new Date("2025-07-01");
    },
  };
  return { registry, calls };
}

const codes = (check: { warnings: readonly { code: string }[] }) =>
  check.warnings.map((warning) => warning.code);

describe("checkSupplierGst", () => {
  test("claimable from a registered supplier with a tax invoice", async () => {
    const { registry, calls } = fakeRegistry();
    const asAt = new Date("2026-11-27");
    const check = await checkSupplierGst(registry, "51824753556", {
      asAt,
      gstCharged: 1500,
      total: 16_500,
      hasTaxInvoice: true,
    });
    expect(check).toEqual({
      abn: "51824753556",
      registered: true,
      claimable: true,
      claimableGst: 1500,
      warnings: [],
    });
    expect(calls).toEqual([{ abn: "51824753556", asAt }]);
  });

  test("warns when an unregistered supplier charged GST", async () => {
    const { registry } = fakeRegistry();
    const check = await checkSupplierGst(registry, "51824753556", {
      asAt: new Date("2024-03-28"),
      gstCharged: 1000,
      total: 11_000,
      hasTaxInvoice: true,
    });
    expect(check.registered).toBe(false);
    expect(check.claimable).toBe(false);
    expect(check.claimableGst).toBe(0);
    expect(codes(check)).toEqual(["gst-charged-by-unregistered-supplier"]);
  });

  test("needs a tax invoice over $82.50", async () => {
    const { registry } = fakeRegistry();
    const over = await checkSupplierGst(registry, "51824753556", {
      gstCharged: 900,
      total: 9900,
    });
    expect(over.claimable).toBe(false);
    expect(codes(over)).toEqual(["tax-invoice-needed"]);
    const noTotal = await checkSupplierGst(registry, "51824753556", { gstCharged: 900 });
    expect(codes(noTotal)).toEqual(["tax-invoice-needed"]);
  });

  test("accepts a receipt at $82.50 or less", async () => {
    const { registry, calls } = fakeRegistry();
    const check = await checkSupplierGst(registry, "51824753556", {
      gstCharged: 750,
      total: LOW_VALUE_PURCHASE_CENTS,
    });
    expect(check.claimable).toBe(true);
    expect(check.claimableGst).toBe(750);
    expect(calls).toEqual([{ abn: "51824753556" }]);
  });

  test("notes when a registered supplier charged no GST", async () => {
    const { registry } = fakeRegistry();
    const check = await checkSupplierGst(registry, "51824753556");
    expect(check.claimable).toBe(false);
    expect(codes(check)).toEqual(["no-gst-charged"]);
  });

  test("nothing to say about an unregistered supplier who charged no GST", async () => {
    const { registry } = fakeRegistry();
    const check = await checkSupplierGst(registry, "11111111111", { total: 5000 });
    expect(check).toMatchObject({ registered: false, claimable: false, warnings: [] });
  });

  test("warns when the GST is more than one eleventh", async () => {
    const { registry } = fakeRegistry();
    const check = await checkSupplierGst(registry, "51824753556", {
      gstCharged: 2000,
      total: 11_000,
      hasTaxInvoice: true,
    });
    expect(codes(check)).toEqual(["gst-exceeds-one-eleventh"]);
    expect(check.claimable).toBe(true);
  });

  test("passes registry errors through", async () => {
    const registry: GstRegistry = {
      isRegisteredForGst: async () => {
        throw new Error("ABR unavailable");
      },
    };
    await expect(checkSupplierGst(registry, "51824753556")).rejects.toThrow("ABR unavailable");
  });

  test("rejects bad amounts", async () => {
    const { registry } = fakeRegistry();
    await expect(checkSupplierGst(registry, "51824753556", { gstCharged: -1 })).rejects.toThrow(
      "gstCharged",
    );
    await expect(checkSupplierGst(registry, "51824753556", { total: 1.5 })).rejects.toThrow(
      "total",
    );
  });
});

describe("taxInvoiceRules", () => {
  test("follows the $82.50 and $1,000 thresholds", () => {
    expect(taxInvoiceRules(8250)).toEqual({
      mustIssueOnRequest: false,
      buyerNeedsTaxInvoice: false,
      buyerIdentityOrAbnRequired: false,
    });
    expect(taxInvoiceRules(8251)).toEqual({
      mustIssueOnRequest: true,
      buyerNeedsTaxInvoice: true,
      buyerIdentityOrAbnRequired: false,
    });
    expect(taxInvoiceRules(99_999).buyerIdentityOrAbnRequired).toBe(false);
    expect(taxInvoiceRules(BUYER_DETAILS_THRESHOLD_CENTS).buyerIdentityOrAbnRequired).toBe(true);
    expect(TAX_INVOICE_DAYS).toBe(28);
  });

  test("rejects amounts that are not whole cents", () => {
    expect(() => taxInvoiceRules(82.5)).toThrow("totalCents");
  });
});
