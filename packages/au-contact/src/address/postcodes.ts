import { type AuState, externalTerritory, localityKey, type StateCode } from "./states";

// Postcode ranges by state, including the PO box and large-volume-receiver ranges
// (1000-1999 NSW, 8000-8999 VIC, 9000-9999 QLD, 5800-5999 SA, 6800-6999 WA, 7800-7999 TAS,
// 0200-0299 ACT, 0900-0999 NT).
// Source: Australia Post postcode allocations as summarised at
// https://en.wikipedia.org/wiki/Postcodes_in_Australia, checked on 12 December 2026 against
// the postcodes Australia Post actually returns from its postcode search
// (digitalapi.auspost.com.au/postcode/search.json). Australia Post publishes no range table.
// 6798 (Christmas Island) and 6799 (Cocos (Keeling) Islands) are WA, and 2899 (Norfolk
// Island) is NSW, in Australia Post's data.
const RANGES: ReadonlyArray<readonly [number, number, AuState]> = [
  [200, 299, "ACT"],
  [800, 999, "NT"],
  [1000, 1999, "NSW"],
  [2000, 2599, "NSW"],
  [2600, 2618, "ACT"],
  [2619, 2899, "NSW"],
  [2900, 2920, "ACT"],
  [2921, 2999, "NSW"],
  [3000, 3999, "VIC"],
  [4000, 4999, "QLD"],
  [5000, 5999, "SA"],
  [6000, 6999, "WA"],
  [7000, 7999, "TAS"],
  [8000, 8999, "VIC"],
  [9000, 9999, "QLD"],
];

interface SharedPostcode {
  /** The state of every locality not listed. */
  otherwise: AuState;
  /** Localities (upper case) in another state, or in two states at once. */
  localities: Record<string, AuState | readonly AuState[]>;
}

// Postcodes whose localities are in more than one state. Only these need a suburb.
// Source: Australia Post postcode search (digitalapi.auspost.com.au/postcode/search.json)
// and its postcode finder (https://auspost.com.au/postcode/<postcode>), read on
// 12 December 2026. A locality listed under two states is "ambiguous".
const SHARED: Record<string, SharedPostcode> = {
  // NT remote communities, with the APY Lands (SA) and Ngaanyatjarra Lands (WA).
  "0872": {
    otherwise: "NT",
    localities: {
      ...all("SA", [
        "AMATA",
        "ANANGU PITJANTJATJARA YANKUNYTJATJARA",
        "AYERS RANGE SOUTH",
        "DE ROSE HILL",
        "ERNABELLA",
        "ERNABELLA PUKATJA",
        "INDULKANA",
        "INDULKANA IWANTJA",
        "IWANTJA",
        "KALKA",
        "KALTJITI",
        "KANPI",
        "LAMBINA",
        "MIMILI",
        "MURPUTJA",
        "NYAPARI",
        "PIPALYATJARA",
        "PUKATJA",
        "TIEYON",
        "UMUWA",
        "WATARRU",
        "WATINUMA",
        "YUNYARINYI",
      ]),
      ...all("WA", [
        "GIBSON DESERT NORTH",
        "GIBSON DESERT SOUTH",
        "IRRUNYTJU",
        "KANPA",
        "KIWIRRKURRA",
        "MANTAMARU",
        "NGAANYATJARRA-GILES",
        "NGAANYATJARRA GILES",
        "PAPULANKUTJA",
        "PATJARR",
        "TJIRRKARLI",
        "TJUKURLA",
        "WANARN",
        "WARAKURNA",
        "WINGELLINA",
      ]),
    },
  },
  // Jervis Bay Territory, which Australia Post addresses as ACT.
  "2540": {
    otherwise: "NSW",
    localities: all("ACT", ["HMAS CRESWELL", "JERVIS BAY", "WRECK BAY"]),
  },
  // Mungindi straddles the border.
  "2406": { otherwise: "NSW", localities: { MUNGINDI: ["NSW", "QLD"] } },
  // Weston Creek and Molonglo are ACT; the Brindabellas side is NSW.
  "2611": {
    otherwise: "ACT",
    localities: all("NSW", ["BIMBERI", "BRINDABELLA", "COOLEMAN", "URIARRA"]),
  },
  "2618": { otherwise: "ACT", localities: all("NSW", ["SPRINGRANGE", "WALLAROO"]) },
  // Queanbeyan is NSW; the ACT's south and east share its postcode.
  "2620": {
    otherwise: "NSW",
    localities: {
      ...all("ACT", [
        "BEARD",
        "BOOTH",
        "HUME",
        "KOWEN",
        "OAKS ESTATE",
        "PADDYS RIVER",
        "TENNENT",
        "THARWA",
      ]),
      WILLIAMSDALE: ["ACT", "NSW"],
    },
  },
  // Victorian postcodes with NSW localities.
  "3644": { otherwise: "VIC", localities: all("NSW", ["BAROOGA", "LALALTY"]) },
  "3691": { otherwise: "VIC", localities: all("NSW", ["LAKE HUME VILLAGE"]) },
  "3707": { otherwise: "VIC", localities: all("NSW", ["BRINGENBRONG"]) },
  // Queensland postcodes with NSW localities.
  "4375": { otherwise: "QLD", localities: { COTTONVALE: ["NSW", "QLD"] } },
  "4377": { otherwise: "QLD", localities: all("NSW", ["MARYLAND"]) },
  "4380": { otherwise: "QLD", localities: all("NSW", ["AMOSFIELD", "RUBY CREEK", "UNDERCLIFFE"]) },
  "4383": { otherwise: "QLD", localities: all("NSW", ["JENNINGS"]) },
  "4385": { otherwise: "QLD", localities: { "CAMP CREEK": "NSW", TEXAS: ["NSW", "QLD"] } },
  // Mount Isa's postcode also serves two NT communities.
  "4825": { otherwise: "QLD", localities: all("NT", ["ALPURRURULAM", "RANKEN"]) },
  // Australia Post's Christmas mail address.
  "9999": { otherwise: "QLD", localities: { "NORTH POLE": "VIC" } },
};

