import type Keyv from "keyv";
import { type CacheOption, cacheGet, cacheSet, resolveCache } from "./cache";
import { NzbnError, type RegisterErrorCode } from "./errors";
import { isValidNzbn, normaliseNzbn } from "./gs1";
import { codeForStatus, defaultFetch, type FetchLike, fetchText, retryAfterMs } from "./http";
import {
  type BusinessLocation,
  type BusinessSearchResult,
  dateInZone,
  type GstPeriod,
  gstStatus,
  type NamedPeriod,
  type NzbnRecord,
  periodCovers,
  pickCurrent,
  type StatusPeriod,
  toIsoDate,
  toIsoDateTime,
} from "./record";

/** New Zealand's time zone, used to decide what "today" is for GST checks. */
export const NZ_TIME_ZONE = "Pacific/Auckland";

/** NZBN API v5 base URLs. */
export const NZBN_BASE_URLS = {
  production: "https://api.business.govt.nz/gateway/nzbn/v5",
  sandbox: "https://api.business.govt.nz/sandbox/nzbn/v5",
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

type Loose = Record<string, unknown>;

function isObject(value: unknown): value is Loose {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function list(value: unknown): Loose[] {
  if (Array.isArray(value)) return value.filter(isObject);
  return isObject(value) ? [value] : [];
}

/**
 * True when the status means the entity still exists. The register's status
 * names include Registered, VoluntaryAdministration, InReceivership,
 * InLiquidation, InStatutoryAdministration, Inactive and RemovedClosed.
 */
export function isActiveNzbnStatus(status: string): boolean {
  if (status === "") return false;
  return !/removed|closed|inactive|struck|deregistered|cancel|amalgamated/i.test(status);
}

/** Address types, most useful first, for picking the location. */
const ADDRESS_PREFERENCE = ["REGISTERED", "OFFICE", "SERVICE", "DELIVERY", "POSTAL", "INVOICE"];

function addressLocation(entity: Loose): BusinessLocation | null {
  const addresses = isObject(entity.addresses)
    ? list(entity.addresses.addressList)
    : list(entity.addresses);
  const current = addresses.filter((address) => toIsoDate(text(address.endDate)) === null);
  const rank = (address: Loose) => {
    const index = ADDRESS_PREFERENCE.indexOf(text(address.addressType) ?? "");
    return index === -1 ? ADDRESS_PREFERENCE.length : index;
  };
  const best = [...current].sort((a, b) => rank(a) - rank(b))[0];
  if (best === undefined) return null;
  return {
    country: text(best.countryCode) ?? "NZ",
    region: null,
    postcode: text(best.postCode),
  };
}

/** Options for {@link normaliseNzbnRecord}. */
export interface NormaliseNzbnOptions {
  /** When the data was retrieved. Default now. */
  retrievedAt?: Date | string;
  /** Keep the input on the record as `raw`. Default false. */
  includeRaw?: boolean;
}

/**
 * Normalise an NZBN API v5 entity (`GET /entities/{nzbn}`, the `FullEntity`
 * schema) into one {@link NzbnRecord} shape. Accepts the object or its JSON
 * text. Throws an {@link NzbnError} when there is no NZBN in it.
 */
export function normaliseNzbnRecord(
  input: unknown,
  options: NormaliseNzbnOptions = {},
): NzbnRecord {
  let entity: unknown = input;
  if (typeof input === "string") {
    try {
      entity = JSON.parse(input);
    } catch (error) {
      throw new NzbnError("unavailable", "NZBN returned JSON that could not be read", {
        cause: error,
      });
    }
  }
  if (!isObject(entity)) throw new NzbnError("unavailable", "NZBN response is not an object");
  const nzbn = normaliseNzbn(text(entity.nzbn) ?? "");
  if (nzbn === null) {
    const description = text(entity.errorDescription);
    if (description !== null) {
      throw new NzbnError("unavailable", `NZBN: ${description}`, {
        detail: text(entity.errorCode) ?? description,
      });
    }
    throw new NzbnError("unavailable", "NZBN record has no NZBN");
  }

  const retrievedAt =
    options.retrievedAt instanceof Date
      ? options.retrievedAt.toISOString()
      : (toIsoDateTime(options.retrievedAt) ?? new Date().toISOString());

  const status = text(entity.entityStatusDescription) ?? text(entity.entityStatusCode) ?? "";
  const tradingNames: NamedPeriod[] = list(entity.tradingNames).flatMap((value) => {
    const name = text(value.name);
    if (name === null) return [];
    const to = toIsoDate(text(value.endDate));
    return [{ name, from: toIsoDate(text(value.startDate)), to, current: to === null }];
  });
  const gstNumbers: string[] = [];
  const gstHistory: GstPeriod[] = list(entity.gstNumbers).flatMap((value) => {
    const number = text(value.gstNumber);
    if (number === null) return [];
    gstNumbers.push(number);
    return [{ number, from: toIsoDate(text(value.startDate)), to: null }];
  });

  // History endpoints, when the caller merged them in.
  const previousNames: NamedPeriod[] = list(entity.entityNames).flatMap((value) => {
    const name = text(value.entityName);
    const to = toIsoDate(text(value.endDate));
    if (name === null || to === null) return [];
    return [{ name, from: toIsoDate(text(value.startDate)), to, current: false }];
  });
  const statusHistory: StatusPeriod[] = list(entity.entityStatuses).flatMap((value) => {
    const name = text(value.entityStatusDescription) ?? text(value.entityStatusCode);
    if (name === null) return [];
    return [
      { status: name, from: toIsoDate(text(value.startDate)), to: toIsoDate(text(value.endDate)) },
    ];
  });
  const registrationDate = toIsoDate(text(entity.registrationDate));
  const currentStatus = pickCurrent(statusHistory);

  const typeCode = text(entity.entityTypeCode);
  const companyDetails = isObject(entity["company-details"]) ? entity["company-details"] : {};
  const record: NzbnRecord = {
    scheme: "nzbn",
    id: nzbn,
    nzbn,
    name: text(entity.entityName) ?? "",
    status,
    statusFrom: currentStatus?.from ?? null,
    active: isActiveNzbnStatus(status),
    entityType:
      typeCode === null
        ? null
        : { code: typeCode, name: text(entity.entityTypeDescription) ?? typeCode },
    gst: gstStatus(gstHistory, dateInZone(new Date(retrievedAt), NZ_TIME_ZONE)),
    tradingNames,
    businessNames: [],
    previousNames,
    statusHistory,
    location: addressLocation(entity),
    acn: text(companyDetails.australianCompanyNumber),
    abn: text(entity.australianBusinessNumber),
    sourceRegister: text(entity.sourceRegister),
    sourceRegisterId:
      text(entity.sourceRegisterUniqueIdentifier) ?? text(entity.sourceRegisterUniqueId),
    registrationDate,
    gstNumbers,
    retrievedAt,
    lastUpdated: toIsoDate(text(entity.lastUpdatedDate)),
  };
  if (options.includeRaw === true) record.raw = input;
  return record;
}

/** The NZBN search response (`GET /entities`), normalised. */
export interface NzbnSearchResults {
  total: number;
  page: number;
  pageSize: number;
  items: BusinessSearchResult[];
}

/** Normalise an NZBN API v5 search response (`SearchEntityResponse`). */
export function normaliseNzbnSearchResults(input: unknown): NzbnSearchResults {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch (error) {
      throw new NzbnError("unavailable", "NZBN returned JSON that could not be read", {
        cause: error,
      });
    }
  }
  if (!isObject(value)) throw new NzbnError("unavailable", "NZBN response is not an object");
  const items = list(value.items).flatMap((item): BusinessSearchResult[] => {
    const nzbn = normaliseNzbn(text(item.nzbn) ?? "");
    if (nzbn === null) return [];
    const status = text(item.entityStatusDescription) ?? text(item.entityStatusCode);
    return [
      {
        scheme: "nzbn",
        id: nzbn,
        name: text(item.entityName) ?? "",
        nameType: "entity",
        status,
        active: status === null ? null : isActiveNzbnStatus(status),
        score: null,
        location: null,
      },
    ];
  });
  const number = (field: unknown, fallback: number) =>
    typeof field === "number" && Number.isFinite(field) ? field : fallback;
  return {
    total: number(value.totalItems, items.length),
    page: number(value.page, 0),
    pageSize: number(value.pageSize, items.length),
    items,
  };
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

/** Options for {@link createNzbnClient}. */
export interface NzbnClientOptions {
  /**
   * Your NZBN API subscription key, sent as `Ocp-Apim-Subscription-Key`.
   * Required unless you give `getAccessToken`.
   */
  subscriptionKey?: string;
  /**
   * Returns an OAuth 2 access token, sent as `Authorization: Bearer`. Use this
   * for two-legged OAuth. Required unless you give `subscriptionKey`.
   */
  getAccessToken?: () => string | Promise<string>;
  /** "production" (default) or "sandbox". */
  environment?: keyof typeof NZBN_BASE_URLS;
  /** Override the base URL. */
  baseUrl?: string;
  /** A Keyv instance, a Keyv storage adapter or a Map-like store. Default: in memory. */
  cache?: CacheOption;
  /** How long to keep a record. Default 90 days. */
  cacheTtlMs?: number;
  /** How long to remember that an NZBN isn't on the register. Default 1 day. */
  notFoundTtlMs?: number;
  fetch?: FetchLike;
  /** Give up on a request after this long. Default 10 seconds. */
  timeoutMs?: number;
  /** Keep the response on each record as `raw` (and in the cache). Default false. */
  includeRaw?: boolean;
}

/** Options for {@link NzbnClient.search}. */
export interface NzbnSearchOptions {
  /** Zero-based page. Default 0. */
  page?: number;
  /** Results per page. Default 10. */
  pageSize?: number;
  /** Status filter, such as "Registered". */
  entityStatus?: string | readonly string[];
  /** Entity type filter, such as "NZCompany". */
  entityType?: string | readonly string[];
  /** Industry classification code filter. */
  industryCode?: string;
}

/** A client for the NZBN register API (v5). */
export interface NzbnClient {
  /** Look up an NZBN. Returns `null` when it isn't on the register. */
  lookup(nzbn: string, options?: { fresh?: boolean }): Promise<NzbnRecord | null>;
  /** Search by name, NZBN or company number. Results are not cached. */
  search(term: string, options?: NzbnSearchOptions): Promise<NzbnSearchResults>;
  /**
   * True when the entity lists a GST number that started on or before `asAt`
   * (default today, New Zealand time). Businesses choose whether to share
   * their GST number on the register, so `false` means "not shown", not
   * "not registered".
   */
  isRegisteredForGst(nzbn: string, options?: { asAt?: Date; fresh?: boolean }): Promise<boolean>;
  readonly cache: Keyv;
}

/** Create an NZBN client. Create one at startup and share it. */
export function createNzbnClient(options: NzbnClientOptions): NzbnClient {
  const subscriptionKey = options?.subscriptionKey?.trim();
  const getAccessToken = options?.getAccessToken;
  if ((subscriptionKey === undefined || subscriptionKey === "") && getAccessToken === undefined) {
    throw new TypeError(
      "createNzbnClient needs a subscription key (options.subscriptionKey) or options.getAccessToken",
    );
  }
  const cache = resolveCache(options.cache, "nzbn");
  const cacheTtlMs = options.cacheTtlMs ?? 90 * DAY_MS;
  const notFoundTtlMs = options.notFoundTtlMs ?? DAY_MS;
  const fetchFn = options.fetch ?? defaultFetch();
  const timeoutMs = options.timeoutMs ?? 10_000;
  const baseUrl = (options.baseUrl ?? NZBN_BASE_URLS[options.environment ?? "production"]).replace(
    /\/+$/,
    "",
  );
  const makeError = (code: RegisterErrorCode, message: string, opts?: object) =>
    new NzbnError(code, message, opts);

  async function call(path: string): Promise<{ status: number; text: string }> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (subscriptionKey !== undefined && subscriptionKey !== "") {
      headers["Ocp-Apim-Subscription-Key"] = subscriptionKey;
    }
    if (getAccessToken !== undefined) {
      headers.Authorization = `Bearer ${await getAccessToken()}`;
    }
    const response = await fetchText(
      fetchFn,
      `${baseUrl}${path}`,
      { method: "GET", headers },
      timeoutMs,
      makeError,
      "NZBN",
    );
    if (response.ok) return response;
    if (response.status === 404) return response;
    let detail: string | undefined;
    try {
      const body = JSON.parse(response.text) as Loose;
      detail = text(body.errorDescription) ?? text(body.message) ?? undefined;
    } catch {
      detail = undefined;
    }
    const code = codeForStatus(response.status);
    throw new NzbnError(code, `NZBN answered HTTP ${response.status}`, {
      status: response.status,
      detail,
      retryAfterMs: code === "rate-limited" ? retryAfterMs(response.headers) : undefined,
    });
  }

  async function lookup(nzbn: string, lookupOptions: { fresh?: boolean } = {}) {
    const value = normaliseNzbn(nzbn);
    if (value === null || !isValidNzbn(value)) throw new NzbnError("invalid", "Not a valid NZBN");
    const key = `nzbn:${value}`;
    if (lookupOptions.fresh !== true) {
      const cached = await cacheGet<NzbnRecord>(cache, key);
      if (cached !== undefined) return cached.found ? cached.record : null;
    }
    const response = await call(`/entities/${value}`);
    if (response.status === 404) {
      await cacheSet(cache, key, { found: false }, notFoundTtlMs);
      return null;
    }
    const record = normaliseNzbnRecord(response.text, { includeRaw: options.includeRaw === true });
    await cacheSet(cache, key, { found: true, record }, cacheTtlMs);
    return record;
  }

  async function search(term: string, searchOptions: NzbnSearchOptions = {}) {
    const trimmed = term.trim();
    if (trimmed === "") throw new NzbnError("invalid", "Search term is empty");
    const query = new URLSearchParams({ "search-term": trimmed });
    const join = (value: string | readonly string[]) =>
      typeof value === "string" ? value : value.join(",");
    if (searchOptions.entityStatus !== undefined) {
      query.set("entity-status", join(searchOptions.entityStatus));
    }
    if (searchOptions.entityType !== undefined) {
      query.set("entity-type", join(searchOptions.entityType));
    }
    if (searchOptions.industryCode !== undefined) {
      query.set("industry-code", searchOptions.industryCode);
    }
    query.set("page", String(Math.max(searchOptions.page ?? 0, 0)));
    query.set("page-size", String(Math.max(searchOptions.pageSize ?? 10, 1)));
    const response = await call(`/entities?${query.toString()}`);
    if (response.status === 404) return { total: 0, page: 0, pageSize: 0, items: [] };
    return normaliseNzbnSearchResults(response.text);
  }

  async function isRegisteredForGst(
    nzbn: string,
    gstOptions: { asAt?: Date; fresh?: boolean } = {},
  ) {
    const record = await lookup(nzbn, { fresh: gstOptions.fresh });
    if (record === null) return false;
    const day = dateInZone(gstOptions.asAt ?? new Date(), NZ_TIME_ZONE);
    return record.gst.history.some((period) => periodCovers(period, day));
  }

  return { cache, lookup, search, isRegisteredForGst };
}
