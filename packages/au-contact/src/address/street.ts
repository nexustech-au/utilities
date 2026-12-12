// Street lines: street types, units, levels and postal delivery types.
//
// Sources:
// - Street types and abbreviations: G-NAF STREET_TYPE_AUT (Geoscape, G-NAF Data Product
//   Description, November 2026, table 43), which follows AS 4590:2006 road types.
// - Australia Post "Address Presentation Standards": abbreviations for common thoroughfare
//   types (AVE, CRES and BVD differ from G-NAF's AV and CR), complex sub-unit types,
//   floor and level types and postal delivery types. It puts the level and unit on the
//   street line, before the number ("Level 7 17 Jones St"), with no punctuation. We put a
//   comma after each ("Level 7, Unit 2, 17 Jones Street") so the unit and street numbers
//   can't run together; "2/17" is read as "Unit 2, 17".
// - Street suffixes: G-NAF STREET_SUFFIX_AUT (table 50).

/** How street types are written in output. */
export type StreetTypeStyle = "full" | "abbreviated";

// "Full name=ABBREVIATION,other accepted spellings". The abbreviation is the one written
// when abbreviating: Australia Post's where it lists one, otherwise G-NAF's.
const STREET_TYPE_DATA =
  "Access=ACCS;Acre=ACRE;Airwalk=AWLK;Alley=ALLY;Alleyway=ALWY;Amble=AMBL;Annex=ANNEX;" +
  "Approach=APP,APPR;Arcade=ARC;Arterial=ARTL;Artery=ARTY;Avenue=AVE,AV,AVN;Bank=BANK;" +
  "Beach=BCH;Bend=BEND;Boardwalk=BWLK;Boulevard=BVD,BLVD,BLV;Boulevarde=BVDE;Boundary=BDY;" +
  "Bowl=BOWL;Brace=BR;Brae=BRAE;Branch=BRAN;Break=BRK;Bridge=BDGE;Broadwalk=BRDWLK;" +
  "Broadway=BDWY;Brow=BROW;Busway=BSWY;Bypass=BYPA;Byway=BYWY;Causeway=CSWY;Centre=CTR;" +
  "Centreway=CNWY;Chase=CH;Circle=CIR;Circlet=CLT;Circuit=CCT,CIRC;Circus=CRCS;Close=CL;" +
  "Cluster=CLR;Colonnade=CLDE;Common=CMMN;Commons=CMMNS;Concord=CNCD;Concourse=CON;" +
  "Connection=CNTN;Connector=CONR;Copse=CPS;Corner=CNR;Corso=CSO;Course=CRSE;Court=CT,CRT;" +
  "Courtyard=CTYD;Cove=COVE;Crescent=CRES,CR,CRS,CRESC;Crest=CRST;Crook=CRK;Cross=CRSS;" +
  "Crossing=CRSG;Crossover=CRVR;Cruiseway=CUWY;Cul-de-sac=CSAC;Cut=CUT;Cutting=CUTT;" +
  "Dale=DALE;Dash=DASH;Dell=DELL;Dene=DENE;Dip=DIP;Distributor=DSTR;Divide=DIV;Dock=DOCK;" +
  "Domain=DOM;Down=DOWN;Downs=DWNS;Drive=DR,DRV,DVE;Driveway=DVWY;Easement=ESMT;Edge=EDGE;" +
  "Elbow=ELB;End=END;Entrance=ENT;Esplanade=ESP,ESPL;Estate=EST;Expressway=EXP,EXWY;" +
  "Extension=EXTN;Fairway=FAWY;Firebreak=FBRK;Fireline=FLNE;Firetrack=FTRK;Firetrail=FITR;" +
  "Flats=FLTS;Follow=FOLW;Footway=FTWY;Ford=FORD;Foreshore=FSHR;Fork=FORK;Formation=FORM;" +
  "Freeway=FWY;Front=FRNT;Frontage=FRTG;Gap=GAP;Garden=GDN;Gardens=GDNS;Gate=GTE;" +
  "Gateway=GWY;Glade=GLDE;Glen=GLEN;Grange=GRA;Green=GRN;Grove=GR,GRV,GVE;Gully=GLY;" +
  "Harbour=HRBR;Haven=HVN;Heath=HTH;Heights=HTS;Highroad=HIRD;Highway=HWY;Hike=HIKE;" +
  "Hill=HILL;Hills=HILLS;Hollow=HLLW;Hub=HUB;Inlet=INLT;Interchange=INTG;Junction=JNC;" +
  "Key=KEY;Keys=KEYS;Knoll=KNOL;Ladder=LADR;Landing=LDG;Lane=LANE,LN;Laneway=LNWY;" +
  "Lead=LEAD;Leader=LEDR;Line=LINE;Link=LINK;Linkway=LNKWAY;Lookout=LKT;Loop=LOOP;" +
  "Mall=MALL;Manor=MANR;Mart=MART;Maze=MZ;Mead=MEAD;Meander=MNDR;Mew=MEW;Mews=MEWS;" +
  "Mile=MILE;Motorway=MTWY,MWY;Nest=NEST;Nook=NOOK;Outlet=OTLT;Outlook=OTLK;Oval=OVAL;" +
  "Palms=PLMS;Parade=PDE;Paradise=PRDS;Park=PARK;Parkway=PWY,PKWY;Part=PART;Pass=PASS;" +
  "Passage=PSGE;Path=PATH;Pathway=PWAY;Peninsula=PSLA;Perch=PRCH;Piazza=PIAZ;Place=PL,PLC;" +
  "Plaza=PLZA;Pocket=PKT;Point=PNT;Port=PORT;Precinct=PREC;Promenade=PROM;Pursuit=PRST;" +
  "Quad=QUAD;Quadrant=QDRT;Quay=QY;Quays=QYS;Ramble=RMBL;Ramp=RAMP;Range=RNGE;Reach=RCH;" +
  "Reef=REEF;Reserve=RES;Rest=REST;Retreat=RTT;Return=RTN;Ride=RIDE;Ridge=RDGE;Ring=RING;" +
  "Rise=RISE;Rising=RSNG;Road=RD;Roads=RDS;Roadway=RDWY;Rotary=RTY;Round=RND;Route=RTE;" +
  "Row=ROW;Rue=RUE;Run=RUN;Serviceway=SVWY;Shunt=SHUN;Siding=SDNG;Skyline=SKLN;Slope=SLPE;" +
  "Spur=SPUR;Square=SQ;Steps=STPS;Straight=STRT;Strait=STAI;Strand=STRA;Street=ST,STR;" +
  "Strip=STRP;Subway=SBWY;Tarn=TARN;Terrace=TCE,TER,TERR;Thoroughfare=THFR;Throughway=THRU;" +
  "Tollway=TLWY;Top=TOP;Tor=TOR;Track=TRK;Trail=TRL;Tramway=TMWY;Traverse=TVSE;" +
  "Triangle=TRIANGLE;Trunkway=TKWY;Tunnel=TUNL;Turn=TURN;Twist=TWIST;Underpass=UPAS;" +
  "Vale=VALE;Valley=VLLY;Verge=VERGE;Viaduct=VIAD;View=VIEW;Views=VWS;Villa=VLLA;" +
  "Village=VLGE;Villas=VLLS;Vista=VSTA;Vue=VUE;Wade=WADE;Walk=WALK,WLK;Walkway=WKWY;" +
  "Waters=WTRS;Waterway=WTWY;Way=WAY,WY;Wharf=WHRF;Wood=WD;Woods=WDS;Wynd=WYND;Yard=YARD;" +
  "Yards=YARDS";