function all(state: AuState, names: readonly string[]): Record<string, AuState> {
  return Object.fromEntries(names.map((name) => [name, state]));
}

/**
 * Turn loose postcode input into four digits: 800 and "800" become "0800".
 * Returns undefined when the input can't be a postcode.
 */
export function normalisePostcode(input: string | number): string | undefined {
  const text = typeof input === "number" ? String(input) : input.replace(/\s/g, "");
  if (!/^\d{3,4}$/.test(text)) return undefined;
  return text.padStart(4, "0");
}

/** Is this an allocated Australian postcode range? Accepts 800 for "0800". */
export function isValidPostcode(input: string | number): boolean {
  const postcode = normalisePostcode(input);
  return postcode !== undefined && rangeState(postcode) !== undefined;
}

function rangeState(postcode: string): AuState | undefined {
  const value = Number(postcode);
  for (const [low, high, state] of RANGES) if (value >= low && value <= high) return state;
  return undefined;
}

/** How sure {@link inferState} is. */
export type StateCertainty = "certain" | "ambiguous" | "unknown";

/** The state for a postcode, with the other states it could be. */
export interface StateInference {
  /** The Australia Post state, when certain, or the most likely state when ambiguous. */
  state: AuState | undefined;
  certainty: StateCertainty;
  /** Every Australia Post state the postcode (and suburb) could be in. */
  candidates: AuState[];
  /**
   * Every code an address with this postcode (and suburb) may correctly carry: the
   * candidates, plus "OT" for the external territories and Jervis Bay, "JBT" for Jervis
   * Bay, and NSW for Jervis Bay, whose postcode is otherwise NSW.
   */
  accepted: StateCode[];
}

/**
 * Work out the state from a postcode, and from the suburb where the postcode crosses a
 * border. Without a suburb, a cross-border postcode is "ambiguous", with candidates.
 */
export function inferState(postcode: string | number, suburb?: string): StateInference {
  const code = normalisePostcode(postcode);
  const base = code === undefined ? undefined : baseInference(code, suburb);
  if (code === undefined || base === undefined) {
    return { state: undefined, certainty: "unknown", candidates: [], accepted: [] };
  }
  const accepted = new Set<StateCode>(base.candidates);
  const territory = externalTerritory(code, suburb);
  // Without a suburb, 2540 may be Jervis Bay Territory.
  if (territory || (code === "2540" && !suburb)) accepted.add("OT");
  if (territory === "JBT" || (code === "2540" && !suburb)) {
    accepted.add("JBT");
    accepted.add("NSW");
  }
  return { ...base, accepted: [...accepted] };
}

function baseInference(
  code: string,
  suburb: string | undefined,
): Omit<StateInference, "accepted"> | undefined {
  const state = rangeState(code);
  if (state === undefined) return undefined;
  const shared = SHARED[code];
  if (!shared) return { state, certainty: "certain", candidates: [state] };

  const key = suburb ? localityKey(suburb) : "";
  if (key) {
    const found = shared.localities[key] ?? shared.otherwise;
    if (typeof found === "string")
      return { state: found, certainty: "certain", candidates: [found] };
    return { state: found[0], certainty: "ambiguous", candidates: [...found] };
  }
  const candidates = new Set<AuState>([shared.otherwise]);
  for (const value of Object.values(shared.localities)) {
    for (const s of typeof value === "string" ? [value] : value) candidates.add(s);
  }
  return { state: shared.otherwise, certainty: "ambiguous", candidates: [...candidates] };
}
