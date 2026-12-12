import { inferState, normalisePostcode } from "./postcodes";
import { externalTerritory, parseStateCode, type StateCode } from "./states";
import { fixCase, isDesignatorOnly, parseStreetLine, type StreetTypeStyle } from "./street";

/** An address in the shape used across our products. */
export interface Address {
  /** Street, unit, building or postal delivery lines, in order. */
  addressLine: string[];
  /** Suburb, town or locality. */
  suburb: string;
  /**
   * State or territory, as given: an Australia Post code, or "OT" or "JBT". Filled from
   * the postcode only when none was given and the postcode settles it; empty when unknown.
   */
  state: StateCode | "";
  /** Four digits, with leading zeros: "0800". */
  postcode: string;
  /** ISO 3166-1 alpha-2 country code: "AU". */
  country: string;
}

/** Loose address input, as it arrives from a form or an import. */
export interface AddressInput {
  addressLine?: string | readonly string[];
  suburb?: string;
  state?: string;
  postcode?: string | number;
  country?: string;
}

/** A problem found while normalising an address. */
export interface AddressIssue {
  field: "addressLine" | "suburb" | "state" | "postcode" | "country";
  code:
    | "required"
    | "invalid-postcode"
    | "unknown-state"
    | "state-postcode-mismatch"
    | "line-too-long"
    | "not-australian"
    | "suburb-postcode-mismatch"
    | "lookup-failed";
  message: string;
  severity: "error" | "warning";
}

/** The normalised address, and what was wrong with the input. */
export interface NormalisedAddress {
  /** The address in canonical form. Fields that couldn't be read are empty strings. */
  address: Address;
  issues: AddressIssue[];
  /** True when there are no errors (warnings are allowed). */
  valid: boolean;
}

/** Options for {@link normaliseAddress} and {@link parseAddress}. */
export interface NormaliseOptions {
  /** Write street types in full ("Street", the default) or abbreviated ("St"). */
  streetTypes?: StreetTypeStyle;
}

// Australia Post: each address line should hold at most 40 characters.
const MAX_LINE = 40;

const AUSTRALIA = /^(?:AU|AUS|AUSTRALIA|COMMONWEALTH OF AUSTRALIA)$/i;

/**
 * Clean and canonicalise address lines, joining "Unit 2" or "Level 7" lines to the street
 * line after them.
 */
export function normaliseAddressLines(
  lines: string | readonly string[],
  options: NormaliseOptions = {},
): string[] {
  const raw = (typeof lines === "string" ? [lines] : lines)
    .flatMap((line) => line.split(/[\n,]/))
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const out: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    let line = raw[i] ?? "";
    let next = raw[i + 1];
    while (next !== undefined && isDesignatorOnly(line)) {
      const merged = `${line} ${next}`;
      if (!/^\d/.test(next) && !isDesignatorOnly(merged)) break;
      line = merged;
      i++;
      next = raw[i + 1];
    }
    out.push(parseStreetLine(line, options.streetTypes).text);
  }
  return out;
}

/** Tidy a suburb: collapse spaces, and title-case it if it was all one case. */
function normaliseSuburb(suburb: string): string {
  return fixCase(suburb.replace(/\s+/g, " ").trim());
}

/**
 * Normalise an address from loose input or a single line of text, and report what's wrong.
 * Accepts state names ("Queensland", "Qld"), numeric postcodes (800 becomes "0800"),
 * any case and extra whitespace.
 *
 * The state is validated, never rewritten. Any code that fits the postcode is accepted,
 * including either state for a postcode that crosses a border, and ACT, NSW, JBT or OT for
 * Jervis Bay. A state that doesn't fit is an error only when the postcode and suburb settle
 * the state; otherwise it's a warning.
 */
