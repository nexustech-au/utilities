import { describe, expect, test } from "bun:test";
import {
  assertIsoDate,
  gstRegisteredOn,
  normaliseAbrRecord,
  normaliseNzbnRecord,
  statusOn,
} from "../src/index";
import { fixture } from "./helpers";

const record = (statuses: string, gst = "") =>
  normaliseAbrRecord(`<ABRPayloadSearchResults><response>
    <dateTimeRetrieved>2026-12-12T10:19:14+11:00</dateTimeRetrieved>
    <businessEntity202001>
      <ABN><identifierValue>51824753556</identifierValue><isCurrentIndicator>Y</isCurrentIndicator></ABN>
      ${statuses}${gst}
      <mainName><organisationName>EXAMPLE</organisationName></mainName>
    </businessEntity202001></response></ABRPayloadSearchResults>`);

const period = (tag: string, code: string | null, from: string, to: string) =>
  `<${tag}>${code === null ? "" : `<entityStatusCode>${code}</entityStatusCode>`}<effectiveFrom>${from}</effectiveFrom><effectiveTo>${to}</effectiveTo></${tag}>`;

// Active 2015-03-17 to 2020-06-30, Cancelled to 2021-01-10, Active again since.
const REACTIVATED = record(
  period("entityStatus", "Active", "2021-01-10", "0001-01-01") +
    period("entityStatus", "Cancelled", "2020-06-30", "2021-01-10") +
    period("entityStatus", "Active", "2015-03-17", "2020-06-30"),
  period("goodsAndServicesTax", null, "2015-04-01", "2020-06-30") +
    period("goodsAndServicesTax", null, "2022-07-01", "0001-01-01"),
);

describe("gstRegisteredOn", () => {
  test("covers each period, both ends inclusive", () => {
    expect(gstRegisteredOn(REACTIVATED, "2015-03-31")).toBe(false);
    expect(gstRegisteredOn(REACTIVATED, "2015-04-01")).toBe(true);
    expect(gstRegisteredOn(REACTIVATED, "2020-06-30")).toBe(true);
    expect(gstRegisteredOn(REACTIVATED, "2020-07-01")).toBe(false);
    expect(gstRegisteredOn(REACTIVATED, "2022-06-30")).toBe(false);
    expect(gstRegisteredOn(REACTIVATED, "2022-07-01")).toBe(true);
    expect(gstRegisteredOn(REACTIVATED, "2099-12-31")).toBe(true);
  });

  test("works on an NZBN record", () => {
    const nz = normaliseNzbnRecord({
      nzbn: "9429000000017",
      gstNumbers: [{ gstNumber: "49091850", startDate: "2019-04-15" }],
    });
    expect(gstRegisteredOn(nz, "2019-04-14")).toBe(false);
    expect(gstRegisteredOn(nz, "2019-04-15")).toBe(true);
  });

  test("works on a captured record", async () => {
    const ato = normaliseAbrRecord(await fixture("abr/xml-abn-v202001-ato.xml"));
    expect(gstRegisteredOn(ato, "2026-12-16")).toBe(true);
  });
});

describe("statusOn", () => {
  test("picks the period covering the day", () => {
    expect(statusOn(REACTIVATED, "2019-01-31")).toEqual({
      status: "Active",
      from: "2015-03-17",
      to: "2020-06-30",
      active: true,
    });
    expect(statusOn(REACTIVATED, "2020-12-31")?.active).toBe(false);
    expect(statusOn(REACTIVATED, "2020-12-31")?.status).toBe("Cancelled");
    expect(statusOn(REACTIVATED, "2026-12-16")?.active).toBe(true);
  });

  test("when two periods meet on a day, the later one wins", () => {
    expect(statusOn(REACTIVATED, "2020-06-30")?.status).toBe("Cancelled");
    expect(statusOn(REACTIVATED, "2021-01-10")?.status).toBe("Active");
  });

  test("returns null before the ABN existed (unknown, not inactive)", () => {
    expect(statusOn(REACTIVATED, "2015-03-16")).toBeNull();
    expect(statusOn(record(""), "2026-12-16")).toBeNull();
  });

  test("reads NZBN statuses with isActiveNzbnStatus", () => {
    const nz = normaliseNzbnRecord({
      nzbn: "9429000000017",
      entityStatusDescription: "Registered",
      entityStatuses: [
        { entityStatusDescription: "Registered", startDate: "2010-01-15", endDate: "2024-03-15" },
        { entityStatusDescription: "InLiquidation", startDate: "2024-03-15" },
      ],
    });
    expect(statusOn(nz, "2020-01-15")?.active).toBe(true);
    expect(statusOn(nz, "2025-01-15")).toEqual({
      status: "InLiquidation",
      from: "2024-03-15",
      to: null,
      active: true,
    });
  });
});

describe("assertIsoDate", () => {
  test("accepts real calendar dates", () => {
    expect(() => assertIsoDate("2024-02-29")).not.toThrow();
  });

  test.each(["2023-02-29", "2026-13-01", "2026-1-5", "2026-12-16T00:00:00Z", "16/12/2026", ""])(
    "refuses %p",
    (day) => {
      expect(() => gstRegisteredOn(REACTIVATED, day)).toThrow(TypeError);
      expect(() => statusOn(REACTIVATED, day)).toThrow(TypeError);
    },
  );

  test("refuses a Date", () => {
    expect(() => assertIsoDate(new Date() as unknown as string)).toThrow(TypeError);
  });
});