interface StreetType {
  name: string;
  abbreviation: string;
}

const streetTypes = new Map<string, StreetType>();
for (const entry of STREET_TYPE_DATA.split(";")) {
  const [name = "", spellings = ""] = entry.split("=");
  const [abbreviation = "", ...others] = spellings.split(",");
  const type = { name, abbreviation };
  for (const key of [name.toUpperCase(), abbreviation, ...others]) streetTypes.set(key, type);
}

/** Look up a street type by its name or any accepted abbreviation, ignoring case. */
export function lookupStreetType(word: string): StreetType | undefined {
  return streetTypes.get(word.toUpperCase().replace(/\.$/, ""));
}

const SUFFIXES: Record<string, string> = {
  N: "North",
  NTH: "North",
  NORTH: "North",
  S: "South",
  STH: "South",
  SOUTH: "South",
  E: "East",
  EAST: "East",
  W: "West",
  WEST: "West",
  NE: "North East",
  NW: "North West",
  SE: "South East",
  SW: "South West",
  CN: "Central",
  CENTRAL: "Central",
  EX: "Extension",
  EXTENSION: "Extension",
  LR: "Lower",
  LOWER: "Lower",
  UP: "Upper",
  UPPER: "Upper",
  IN: "Inner",
  INNER: "Inner",
  OT: "Outer",
  OUTER: "Outer",
};

