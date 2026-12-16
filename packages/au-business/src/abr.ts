import type Keyv from "keyv";
import { abnOf, isValidAcn, normaliseAcn } from "./au";
import { type CacheOption, cacheGet, cacheSet, resolveCache } from "./cache";
import { AbrError, type RegisterErrorCode } from "./errors";
import { codeForStatus, defaultFetch, type FetchLike, fetchText, retryAfterMs } from "./http";
import {
  type AbnRecord,
  type BusinessLocation,
  type BusinessSearchResult,
  type DgrEndorsement,
  dateInZone,
  type GstPeriod,
  gstStatus,
  type IndividualName,
  type NamedPeriod,
  periodCovers,
  pickCurrent,
  type StatusPeriod,
  toIsoDate,
  toIsoDateTime,
} from "./record";
import { parseXml, XmlParseError } from "./xml";

/** The ABR's time zone, used to decide what "today" is for GST checks. */
export const ABR_TIME_ZONE = "Australia/Sydney";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Stored with every cached record. Bump it when AbnRecord gains or changes a
 * field, so records cached by an older release are fetched again instead of
 * served without it. 1.0 stored no version.
 */
const RECORD_VERSION = 2;

/** Default ABR XML search endpoint. */
export const ABR_BASE_URL = "https://abr.business.gov.au/abrxmlsearch/AbrXmlSearch.asmx";

/** Default ABR method names: the newest versions verified against live responses. */
export const ABR_METHODS = {
  abn: "SearchByABNv202001",
  asic: "SearchByASICv201408",
  name: "ABRSearchByNameAdvancedSimpleProtocol2017",
} as const;

// ---------------------------------------------------------------------------
// Reading loosely shaped input
// ---------------------------------------------------------------------------

type Loose = Record<string, unknown>;

function isObject(value: unknown): value is Loose {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Always an array: missing becomes [], a single value becomes [value]. */
function list(value: unknown): unknown[] {
  if (value === undefined || value === null || value === "") return [];
  return Array.isArray(value) ? value : [value];
}

/** Trimmed text, or null when empty. Accepts numbers and `{ "#text": ... }` nodes. */
function text(value: unknown): string | null {
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value === "string") return value.trim() === "" ? null : value.trim();
  if (Array.isArray(value)) return text(value[0]);
  if (isObject(value) && "#text" in value) return text(value["#text"]);
  return null;
}

function field(value: unknown, name: string): unknown {
  return isObject(value) ? value[name] : undefined;
}

