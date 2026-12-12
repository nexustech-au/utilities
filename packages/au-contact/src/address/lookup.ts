import type { Address, AddressIssue } from "./address";
import { inferState } from "./postcodes";
import { type AuState, externalTerritory, localityKey, parseState } from "./states";
import { fixCase } from "./street";

/** A suburb, town or locality, with its state and postcode. */
export interface Locality {
  suburb: string;
  state: AuState;
  postcode: string;
  /** Australia Post's category, such as "Delivery Area" or "Post Office Boxes". */
  category?: string;
  latitude?: number;
  longitude?: number;
}

/** A source of suburb and postcode data, usually a web service. */
export interface LocalityLookup {
  /** Every locality with this postcode. */
  suburbsForPostcode(postcode: string): Promise<Locality[]>;
  /** Every locality with this name (in this state, if given). */
  postcodesForSuburb(suburb: string, state?: AuState): Promise<Locality[]>;
}

/** The result of {@link checkAddressOnline}. */
export interface OnlineCheck {
  /** False when the lookup failed, so nothing was checked. */
  checked: boolean;
  /** True when the suburb, state and postcode were found together. */
  ok: boolean;
  issues: AddressIssue[];
  /** Localities that might be what was meant, when the address didn't match. */
  candidates: Locality[];
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Options shared by the lookup adapters. */
export interface LookupOptions {
  /** A fetch function. Defaults to the global fetch. */
  fetch?: Fetch;
  /** Abort a request after this many milliseconds. Default 5000. */
  timeoutMs?: number;
}

async function getJson(
  url: string,
  headers: Record<string, string>,
  options: LookupOptions,
): Promise<unknown | undefined> {
  const doFetch = options.fetch ?? ((input: string, init?: RequestInit) => fetch(input, init));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 5000);
  try {
    const response = await doFetch(url, {
      headers: { accept: "application/json", ...headers },
      signal: controller.signal,
    });
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`Locality lookup failed: HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

// Australia, Christmas Island, Cocos (Keeling) Islands, Norfolk Island and Heard Island.
function plausibleCoordinates(latitude: unknown, longitude: unknown): boolean {
  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    latitude >= -55 &&
    latitude <= -9 &&
    longitude >= 72 &&
    longitude <= 169
  );
}

/** Read one locality from JSON, or undefined if it isn't one. */
function toLocality(value: unknown, names: { suburb: string }): Locality | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const record = value as Record<string, unknown>;
  const suburb = record[names.suburb];
  const state = typeof record.state === "string" ? parseState(record.state) : undefined;
  const postcode = typeof record.postcode === "number" ? String(record.postcode) : record.postcode;
  if (typeof suburb !== "string" || !state || typeof postcode !== "string") return undefined;
  if (!/^\d{3,4}$/.test(postcode)) return undefined;
  const locality: Locality = {
    suburb: fixCase(suburb),
    state,
    postcode: postcode.padStart(4, "0"),
  };
  if (typeof record.category === "string") locality.category = record.category;
  if (plausibleCoordinates(record.latitude, record.longitude)) {
    locality.latitude = record.latitude as number;
    locality.longitude = record.longitude as number;
  }
  return locality;
}

function toLocalities(list: unknown, names: { suburb: string }): Locality[] {
  const items = Array.isArray(list) ? list : list ? [list] : [];
  return items.map((item) => toLocality(item, names)).filter((l): l is Locality => !!l);
}

/** Options for {@link createAusPostLocalityLookup}. */
export interface AusPostLookupOptions extends LookupOptions {
  /** Your Australia Post API key, sent in the AUTH-KEY header. */
  apiKey: string;
  /** Defaults to https://digitalapi.auspost.com.au */
  baseUrl?: string;
}

/**
 * A {@link LocalityLookup} backed by Australia Post's postcode search
 * (GET /postcode/search.json?q=...&state=..., with the key in the AUTH-KEY header).
 * Australia Post returns `{"localities":{"locality":[...]}}`, a single object instead of
 * an array when there is one result, and `{"localities":""}` when there are none.
 */
export function createAusPostLocalityLookup(options: AusPostLookupOptions): LocalityLookup {
  const base = (options.baseUrl ?? "https://digitalapi.auspost.com.au").replace(/\/+$/, "");
  const search = async (q: string, state?: AuState): Promise<Locality[]> => {
    const params = new URLSearchParams({ q });
    if (state) params.set("state", state);
    const body = await getJson(
      `${base}/postcode/search.json?${params}`,
      { "AUTH-KEY": options.apiKey },
      options,
    );
    const localities = (body as { localities?: { locality?: unknown } } | undefined)?.localities;
    return toLocalities(localities?.locality, { suburb: "location" });
  };
  return {
    async suburbsForPostcode(postcode) {
      return (await search(postcode)).filter((l) => l.postcode === postcode);
    },
    async postcodesForSuburb(suburb, state) {
      const key = localityKey(suburb);
      return (await search(suburb, state)).filter((l) => localityKey(l.suburb) === key);
    },
  };
}

/** Options for {@link createHttpLocalityLookup}. */
export interface HttpLookupOptions extends LookupOptions {
  /** The service's base URL, such as https://localities.example.com/v1 */
  baseUrl: string;
  /** Extra headers on every request, such as an authorisation header. */
  headers?: Record<string, string>;
}

/**
 * A {@link LocalityLookup} for a self-hosted service. It calls:
 * - GET {baseUrl}/postcodes/{postcode}
 * - GET {baseUrl}/localities?name={suburb}&state={state} (state optional)
 *
 * Both answer `{"localities":[{"suburb":"St Kilda","state":"VIC","postcode":"3182"}]}`,
 * with optional "category", "latitude" and "longitude" on each locality. An empty list or
 * a 404 means nothing was found. Entries that don't fit the shape are skipped.
 */
export function createHttpLocalityLookup(options: HttpLookupOptions): LocalityLookup {
  const base = options.baseUrl.replace(/\/+$/, "");
  const headers = options.headers ?? {};
  const get = async (url: string): Promise<Locality[]> => {
    const body = await getJson(url, headers, options);
    return toLocalities((body as { localities?: unknown } | undefined)?.localities, {
      suburb: "suburb",
    });
  };
  return {
    suburbsForPostcode(postcode) {
      return get(`${base}/postcodes/${encodeURIComponent(postcode)}`);
    },
    postcodesForSuburb(suburb, state) {
      const params = new URLSearchParams({ name: suburb });
      if (state) params.set("state", state);
      return get(`${base}/localities?${params}`);
    },
  };
}

/**
 * Check that an address's suburb, state and postcode belong together, using a
 * {@link LocalityLookup}. A failed lookup doesn't throw: `checked` is false and a
 * "lookup-failed" warning explains why.
 */
export async function checkAddressOnline(
  address: Address,
  lookup: LocalityLookup,
): Promise<OnlineCheck> {
  const key = localityKey(address.suburb);
  let localities: Locality[];
  try {
    localities = await lookup.suburbsForPostcode(address.postcode);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      checked: false,
      ok: false,
      issues: [{ field: "postcode", code: "lookup-failed", message, severity: "warning" }],
      candidates: [],
    };
  }

  const matches = localities.filter((l) => localityKey(l.suburb) === key);
  // Australia Post files the territories under a state; OT, JBT or no state also fit there.
  const fits = (l: Locality): boolean =>
    l.state === address.state ||
    (address.state === ""
      ? externalTerritory(l.postcode, l.suburb) !== undefined
      : inferState(l.postcode, l.suburb).accepted.includes(address.state));
  if (matches.some(fits)) {
    return { checked: true, ok: true, issues: [], candidates: [] };
  }
  if (matches.length > 0) {
    return {
      checked: true,
      ok: false,
      issues: [
        {
          field: "state",
          code: "state-postcode-mismatch",
          message: `${address.suburb} ${address.postcode} is in ${matches.map((l) => l.state).join(" or ")}, not ${address.state}`,
          severity: "error",
        },
      ],
      candidates: matches,
    };
  }

  let candidates: Locality[] = [];
  try {
    candidates = await lookup.postcodesForSuburb(address.suburb, parseState(address.state));
  } catch {
    // The first lookup worked; suggestions are a bonus.
  }
  const issue: AddressIssue =
    localities.length === 0
      ? {
          field: "postcode",
          code: "invalid-postcode",
          message: `Postcode ${address.postcode} was not found`,
          severity: "error",
        }
      : {
          field: "suburb",
          code: "suburb-postcode-mismatch",
          message: `${address.suburb} is not in postcode ${address.postcode}`,
          severity: "error",
        };
  return {
    checked: true,
    ok: false,
    issues: [issue],
    candidates: candidates.length ? candidates : localities,
  };
}
