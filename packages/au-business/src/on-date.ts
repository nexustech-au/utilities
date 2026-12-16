import { isActiveNzbnStatus } from "./nzbn";
import { type BusinessRecordBase, periodCovers, type StatusPeriod } from "./record";

/**
 * Throw unless `day` is an ISO calendar date ("2026-03-08") that exists.
 * Dates are strings on purpose: a `Date` is an instant, and turning it into a
 * day depends on a time zone.
 */
export function assertIsoDate(day: string): void {
  const match = typeof day === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  if (match !== null) {
    const parsed = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    if (parsed.toISOString().slice(0, 10) === day) return;
  }
  throw new TypeError(`Expected an ISO date such as "2026-03-08", got ${JSON.stringify(day)}`);
}

/**
 * Was the business registered for GST on `day` (an ISO date), according to a
 * record already in hand? Pure: no network and no clock.
 *
 * The answer is only as complete as the record. ABR records looked up without
 * `history: true` carry only the current GST period, so for any day other
 * than the one the record was retrieved, look the ABN up with history.
 */
export function gstRegisteredOn(record: Pick<BusinessRecordBase, "gst">, day: string): boolean {
  assertIsoDate(day);
  return record.gst.history.some((period) => periodCovers(period, day));
}

/** The status that applied on a day, from {@link statusOn}. */
export interface StatusOnDay extends StatusPeriod {
  /** True when that status means the ABN or NZBN was active. */
  active: boolean;
}

/**
 * The register status that applied on `day` (an ISO date), and whether it
 * counts as active. Pure: no network and no clock. ABR status "Active" is
 * active; NZBN statuses follow {@link isActiveNzbnStatus}.
 *
 * Returns `null` when no status period covers the day: before the ABN or NZBN
 * existed, or when the record has no history for that day (look the ABN up
 * with `history: true`). Treat `null` as "unknown", not "inactive". When two
 * periods meet on the day, the one that starts later wins.
 */
export function statusOn(
  record: Pick<BusinessRecordBase, "scheme" | "statusHistory">,
  day: string,
): StatusOnDay | null {
  assertIsoDate(day);
  const covering = record.statusHistory
    .filter((period) => periodCovers(period, day))
    .sort((a, b) => (b.from ?? "").localeCompare(a.from ?? ""))[0];
  if (covering === undefined) return null;
  const active =
    record.scheme === "abn"
      ? covering.status.trim().toLowerCase() === "active"
      : isActiveNzbnStatus(covering.status);
  return { ...covering, active };
}