export function normaliseAddress(
  input: AddressInput | string,
  options: NormaliseOptions = {},
): NormalisedAddress {
  if (typeof input === "string") return parseAddress(input, options);

  const issues: AddressIssue[] = [];
  const addressLine = normaliseAddressLines(input.addressLine ?? [], options);
  const suburb = normaliseSuburb(input.suburb ?? "");

  const countryText = (input.country ?? "").trim();
  let country = "AU";
  if (countryText && !AUSTRALIA.test(countryText)) {
    country = countryText.toUpperCase();
    issues.push({
      field: "country",
      code: "not-australian",
      message: `Only Australian addresses are checked; got "${countryText}"`,
      severity: "warning",
    });
  }

  if (addressLine.length === 0) {
    issues.push(required("addressLine", "An address line is required"));
  }
  for (const line of addressLine) {
    if (line.length > MAX_LINE) {
      issues.push({
        field: "addressLine",
        code: "line-too-long",
        message: `"${line}" is longer than Australia Post's ${MAX_LINE} characters a line`,
        severity: "warning",
      });
    }
  }
  if (!suburb) issues.push(required("suburb", "A suburb is required"));

  const postcodeText = input.postcode === undefined ? "" : String(input.postcode).trim();
  const postcode = normalisePostcode(postcodeText) ?? postcodeText;
  const inferred = inferState(postcode, suburb);
  if (!postcodeText) {
    issues.push(required("postcode", "A postcode is required"));
  } else if (inferred.certainty === "unknown") {
    issues.push({
      field: "postcode",
      code: "invalid-postcode",
      message: `"${postcodeText}" is not an Australian postcode`,
      severity: "error",
    });
  }

  const stateText = (input.state ?? "").trim();
  let state: StateCode | "" = "";
  if (!stateText) {
    // The external territories are often addressed with no state at all.
    if (inferred.certainty === "certain" && !externalTerritory(postcode, suburb)) {
      state = inferred.state ?? "";
    } else if (!externalTerritory(postcode, suburb)) {
      issues.push(required("state", "A state is required"));
    }
  } else {
    const parsed = parseStateCode(stateText);
    if (!parsed) {
      const hint =
        inferred.certainty === "certain" ? `; postcode ${postcode} is ${inferred.state}` : "";
      issues.push({
        field: "state",
        code: "unknown-state",
        message: `"${stateText}" is not an Australian state or territory${hint}`,
        severity: "error",
      });
    } else {
      state = parsed;
      if (inferred.certainty !== "unknown" && !inferred.accepted.includes(parsed)) {
        issues.push({
          field: "state",
          code: "state-postcode-mismatch",
          message: `Postcode ${postcode} is in ${inferred.accepted.join(" or ")}, not ${parsed}`,
          severity: inferred.certainty === "certain" ? "error" : "warning",
        });
      }
    }
  }

  return {
    address: { addressLine, suburb, state, postcode, country },
    issues,
    valid: !issues.some((issue) => issue.severity === "error"),
  };
}

function required(field: AddressIssue["field"], message: string): AddressIssue {
  return { field, code: "required", message, severity: "error" };
}

const STATE_WORDS =
  "NEW SOUTH WALES|VICTORIA|QUEENSLAND|SOUTH AUSTRALIA|WESTERN AUSTRALIA|TASMANIA|" +
  "NORTHERN TERRITORY|AUSTRALIAN CAPITAL TERRITORY|N\\.?S\\.?W\\.?|VIC\\.?|QLD\\.?|S\\.?A\\.?|" +
  "W\\.?A\\.?|TAS\\.?|N\\.?T\\.?|A\\.?C\\.?T\\.?|OT|JBT";
const LOCALITY_TAIL = new RegExp(
  `^(.*?)[\\s,]*(?:\\b(${STATE_WORDS})(?![A-Z]))?[\\s,]*\\b(\\d{3,4})$`,
  "i",
);
const STATE_ONLY_TAIL = new RegExp(`^(.*?)[\\s,]+(${STATE_WORDS})$`, "i");