// Complex sub-unit types (Australia Post, G-NAF FLAT_TYPE_AUT) and the words people type.
const FLAT_TYPES: Record<string, string> = {
  UNIT: "Unit",
  U: "Unit",
  APARTMENT: "Apartment",
  APT: "Apartment",
  FLAT: "Flat",
  F: "Flat",
  SUITE: "Suite",
  STE: "Suite",
  SHOP: "Shop",
  VILLA: "Villa",
  VLLA: "Villa",
  TOWNHOUSE: "Townhouse",
  TNHS: "Townhouse",
  OFFICE: "Office",
  OFFC: "Office",
  ROOM: "Room",
  RM: "Room",
  STUDIO: "Studio",
  STU: "Studio",
  PENTHOUSE: "Penthouse",
  PTHS: "Penthouse",
  DUPLEX: "Duplex",
  DUPL: "Duplex",
  COTTAGE: "Cottage",
  CTGE: "Cottage",
  KIOSK: "Kiosk",
  KSK: "Kiosk",
  FACTORY: "Factory",
  FCTY: "Factory",
  FY: "Factory",
  WAREHOUSE: "Warehouse",
  WHSE: "Warehouse",
  STALL: "Stall",
  STLL: "Stall",
  SHED: "Shed",
  SITE: "Site",
  TENANCY: "Tenancy",
  TNCY: "Tenancy",
  BERTH: "Marine Berth",
  MBTH: "Marine Berth",
};

// Floor and level types (Australia Post, G-NAF LEVEL_TYPE_AUT).
const LEVEL_TYPES: Record<string, string> = {
  LEVEL: "Level",
  LVL: "Level",
  LEV: "Level",
  L: "Level",
  FLOOR: "Floor",
  FLR: "Floor",
  FL: "Floor",
};
const LEVEL_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:lower\s+ground(?:\s+floor)?|lg)\b/i, "Lower Ground Floor"],
  [/^(?:upper\s+ground(?:\s+floor)?|ug)\b/i, "Upper Ground Floor"],
  [/^(?:ground(?:\s+floor)?|gf)\b/i, "Ground Floor"],
  [/^(?:mezzanine|mezz)\b/i, "Mezzanine"],
  [/^basement(?:\s+(\d+))?\b/i, "Basement"],
];

