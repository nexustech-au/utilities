/** A period with ISO dates ("2000-07-01"). `null` means open-ended or unknown. */
export interface Period {
  from: string | null;
  to: string | null;
}

/** A name that applied for a period. */
export interface NamedPeriod extends Period {
  name: string;
  /** True when the name has no end date. */
  current: boolean;
}

/** A status that applied for a period. */
export interface StatusPeriod extends Period {
  status: string;
}

/** A GST registration period. NZ periods also carry the GST number. */
export interface GstPeriod extends Period {
  number?: string;
}

/** GST registration, worked out from the periods on the record. */
export interface GstStatus {
  /** Registered on the day the record was retrieved. Use `isRegisteredForGst` for other days. */
  registered: boolean;
  /** Start of the current (or latest) period. */
  from: string | null;
  /** End of the current (or latest) period; `null` while it's open. */
  to: string | null;
  history: GstPeriod[];
}

/** Where the business is, as far as the register says publicly. */
export interface BusinessLocation {
  country: string;
  /** State or territory code for Australia ("VIC"); `null` for New Zealand. */
  region: string | null;
  postcode: string | null;
}

/** The fields an ABN record and an NZBN record share. */
export interface BusinessRecordBase {
  /** Which register the record came from. */
  scheme: "abn" | "nzbn";
  /** The ABN or NZBN, digits only. */
  id: string;
  /** The current legal or entity name. */
  name: string;
  /** The register's status text, such as "Active", "Cancelled" or "Registered". */
  status: string;
  /** When the current status started. */
  statusFrom: string | null;
  /** True while the entity is active (ABR) or not removed or closed (NZBN). */
  active: boolean;
  entityType: { code: string; name: string } | null;
  gst: GstStatus;
  tradingNames: NamedPeriod[];
  /** Registered business names (Australia). Always empty for NZBN records. */
  businessNames: NamedPeriod[];
  /** Earlier legal or entity names. */
  previousNames: NamedPeriod[];
  statusHistory: StatusPeriod[];
  location: BusinessLocation | null;
  /** The Australian Company Number, when the register has one. */
  acn: string | null;
  /** When the register produced the data, as an ISO date-time. */
  retrievedAt: string;
  /** When the register last changed the record, as an ISO date. */
  lastUpdated: string | null;
  /** The input the record came from, only when asked for. */
  raw?: unknown;
}

/** A deductible gift recipient endorsement, for the entity or one of its funds. */
export interface DgrEndorsement extends Period {
  kind: "entity" | "fund";
  /** The fund name, for fund endorsements. */
  name: string | null;
  /** The item number in the tax law, such as "1". */
  itemNumber: string | null;
  current: boolean;
}

/** An individual's legal name in parts, as the ABR holds it. */
export interface IndividualName {
  given: string | null;
  /** Other given (middle) names, space separated. */
  otherGiven: string | null;
  family: string | null;
}

/** A normalised Australian Business Register record. */
export interface AbnRecord extends BusinessRecordBase {
  scheme: "abn";
  abn: string;
  /**
   * True when the ABR withholds the entity's details (ABN Lookup "suppressed").
   * The record then has the ABN, its status and GST, but no names and no
   * entity type, so `name` is "". The ABR has no flag for this: it is a record
   * with no main or legal name.
   */
  suppressed: boolean;
  /**
   * For an individual (sole trader), the current legal name in parts. `name`
   * still holds the ABR's display form, "FAMILY, GIVEN OTHER". `null` for
   * other entities, suppressed records and the JSON service.
   */
  individualName: IndividualName | null;
  /** Earlier ABNs this one replaced. */
  replacedAbns: string[];
  dgr: DgrEndorsement[];
  /** ACNC charity registration, when the ABR reports one. */
  acncRegistration: StatusPeriod | null;
}

/** A normalised New Zealand Business Number register record. */
export interface NzbnRecord extends BusinessRecordBase {
  scheme: "nzbn";
  nzbn: string;
  /** The ABN of an Australian-domiciled company, when the register shows it. */
  abn: string | null;
  /** The source register's own number, such as the company number. */
  sourceRegisterId: string | null;
  sourceRegister: string | null;
  registrationDate: string | null;
  /** GST numbers the business shares on the register (they are IRD numbers). */
  gstNumbers: string[];
}

/** One result of a name search, on either register. */
export interface BusinessSearchResult {
  scheme: "abn" | "nzbn";
  id: string;
  name: string;
  /** Which name matched, such as "main", "trading", "business", "legal" or "entity". */
  nameType: string;
  status: string | null;
  active: boolean | null;
  /** ABR's match score, 0 to 100. */
  score: number | null;
  location: BusinessLocation | null;
}

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------

/**
 * Turn a register date into an ISO date ("2000-07-01"), or `null`.
 * "0001-01-01" (the ABR's "no date"), empty strings and anything unreadable become `null`.
 * Date-times keep their calendar date as written, without converting the time zone.
 */
export function toIsoDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (match === null) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  return iso === "0001-01-01" ? null : iso;
}

/**
 * Turn a register date-time into an ISO date-time in UTC, or `null`.
 * Copes with .NET's seven fractional digits ("2026-12-12T10:19:18.6361083+11:00").
 */
export function toIsoDateTime(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const trimmed = value.trim().replace(/(\.\d{3})\d+/, "$1");
  const time = Date.parse(trimmed);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** The calendar date of `when` in a time zone, as "YYYY-MM-DD". */
export function dateInZone(when: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(when);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** True when the ISO date `day` falls within the period (both ends inclusive). */
export function periodCovers(period: Period, day: string): boolean {
  return (period.from === null || period.from <= day) && (period.to === null || day <= period.to);
}

/**
 * Pick the current period: the latest-starting one with no end date, else the
 * latest-starting one overall.
 */
export function pickCurrent<T extends Period>(periods: readonly T[]): T | null {
  const byStart = [...periods].sort((a, b) => (b.from ?? "").localeCompare(a.from ?? ""));
  return byStart.find((period) => period.to === null) ?? byStart[0] ?? null;
}

/** Work out GST registration on `day` from a list of periods. */
export function gstStatus(history: GstPeriod[], day: string): GstStatus {
  const current = pickCurrent(history);
  return {
    registered: history.some((period) => periodCovers(period, day)),
    from: current?.from ?? null,
    to: current?.to ?? null,
    history,
  };
}