/**
 * Parse a one-line address, such as "U2/15 Smith St, St Kilda VIC 3182" or
 * "PO Box 123, Fortitude Valley QLD 4006", then normalise it.
 * Commas separate lines. Without commas, the suburb is taken to be the words after the
 * first street type that follows a street number.
 */
export function parseAddress(text: string, options: NormaliseOptions = {}): NormalisedAddress {
  let s = text.replace(/\s+/g, " ").trim();
  let country: string | undefined;
  const countryMatch = /[\s,]+(australia|aus|au)$/i.exec(s);
  if (countryMatch) {
    country = "AU";
    s = s.slice(0, countryMatch.index);
  }

  let state: string | undefined;
  let postcode: string | undefined;
  const tail = LOCALITY_TAIL.exec(s);
  if (tail) {
    s = tail[1] ?? "";
    state = tail[2];
    postcode = tail[3];
  } else {
    const stateOnly = STATE_ONLY_TAIL.exec(s);
    if (stateOnly) {
      s = stateOnly[1] ?? "";
      state = stateOnly[2];
    }
  }

  const parts = s
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  let suburb = "";
  let lines: string[];
  if (parts.length > 1) {
    suburb = parts.pop() ?? "";
    lines = parts;
  } else {
    const split = splitStreetAndSuburb(parts[0] ?? "");
    lines = split.line ? [split.line] : [];
    suburb = split.suburb;
  }
  return normaliseAddress({ addressLine: lines, suburb, state, postcode, country }, options);
}

/** Split "15 Smith St St Kilda" after the street type: ["15 Smith St", "St Kilda"]. */
function splitStreetAndSuburb(text: string): { line: string; suburb: string } {
  const postal =
    /^((?:g\.?\s*p\.?\s*o\.?|p\.?\s*o\.?)\s*box\s+\w+|locked bag\s+\w+|private bag\s+\w+|(?:pmb|rmb|rsd|rms|cmb|cma|cpa|ms)\s+\w+|care\s+(?:of\s+)?p\.?\s*o\.?)\s+(.+)$/i.exec(
      text,
    );
  if (postal) return { line: postal[1] ?? "", suburb: postal[2] ?? "" };
  const words = text.split(" ");
  const start = words.findIndex((word) => /^\d/.test(word) || /^\w+\/\d/.test(word));
  if (start >= 0) {
    for (let i = start + 2; i < words.length - 1; i++) {
      const candidate = words.slice(0, i + 1).join(" ");
      const parsed = parseStreetLine(candidate);
      if (parsed.kind === "street" && parsed.type && parsed.name) {
        return { line: candidate, suburb: words.slice(i + 1).join(" ") };
      }
    }
  }
  return { line: text, suburb: "" };
}

/** Output forms for {@link formatAddress}. */
export type AddressFormat = "lines" | "single" | "envelope";

/**
 * Format an address.
 * - "lines": the address lines, then "St Kilda VIC 3182", as an array joined by newlines.
 * - "single": one line, comma separated: "15 Smith Street, St Kilda VIC 3182".
 * - "envelope": Australia Post's layout. Address lines as stored, then the locality line in
 *   capitals: "ST KILDA VIC 3182".
 *   A country line is added only for an address outside Australia.
 */
export function formatAddress(address: Address, format: AddressFormat = "lines"): string {
  const lines = address.addressLine.filter((line) => line.trim());
  if (format === "envelope") {
    const locality = [address.suburb.toUpperCase(), address.state, address.postcode]
      .filter(Boolean)
      .join(" ");
    const out = [...lines, locality];
    if (address.country && address.country !== "AU") out.push(address.country.toUpperCase());
    return out.join("\n");
  }
  const locality = [address.suburb, address.state, address.postcode].filter(Boolean).join(" ");
  const out = [...lines, locality].filter(Boolean);
  return out.join(format === "single" ? ", " : "\n");
}