// Postal delivery types (Australia Post "Address Presentation Standards", section 14).
const POSTAL: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:g\s*p\s*o)\s*box\s*(?:no\s*)?#?\s*(\w+)$/i, "GPO Box"],
  [/^(?:p\s*o\s*box|po\s*b|post\s+office\s+box|p\s*o\s*b)\s*(?:no\s*)?#?\s*(\w+)$/i, "PO Box"],
  [/^locked\s+(?:mail\s+)?bag\s*(?:no\s*)?#?\s*(\w+)$/i, "Locked Bag"],
  [/^(?:pmb|private\s+mail\s+bag)\s*(?:no\s*)?#?\s*(\w+)$/i, "PMB"],
  [/^private\s+bag\s*(?:no\s*)?#?\s*(\w+)$/i, "Private Bag"],
  [/^(?:rmb|roadside\s+mail\s+(?:box|bag))\s*(\w+)$/i, "RMB"],
  [/^(?:rsd|roadside\s+delivery)\s*(\w+)$/i, "RSD"],
  [/^(?:rms|roadside\s+mail\s+service)\s*(\w+)$/i, "RMS"],
  [/^(?:cmb|community\s+mail\s+bag)\s*(\w+)$/i, "CMB"],
  [/^(?:cma|community\s+mail\s+agent)\s*(\w+)$/i, "CMA"],
  [/^(?:cpa|community\s+postal\s+agent)\s*(\w+)$/i, "CPA"],
  [/^(?:ms|mail\s+service)\s*(\d\w*)$/i, "MS"],
];
const CARE_PO = /^(?:care\s+(?:of\s+)?(?:p\s*o|post\s+office)|c\/-?\s*(?:p\s*o|post\s+office))$/i;

/** A street line split into its parts. */
export interface StreetLine {
  /** What the line holds. */
  kind: "street" | "postal" | "unit" | "other";
  /** "Level 7", "Ground Floor". */
  level?: string;
  /** "Unit 2", "Shop 4". A bare "2/15" is read as "Unit 2". */
  unit?: string;
  /** "15", "15-17", "11B" or "Lot 17". */
  number?: string;
  /** Street name, without its type: "Smith", "St Kilda". */
  name?: string;
  /** Full street type: "Street". */
  type?: string;
  /** Full suffix: "North". */
  suffix?: string;
  /** The postal delivery type and number: "PO Box 123", "Care PO". */
  postal?: string;
  /** The line rebuilt in canonical form. */
  text: string;
}

/** Title-case a word: "SMITH" becomes "Smith", "o'connor" becomes "O'Connor". */
function titleWord(word: string): string {
  return word.toLowerCase().replace(/(^|[-'’])(\p{L})/gu, (_, sep: string, ch: string) => {
    return sep + ch.toUpperCase();
  });
}

/** Title-case text only when it is all one case, so "McDonald" is left alone. */
export function fixCase(text: string): string {
  if (text !== text.toUpperCase() && text !== text.toLowerCase()) return text;
  return text
    .split(" ")
    .map((word) => (/\d/.test(word) ? word.toUpperCase() : titleWord(word)))
    .join(" ");
}

/** Collapse whitespace, drop punctuation Australia Post says to leave out. */
function clean(line: string): string {
  return line
    .normalize("NFKC")
    .replace(/[‐-―]/g, "-")
    .replace(/(\d)\s*-\s*(\d)/g, "$1-$2")
    .replace(/\s*\/\s*/g, "/")
    .replace(/[.,;]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NUMBER = /^(?:(lot)\s+)?(\d+[a-z]?(?:-\d+[a-z]?)?)(?=\s|$)/i;
const SLASH_NUMBER = /^(\w+)\/(\d+[a-z]?(?:-\d+[a-z]?)?)(?=\s|$)/i;

function parseUnitPrefix(s: string): { label: string; rest: string } | undefined {
  const match = /^([a-z]+)\.?\s*([0-9]+[a-z]?|[a-z][0-9]*)(?=[\s/]|$)/i.exec(s);
  if (!match) return undefined;
  const type = FLAT_TYPES[(match[1] ?? "").toUpperCase()];
  const id = match[2] ?? "";
  // A single-letter type ("U", "F") must be followed by a digit, so "F Street" is not a flat.
  if (!type || ((match[1] ?? "").length === 1 && !/^\d/.test(id))) return undefined;
  return {
    label: `${type} ${id.toUpperCase()}`,
    rest: s.slice(match[0].length).replace(/^\//, " "),
  };
}

function parseLevelPrefix(s: string): { label: string; rest: string } | undefined {
  for (const [pattern, label] of LEVEL_WORDS) {
    const match = pattern.exec(s);
    if (match) {
      const text = match[1] ? `${label} ${match[1]}` : label;
      return { label: text, rest: s.slice(match[0].length) };
    }
  }
  const match = /^([a-z]+)\.?\s*(\d+[a-z]?)(?=\s|$)/i.exec(s);
  const type = match && LEVEL_TYPES[(match[1] ?? "").toUpperCase()];
  if (!match || !type) return undefined;
  return { label: `${type} ${(match[2] ?? "").toUpperCase()}`, rest: s.slice(match[0].length) };
}

// The level and unit come first, each followed by a comma: "Level 7, Unit 2, 15 Smith Street".
function render(parts: Omit<StreetLine, "text" | "kind">, style: StreetTypeStyle): string {
  let type = parts.type;
  if (type && style === "abbreviated") {
    type = titleWord(lookupStreetType(type)?.abbreviation ?? type);
  }
  const street = [parts.number, parts.name, type, parts.suffix].filter((part) => part).join(" ");
  return [parts.level, parts.unit, street].filter((part) => part).join(", ");
}

/**
 * Split a street line into level, unit, number, name, type and suffix, or recognise a
 * postal delivery line such as "PO Box 123". The street type is only recognised as the
 * last word of a line that starts with a number (before an optional suffix), so
 * "St Kilda Rd" keeps "St" and a suburb on another line is never touched.
 */
export function parseStreetLine(line: string, style: StreetTypeStyle = "full"): StreetLine {
  const s = clean(line);

  if (CARE_PO.test(s)) return { kind: "postal", postal: "Care PO", text: "Care PO" };
  for (const [pattern, label] of POSTAL) {
    const match = pattern.exec(s);
    if (match) {
      const postal = `${label} ${(match[1] ?? "").toUpperCase()}`;
      return { kind: "postal", postal, text: postal };
    }
  }

  const parts: Omit<StreetLine, "text" | "kind"> = {};
  let rest = s;
  const level = parseLevelPrefix(rest);
  if (level) {
    parts.level = level.label;
    rest = level.rest.trim();
  }
  const unit = parseUnitPrefix(rest);
  if (unit) {
    parts.unit = unit.label;
    rest = unit.rest.trim();
  }

  const slash = parts.unit ? undefined : SLASH_NUMBER.exec(rest);
  const number = slash ?? NUMBER.exec(rest);
  if (!number) {
    if (rest === "" && (parts.level || parts.unit)) {
      return { kind: "unit", ...parts, text: render(parts, style) };
    }
    const text = [parts.level, parts.unit, fixCase(rest)].filter((part) => part).join(", ");
    return { kind: "other", text };
  }
  // A bare "2/15" is unit 2 at number 15.
  if (slash) parts.unit = `Unit ${(slash[1] ?? "").toUpperCase()}`;
  parts.number = slash
    ? (slash[2] ?? "").toUpperCase()
    : `${number[1] ? "Lot " : ""}${(number[2] ?? "").toUpperCase()}`;

  const words = fixCase(rest.slice(number[0].length).trim()).split(" ").filter(Boolean);
  let end = words.length;
  const last = words[end - 1];
  const suffix = last === undefined ? undefined : SUFFIXES[last.toUpperCase()];
  if (suffix && end >= 3 && lookupStreetType(words[end - 2] ?? "")) {
    parts.suffix = suffix;
    end -= 1;
  }
  const typeWord = words[end - 1];
  const type = typeWord === undefined ? undefined : lookupStreetType(typeWord);
  // "15 Esplanade" and "15 The Avenue" are names, not a name and a type.
  const name = words.slice(0, end - 1);
  if (type && name.length > 0 && !(name.length === 1 && name[0]?.toLowerCase() === "the")) {
    parts.type = type.name;
    end -= 1;
  }
  if (end > 0) parts.name = words.slice(0, end).join(" ");
  if (!parts.type && parts.suffix) {
    parts.name = [parts.name, last].filter(Boolean).join(" ");
    delete parts.suffix;
  }
  return { kind: "street", ...parts, text: render(parts, style) };
}

/** Is this line only a level or unit ("Unit 2", "Level 3"), to be joined to the next? */
export function isDesignatorOnly(line: string): boolean {
  return parseStreetLine(line).kind === "unit";
}