/** Find a key case-insensitively, for JSON from different clients. */
function findKey(value: Loose, pattern: RegExp): string | undefined {
  return Object.keys(value).find((key) => pattern.test(key));
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/** Map an ABR exception description to an error code. */
export function abrErrorCode(description: string): RegisterErrorCode {
  if (/guid|registered party|not been registered|authenticat/i.test(description)) return "auth";
  if (/no records? (were )?found|not found|no match/i.test(description)) return "not-found";
  if (/not a valid|invalid|must be|search text/i.test(description)) return "invalid";
  return "unavailable";
}

function abrException(description: string, detail?: string): AbrError {
  const code = abrErrorCode(description);
  return new AbrError(code, `ABR: ${description}`, { detail: detail ?? description });
}

// ---------------------------------------------------------------------------
// Parsing whatever came back
// ---------------------------------------------------------------------------

/** Turn a string from the ABR (XML, JSON or JSONP) into an object. */
function parseAbrText(input: string): unknown {
  const trimmed = input.trim();
  if (trimmed.startsWith("<")) {
    try {
      return parseXml(trimmed);
    } catch (error) {
      const message = error instanceof XmlParseError ? error.message : "unreadable XML";
      throw new AbrError("unavailable", `ABR returned XML that could not be read: ${message}`, {
        cause: error,
      });
    }
  }
  const jsonp = /^[\w$.]+\s*\(([\s\S]*)\)\s*;?$/.exec(trimmed);
  const json = jsonp?.[1] ?? (trimmed.startsWith("{") ? trimmed : null);
  if (json !== null) {
    try {
      return JSON.parse(json);
    } catch (error) {
      throw new AbrError("unavailable", "ABR returned JSON that could not be read", {
        cause: error,
      });
    }
  }
  // For example "SearchByABNv201031 Web Service method name is not valid."
  throw new AbrError(
    "unavailable",
    `ABR returned an unexpected response: ${trimmed.slice(0, 200)}`,
    {
      detail: trimmed.slice(0, 200),
    },
  );
}

interface Located {
  kind: "entity" | "json" | "search";
  node: Loose;
  retrievedAt: string | null;
}

/** Find the business entity, JSON record or search list inside any supported shape. */
function locate(input: unknown): Located {
  const value = typeof input === "string" ? parseAbrText(input) : input;
  if (!isObject(value)) throw new AbrError("unavailable", "ABR response is not an object");

  const rootKey = findKey(value, /^ABRPayloadSearchResults$/i);
  const root = rootKey === undefined ? value : value[rootKey];
  const response = isObject(root) && isObject(root.response) ? root.response : root;

  if (isObject(response)) {
    const exception = response.exception;
    if (exception !== undefined) {
      const description = text(field(exception, "exceptionDescription")) ?? "Unknown ABR error";
      throw abrException(description, text(field(exception, "exceptionCode")) ?? undefined);
    }
    const retrievedAt = toIsoDateTime(text(response.dateTimeRetrieved));
    const entityKey = findKey(response, /^businessEntity\d*$/i);
    if (entityKey !== undefined && isObject(response[entityKey])) {
      return { kind: "entity", node: response[entityKey] as Loose, retrievedAt };
    }
    if (isObject(response.searchResultsList)) {
      return { kind: "search", node: response.searchResultsList, retrievedAt };
    }
    if ("Abn" in response || "Names" in response) {
      const message = text(response.Message);
      if (message !== null) throw abrException(message);
      return { kind: "json", node: response, retrievedAt: null };
    }
    if ("ABN" in response && ("entityStatus" in response || "entityType" in response)) {
      return { kind: "entity", node: response, retrievedAt };
    }
  }
  throw new AbrError("unavailable", "ABR response has no business entity in it");
}

// ---------------------------------------------------------------------------
// Normalising a record
// ---------------------------------------------------------------------------

/** Options for {@link normaliseAbrRecord}. */
export interface NormaliseOptions {
  /** When the data was retrieved. Defaults to the response's own time, then now. */
  retrievedAt?: Date | string;
  /** Keep the input on the record as `raw`. Default false. */
  includeRaw?: boolean;
}

function retrievedAtFor(options: NormaliseOptions, fromResponse: string | null): string {
  if (options.retrievedAt instanceof Date) return options.retrievedAt.toISOString();
  if (typeof options.retrievedAt === "string") {
    return toIsoDateTime(options.retrievedAt) ?? new Date().toISOString();
  }
  return fromResponse ?? new Date().toISOString();
}

function namedPeriods(values: unknown[], nameOf: (value: unknown) => string | null): NamedPeriod[] {
  const seen = new Set<string>();
  const periods: NamedPeriod[] = [];
  for (const value of values) {
    const name = nameOf(value);
    if (name === null) continue;
    const from = toIsoDate(text(field(value, "effectiveFrom")));
    const to = toIsoDate(text(field(value, "effectiveTo")));
    const key = `${name}\u0000${from}\u0000${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    periods.push({ name, from, to, current: to === null });
  }
  return periods;
}

const organisationName = (value: unknown): string | null =>
  text(field(value, "organisationName")) ?? text(value);

/** An individual's name as the ABR shows it: "FAMILY, GIVEN OTHER". */
function individualName(value: unknown): string | null {
  const full = text(field(value, "fullName"));
  if (full !== null) return full;
  const family = text(field(value, "familyName"));
  const given = [text(field(value, "givenName")), text(field(value, "otherGivenName"))]
    .filter((part) => part !== null)
    .join(" ");
  if (family === null) return given === "" ? null : given;
  return given === "" ? family : `${family}, ${given}`;
}

/** The current legal name of an individual, in parts. */
function individualNameParts(values: unknown[]): IndividualName | null {
  const current =
    values.find((value) => toIsoDate(text(field(value, "effectiveTo"))) === null) ?? values[0];
  if (current === undefined) return null;
  const parts: IndividualName = {
    given: text(field(current, "givenName")),
    otherGiven: text(field(current, "otherGivenName")),
    family: text(field(current, "familyName")),
  };
  return parts.given === null && parts.family === null ? null : parts;
}

function location(values: unknown[]): BusinessLocation | null {
  const periods = values
    .map((value) => ({
      region: text(field(value, "stateCode")),
      postcode: text(field(value, "postcode")),
      from: toIsoDate(text(field(value, "effectiveFrom"))),
      to: toIsoDate(text(field(value, "effectiveTo"))),
      current: text(field(value, "isCurrentIndicator")),
    }))
    .filter((period) => period.region !== null || period.postcode !== null);
  const current =
    periods.find((period) => period.current === "Y") ?? pickCurrent(periods) ?? undefined;
  if (current === undefined) return null;
  return { country: "AU", region: current.region, postcode: current.postcode };
}

function digitsOrNull(value: unknown): string | null {
  const raw = text(value);
  if (raw === null) return null;
  const digits = raw.replace(/\D/g, "");
  return digits === "" ? null : digits;
}

function dgrEndorsements(entity: Loose): DgrEndorsement[] {
  const fromEntity = list(entity.dgrEndorsement).map((value): DgrEndorsement => {
    const to = toIsoDate(text(field(value, "endorsedTo")));
    return {
      kind: "entity",
      name: null,
      itemNumber: text(field(value, "itemNumber")),
      from: toIsoDate(text(field(value, "endorsedFrom"))),
      to,
      current: text(field(value, "isCurrentIndicator")) === "Y" || to === null,
    };
  });
  const funds = list(entity.dgrFund).map((value): DgrEndorsement => {
    const to = toIsoDate(text(field(value, "endorsedTo")));
    return {
      kind: "fund",
      name:
        list(field(value, "dgrFundName"))
          .map(organisationName)
          .find((n) => n !== null) ?? null,
      itemNumber: text(field(value, "itemNumber")),
      from: toIsoDate(text(field(value, "endorsedFrom"))),
      to,
      current: to === null,
    };
  });
  return [...fromEntity, ...funds];
}

function statusPeriods(values: unknown[], codeKey: string): StatusPeriod[] {
  return values
    .map((value) => ({
      status: text(field(value, codeKey)) ?? "",
      from: toIsoDate(text(field(value, "effectiveFrom"))),
      to: toIsoDate(text(field(value, "effectiveTo"))),
    }))
    .filter((period) => period.status !== "");
}

function normaliseEntity(entity: Loose, retrievedAt: string): AbnRecord {
  const identifiers = list(entity.ABN);
  const currentId =
    identifiers.find((id) => text(field(id, "isCurrentIndicator")) === "Y") ?? identifiers[0];
  const abn = digitsOrNull(field(currentId, "identifierValue")) ?? digitsOrNull(currentId);
  if (abn === null) throw new AbrError("unavailable", "ABR record has no ABN");

  const replacedAbns = new Set<string>();
  for (const id of identifiers) {
    const replaced = digitsOrNull(field(id, "replacedIdentifierValue"));
    if (replaced !== null) replacedAbns.add(replaced);
    const value = digitsOrNull(field(id, "identifierValue"));
    if (value !== null && value !== abn) replacedAbns.add(value);
  }

  const statusHistory = statusPeriods(list(entity.entityStatus), "entityStatusCode");
  const status = pickCurrent(statusHistory);

  const mainNames = namedPeriods(list(entity.mainName), organisationName);
  const legalNames = namedPeriods(list(entity.legalName), individualName);
  const suppressed = mainNames.length === 0 && legalNames.length === 0;
  const entityNames = [...mainNames, ...legalNames];
  const currentName = pickCurrent(entityNames);
  const tradingNames = namedPeriods(
    [...list(entity.mainTradingName), ...list(entity.otherTradingName)],
    organisationName,
  );

  const gstHistory: GstPeriod[] = list(entity.goodsAndServicesTax)
    .map((value) => ({
      from: toIsoDate(text(field(value, "effectiveFrom"))),
      to: toIsoDate(text(field(value, "effectiveTo"))),
    }))
    .filter((period) => period.from !== null || period.to !== null);

  const entityType = field(entity, "entityType");
  const typeCode = text(field(entityType, "entityTypeCode"));
  const acnc = pickCurrent(statusPeriods(list(entity.ACNCRegistration), "status"));

  return {
    scheme: "abn",
    id: abn,
    abn,
    name: currentName?.name ?? tradingNames[0]?.name ?? "",
    status: status?.status ?? "",
    statusFrom: status?.from ?? null,
    active: status?.status.toLowerCase() === "active" && status.to === null,
    entityType:
      typeCode === null
        ? null
        : { code: typeCode, name: text(field(entityType, "entityDescription")) ?? "" },
    gst: gstStatus(gstHistory, dateInZone(new Date(retrievedAt), ABR_TIME_ZONE)),
    tradingNames,
    businessNames: namedPeriods(list(entity.businessName), organisationName),
    previousNames: entityNames.filter((name) => name !== currentName && name.to !== null),
    statusHistory,
    location: location(list(entity.mainBusinessPhysicalAddress)),
    acn: digitsOrNull(entity.ASICNumber),
    suppressed,
    individualName: individualNameParts(list(entity.legalName)),
    replacedAbns: [...replacedAbns],
    dgr: dgrEndorsements(entity),
    acncRegistration: acnc,
    retrievedAt,
    lastUpdated: toIsoDate(text(entity.recordLastUpdatedDate)),
  };
}

/** The JSON service (json/AbnDetails.aspx) shape. */
function normaliseJson(json: Loose, retrievedAt: string): AbnRecord {
  const abn = digitsOrNull(json.Abn);
  if (abn === null) throw new AbrError("unavailable", "ABR record has no ABN");
  const status = text(json.AbnStatus) ?? "";
  const statusFrom = toIsoDate(text(json.AbnStatusEffectiveFrom));
  const gstFrom = toIsoDate(text(json.Gst));
  const gstHistory: GstPeriod[] = gstFrom === null ? [] : [{ from: gstFrom, to: null }];
  const typeCode = text(json.EntityTypeCode);
  const region = text(json.AddressState);
  const postcode = text(json.AddressPostcode);
  return {
    scheme: "abn",
    id: abn,
    abn,
    name: text(json.EntityName) ?? "",
    status,
    statusFrom,
    active: status.toLowerCase() === "active",
    entityType:
      typeCode === null ? null : { code: typeCode, name: text(json.EntityTypeName) ?? "" },
    gst: gstStatus(gstHistory, dateInZone(new Date(retrievedAt), ABR_TIME_ZONE)),
    tradingNames: [],
    businessNames: list(json.BusinessName)
      .map((name) => text(name))
      .filter((name): name is string => name !== null)
      .map((name) => ({ name, from: null, to: null, current: true })),
    previousNames: [],
    statusHistory: status === "" ? [] : [{ status, from: statusFrom, to: null }],
    location: region === null && postcode === null ? null : { country: "AU", region, postcode },
    acn: digitsOrNull(json.Acn),
    suppressed: text(json.EntityName) === null,
    individualName: null,
    replacedAbns: [],
    dgr: [],
    acncRegistration: null,
    retrievedAt,
    lastUpdated: null,
  };
}

/**
 * Normalise any ABR record into one {@link AbnRecord} shape.
 *
 * Accepts the XML text or parsed XML of SearchByABN (v200506 to v202001) and
 * SearchByASIC (v200506 to v201408), with or without the
 * `ABRPayloadSearchResults` and `response` wrappers; a bare `businessEntity`
 * node; or the JSON service's `AbnDetails` object (or its JSONP text).
 *
 * Throws an {@link AbrError} when the input is an ABR exception (for example
 * `not-found` or `auth`) or holds no record.
 */
export function normaliseAbrRecord(input: unknown, options: NormaliseOptions = {}): AbnRecord {
  const located = locate(input);
  const retrievedAt = retrievedAtFor(options, located.retrievedAt);
  if (located.kind === "search") {
    throw new AbrError("invalid", "This is a name search response; use normaliseAbrSearchResults");
  }
  const record =
    located.kind === "json"
      ? normaliseJson(located.node, retrievedAt)
      : normaliseEntity(located.node, retrievedAt);
  if (options.includeRaw === true) record.raw = input;
  return record;
}

const SEARCH_NAME_KEYS: ReadonlyArray<[string, string]> = [
  ["mainName", "main"],
  ["legalName", "legal"],
  ["mainTradingName", "trading"],
  ["otherTradingName", "trading"],
  ["businessName", "business"],
  ["dgrFundName", "dgr-fund"],
  ["PBIEName", "other"],
  ["AWEFName", "other"],
];

function searchRecord(value: unknown): BusinessSearchResult | null {
  const id = list(field(value, "ABN"))[0];
  const abn = digitsOrNull(field(id, "identifierValue"));
  if (abn === null) return null;
  const status = text(field(id, "identifierStatus"));
  for (const [key, nameType] of SEARCH_NAME_KEYS) {
    const node = list(field(value, key))[0];
    if (node === undefined) continue;
    const name = key === "legalName" ? individualName(node) : organisationName(node);
    if (name === null) continue;
    const score = text(field(node, "score"));
    return {
      scheme: "abn",
      id: abn,
      name,
      nameType,
      status,
      active: status === null ? null : status.toLowerCase() === "active",
      score: score === null ? null : Number(score),
      location: location(list(field(value, "mainBusinessPhysicalAddress"))),
    };
  }
  return null;
}

/**
 * Normalise an ABR name search response (ABRSearchByNameAdvancedSimpleProtocol
 * 2017 or similar) into {@link BusinessSearchResult}s. An ABR "no records
 * found" exception gives an empty array; other exceptions throw.
 */
export function normaliseAbrSearchResults(input: unknown): BusinessSearchResult[] {
  let located: Located;
  try {
    located = locate(input);
  } catch (error) {
    if (error instanceof AbrError && error.code === "not-found") return [];
    throw error;
  }
  if (located.kind === "json") {
    return list(located.node.Names).flatMap((value): BusinessSearchResult[] => {
      const abn = digitsOrNull(field(value, "Abn"));
      const name = text(field(value, "Name"));
      if (abn === null || name === null) return [];
      const status = text(field(value, "AbnStatus"));
      const score = text(field(value, "Score"));
      const region = text(field(value, "State"));
      const postcode = text(field(value, "Postcode"));
      return [
        {
          scheme: "abn",
          id: abn,
          name,
          nameType: (text(field(value, "NameType")) ?? "name").toLowerCase(),
          status,
          active: status === null ? null : /^(active|0000000001)$/i.test(status),
          score: score === null ? null : Number(score),
          location:
            region === null && postcode === null ? null : { country: "AU", region, postcode },
        },
      ];
    });
  }
  if (located.kind !== "search")
    throw new AbrError("invalid", "This is not a name search response");
  return list(located.node.searchResultsRecord)
    .map(searchRecord)
    .filter((result): result is BusinessSearchResult => result !== null);
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

/** Options for {@link createAbrClient}. */
export interface AbrClientOptions {
  /** Your ABR web services authentication GUID. Required. */
  guid: string;
  /** A Keyv instance, a Keyv storage adapter or a Map-like store. Default: in memory. */
  cache?: CacheOption;
  /** How long to keep a record. Default 90 days. */
  cacheTtlMs?: number;
  /** How long to remember that an ABN or ACN isn't on the register. Default 1 day. */
  notFoundTtlMs?: number;
  /** The fetch to use. Default: the global fetch. */
  fetch?: FetchLike;
  /** Give up on a request after this long. Default 10 seconds. */
  timeoutMs?: number;
  /** Override the endpoint, for a proxy or a test server. */
  baseUrl?: string;
  /** Override method names, for example to pin an older version. */
  methods?: Partial<Record<keyof typeof ABR_METHODS, string>>;
  /** Keep the parsed response on each record as `raw` (and in the cache). Default false. */
  includeRaw?: boolean;
}

/** Options for a single lookup. */
export interface AbrLookupOptions {
  /** Skip the cache and ask the ABR (the result is still cached). */
  fresh?: boolean;
  /** Include historical details: earlier names, addresses, statuses and GST periods. */
  history?: boolean;
}

/** Australian state and territory codes the ABR filters by. */
export type AbrState = "NSW" | "VIC" | "QLD" | "WA" | "SA" | "TAS" | "ACT" | "NT";

const ALL_STATES: readonly AbrState[] = ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"];

/** Options for {@link AbrClient.searchByName}. */
export interface AbrSearchOptions {
  /** Most results to return. Default 10; the ABR caps this at 200. */
  maxResults?: number;
  /** Only these states and territories. Default: all. */
  states?: readonly AbrState[];
  postcode?: string;
  /** Only active ABNs. Default true. */
  activeOnly?: boolean;
  /** "typical" (default) or "narrow" matching. */
  searchWidth?: "typical" | "narrow";
  /** Lowest score to return, 0 to 100. Default 0. */
  minimumScore?: number;
}

/** A client for the Australian Business Register's XML web services. */
export interface AbrClient {
  /**
   * Look up an ABN. Returns `null` when it isn't on the register. A GST branch
   * number is accepted too, and gives the parent's record: the ABR holds no
   * record for a branch.
   */
  lookupAbn(abn: string, options?: AbrLookupOptions): Promise<AbnRecord | null>;
  /** Look up an ACN (or ARBN) through ASIC's number. Returns `null` when it isn't on the register. */
  lookupAcn(acn: string, options?: AbrLookupOptions): Promise<AbnRecord | null>;
  /** Search by name. Results are not cached. */
  searchByName(name: string, options?: AbrSearchOptions): Promise<BusinessSearchResult[]>;
  /**
   * True when the ABN was registered for GST on `asAt` (default today, Sydney
   * time). False when it wasn't, or the ABN isn't on the register. For a GST
   * branch number this answers for the parent ABN: the ABR doesn't publish
   * branch registrations.
   */
  isRegisteredForGst(abn: string, options?: { asAt?: Date; fresh?: boolean }): Promise<boolean>;
  /** The Keyv cache the client uses. */
  readonly cache: Keyv;
}

/** Create an ABR client. Create one at startup and share it. */
export function createAbrClient(options: AbrClientOptions): AbrClient {
  if (typeof options?.guid !== "string" || options.guid.trim() === "") {
    throw new TypeError("createAbrClient needs the ABR authentication GUID (options.guid)");
  }
  const guid = options.guid.trim();
  const cache = resolveCache(options.cache, "abr");
  const cacheTtlMs = options.cacheTtlMs ?? 90 * DAY_MS;
  const notFoundTtlMs = options.notFoundTtlMs ?? DAY_MS;
  const fetchFn = options.fetch ?? defaultFetch();
  const timeoutMs = options.timeoutMs ?? 10_000;
  const baseUrl = (options.baseUrl ?? ABR_BASE_URL).replace(/\/+$/, "");
  const methods = { ...ABR_METHODS, ...options.methods };
  const makeError = (code: RegisterErrorCode, message: string, opts?: object) =>
    new AbrError(code, message, opts);

  async function call(method: string, params: Record<string, string>): Promise<string> {
    const query = new URLSearchParams({ ...params, authenticationGuid: guid });
    const response = await fetchText(
      fetchFn,
      `${baseUrl}/${method}?${query.toString()}`,
      { method: "GET", headers: { Accept: "text/xml, application/xml" } },
      timeoutMs,
      makeError,
      "ABR",
    );
    if (!response.ok) {
      const code = codeForStatus(response.status);
      throw new AbrError(
        code === "not-found" ? "unavailable" : code,
        `ABR answered HTTP ${response.status}`,
        {
          status: response.status,
          detail: response.text.slice(0, 200),
          retryAfterMs: code === "rate-limited" ? retryAfterMs(response.headers) : undefined,
        },
      );
    }
    return response.text;
  }

  async function lookup(
    kind: "abn" | "acn",
    id: string,
    lookupOptions: AbrLookupOptions,
  ): Promise<AbnRecord | null> {
    const history = lookupOptions.history === true;
    const key = `${kind}:${id}${history ? ":history" : ""}`;
    if (lookupOptions.fresh !== true) {
      const cached = await cacheGet<AbnRecord>(cache, key, RECORD_VERSION);
      if (cached !== undefined) return cached.found ? cached.record : null;
    }
    const body = await call(kind === "abn" ? methods.abn : methods.asic, {
      searchString: id,
      includeHistoricalDetails: history ? "Y" : "N",
    });
    let record: AbnRecord;
    try {
      record = normaliseAbrRecord(body, { includeRaw: options.includeRaw === true });
    } catch (error) {
      if (error instanceof AbrError && error.code === "not-found") {
        await cacheSet(cache, key, { found: false }, notFoundTtlMs);
        return null;
      }
      throw error;
    }
    await cacheSet(cache, key, { found: true, record, version: RECORD_VERSION }, cacheTtlMs);
    return record;
  }

  async function lookupAbn(abn: string, lookupOptions: AbrLookupOptions = {}) {
    const value = abnOf(abn);
    if (value === null) throw new AbrError("invalid", "Not a valid ABN");
    return lookup("abn", value, lookupOptions);
  }

  async function lookupAcn(acn: string, lookupOptions: AbrLookupOptions = {}) {
    const value = normaliseAcn(acn);
    if (value === null || !isValidAcn(value)) throw new AbrError("invalid", "Not a valid ACN");
    return lookup("acn", value, lookupOptions);
  }

  async function searchByName(name: string, searchOptions: AbrSearchOptions = {}) {
    const trimmed = name.trim();
    if (trimmed === "") throw new AbrError("invalid", "Search name is empty");
    const states = new Set(searchOptions.states ?? ALL_STATES);
    const flag = (on: boolean) => (on ? "Y" : "N");
    const params: Record<string, string> = {
      name: trimmed,
      postcode: searchOptions.postcode ?? "",
      legalName: "Y",
      tradingName: "Y",
      businessName: "Y",
      activeABNsOnly: flag(searchOptions.activeOnly ?? true),
      searchWidth: searchOptions.searchWidth ?? "typical",
      minimumScore: String(searchOptions.minimumScore ?? 0),
      maxSearchResults: String(Math.min(Math.max(searchOptions.maxResults ?? 10, 1), 200)),
    };
    for (const state of ALL_STATES) params[state] = flag(states.has(state));
    // The 2023 method dropped trading names from the name search.
    if (/2023$/.test(methods.name)) delete params.tradingName;
    return normaliseAbrSearchResults(await call(methods.name, params));
  }

  async function isRegisteredForGst(
    abn: string,
    gstOptions: { asAt?: Date; fresh?: boolean } = {},
  ) {
    const asAt = gstOptions.asAt;
    // Past dates need the GST history; today's answer is on the current record.
    const record = await lookupAbn(abn, { fresh: gstOptions.fresh, history: asAt !== undefined });
    if (record === null) return false;
    const day = dateInZone(asAt ?? new Date(), ABR_TIME_ZONE);
    return record.gst.history.some((period) => periodCovers(period, day));
  }

  return { cache, lookupAbn, lookupAcn, searchByName, isRegisteredForGst };
}
