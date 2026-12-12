/**
 * An Australian state or territory, as Australia Post writes it on a locality line.
 *
 * Australia Post has no code for the external territories or Jervis Bay. It addresses
 * Jervis Bay Territory as ACT (2540), Christmas Island and the Cocos (Keeling) Islands as
 * WA (6798, 6799) and Norfolk Island as NSW (2899). G-NAF and the ABS group all four as
 * "OT" (Other Territories). See {@link StateCode} for the codes an address may carry.
 */
export type AuState = "NSW" | "VIC" | "QLD" | "SA" | "WA" | "TAS" | "NT" | "ACT";

/**
 * A state code as written on an address: an Australia Post code, or "OT" (G-NAF and ABS)
 * or "JBT" (Jervis Bay Territory) for the territories Australia Post files under a state.
 * Addresses keep the code they were given; validation accepts any code that fits.
 */
export type StateCode = AuState | "OT" | "JBT";

/** Every state and territory code, in the order Australia Post lists them. */
export const AU_STATES: readonly AuState[] = ["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA"];

/** Full names, for display. */
export const AU_STATE_NAMES: Readonly<Record<AuState, string>> = {
  ACT: "Australian Capital Territory",
  NSW: "New South Wales",
  NT: "Northern Territory",
  QLD: "Queensland",
  SA: "South Australia",
  TAS: "Tasmania",
  VIC: "Victoria",
  WA: "Western Australia",
};

const ALIASES: Record<string, AuState> = {
  NEWSOUTHWALES: "NSW",
  VICTORIA: "VIC",
  QUEENSLAND: "QLD",
  SOUTHAUSTRALIA: "SA",
  WESTERNAUSTRALIA: "WA",
  WESTAUSTRALIA: "WA",
  TASMANIA: "TAS",
  TASSIE: "TAS",
  NORTHERNTERRITORY: "NT",
  AUSTRALIANCAPITALTERRITORY: "ACT",
};

/**
 * Read an Australia Post state from loose input: "qld", "Q.L.D.", "Queensland",
 * "Western Australia". Returns undefined for anything else, including "OT" and "JBT".
 */
export function parseState(input: string): AuState | undefined {
  const key = input.toUpperCase().replace(/[^A-Z]/g, "");
  if ((AU_STATES as readonly string[]).includes(key)) return key as AuState;
  return ALIASES[key];
}

const TERRITORY_ALIASES: Record<string, StateCode> = {
  OT: "OT",
  OTHERTERRITORIES: "OT",
  JBT: "JBT",
  JERVISBAYTERRITORY: "JBT",
};

/** Like {@link parseState}, but also reads "OT" and "JBT" (and their names). */
export function parseStateCode(input: string): StateCode | undefined {
  return parseState(input) ?? TERRITORY_ALIASES[input.toUpperCase().replace(/[^A-Z]/g, "")];
}

/** An external territory or Jervis Bay, which G-NAF and the ABS file under "OT". */
export type ExternalTerritory = "JBT" | "CX" | "CC" | "NF";

/** Names of the territories G-NAF and the ABS call "OT". */
export const EXTERNAL_TERRITORY_NAMES: Readonly<Record<ExternalTerritory, string>> = {
  JBT: "Jervis Bay Territory",
  CX: "Christmas Island",
  CC: "Cocos (Keeling) Islands",
  NF: "Norfolk Island",
};

// Australia Post's locality names in Jervis Bay Territory (postcode 2540).
const JERVIS_BAY = ["HMAS CRESWELL", "JERVIS BAY", "WRECK BAY"];

/** Upper-case a locality and drop punctuation, for comparing names. */
export function localityKey(name: string): string {
  return name
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The external territory (or Jervis Bay Territory) an address is in, from its postcode and
 * suburb: what G-NAF and the ABS would file as "OT". Undefined for everywhere else.
 */
export function externalTerritory(postcode: string, suburb = ""): ExternalTerritory | undefined {
  if (postcode === "6798") return "CX";
  if (postcode === "6799") return "CC";
  if (postcode === "2899") return "NF";
  if (postcode === "2540" && JERVIS_BAY.includes(localityKey(suburb))) return "JBT";
  return undefined;
}
