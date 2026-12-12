import { normaliseBsb } from "./bsb";

/**
 * Payment streams a BSB takes part in, as coded in AusPayNet's BSB files:
 * P paper (cheques), E electronic (direct entry), H high value, N real time (New Payments Platform).
 */
export type PaymentStream = "P" | "E" | "H" | "N";

/** Whether a branch is open, or AusPayNet lists it as closed or merged into another BSB. */
export type BsbStatus = "open" | "closed" | "merged";

/** The kind of change in an AusPayNet BSB update file. */
export type BsbChange = "add" | "change" | "delete";

/** One BSB from AusPayNet's BSB directory. */
export interface BsbDirectoryEntry {
  /** The BSB as NNN-NNN. */
  readonly bsb: string;
  /** Institution mnemonic, e.g. "CBA". */
  readonly mnemonic: string;
  /** Branch name. AusPayNet uses "Closed" or "Merged" here for branches that no longer operate. */
  readonly name: string;
  readonly address: string;
  readonly suburb: string;
  readonly state: string;
  readonly postcode: string;
  readonly streams: readonly PaymentStream[];
  readonly status: BsbStatus;
  /** The BSB to use instead, when the address says "Refer to BSB NNN-NNN". */
  readonly referTo: string | null;
  /** Only in update files: whether the BSB was added, changed or deleted. */
  readonly change?: BsbChange;
}

/** A loaded BSB directory. */
export interface BsbDirectory {
  /** Number of BSBs in the directory. */
  readonly size: number;
  /** Find a BSB, written as NNNNNN, NNN-NNN or NNN NNN. Returns null if it is not listed. */
  lookup(bsb: string): BsbDirectoryEntry | null;
  /** Every entry, in the order given. */
  entries(): readonly BsbDirectoryEntry[];
}

const CHANGES: Readonly<Record<string, BsbChange>> = { ADD: "add", CHG: "change", DEL: "delete" };

/** Lines that describe a file rather than a BSB: report headers, trailers and column headings. */
const NON_DATA = /^(HEADER RECORD|TRAILER RECORD|Update Report|Ind\.\t|"?BSB"?[,\t])/i;

/**
 * Parse one of AusPayNet's BSB directory files. AusPayNet publishes these at
 * https://auspaynet.com.au/BSBLinks and updates them on the first business day of each month.
 *
 * Reads all four text layouts:
 * - the full directory as CSV (BSBDirectoryFull.csv, BSBDirectoryFullIncludingNPP.csv),
 * - the full directory as fixed-width text (BSBDirectoryFull.txt and its NPP version),
 * - the monthly update as CSV, whose rows start with ADD, CHG or DEL,
 * - the monthly update as tab-separated text.
 *
 * Throws an Error naming the line if a line cannot be read.
 */
export function parseBsbDirectory(text: string): BsbDirectoryEntry[] {
  const entries: BsbDirectoryEntry[] = [];
  const lines = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  lines.forEach((line, index) => {
    if (line.trim() === "" || NON_DATA.test(line)) return;
    const entry = parseLine(line);
    if (entry === null) {
      throw new Error(`BSB directory line ${index + 1}: not a BSB record: ${JSON.stringify(line)}`);
    }
    entries.push(entry);
  });
  return entries;
}

/** Build a directory for fast lookups. A later entry for the same BSB replaces an earlier one. */
export function createBsbDirectory(entries: Iterable<BsbDirectoryEntry>): BsbDirectory {
  const byBsb = new Map<string, BsbDirectoryEntry>();
  for (const entry of entries) byBsb.set(entry.bsb, entry);
  return {
    get size() {
      return byBsb.size;
    },
    lookup(bsb) {
      const normal = normaliseBsb(bsb);
      return normal === null ? null : (byBsb.get(normal) ?? null);
    },
    entries() {
      return [...byBsb.values()];
    },
  };
}

function parseLine(line: string): BsbDirectoryEntry | null {
  const change = CHANGES[line.slice(0, 3)];
  if (change !== undefined && (line[3] === "," || line[3] === "\t")) {
    const fields = line[3] === "," ? splitCsv(line) : line.split("\t");
    if (fields.length < 9) return null;
    const [, mnemonic, bsb, name, address, suburb, state, postcode, streams] = fields;
    return build([bsb, mnemonic, name, address, suburb, state, postcode, streams], change);
  }
  if (line.startsWith('"') || line[7] === ",") {
    const fields = splitCsv(line);
    return fields.length < 8 ? null : build(fields, undefined);
  }
  // Fixed-width text: BSB 7, mnemonic 3, name 35, address 35, suburb 20, state 3, postcode 4,
  // then the payment streams.
  if (line.length < 107) return null;
  return build(
    [
      line.slice(0, 7),
      line.slice(7, 10),
      line.slice(10, 45),
      line.slice(45, 80),
      line.slice(80, 100),
      line.slice(100, 103),
      line.slice(103, 107),
      line.slice(107),
    ],
    undefined,
  );
}

function build(
  fields: readonly (string | undefined)[],
  change: BsbChange | undefined,
): BsbDirectoryEntry | null {
  const [
    rawBsb = "",
    mnemonic = "",
    name = "",
    address = "",
    suburb = "",
    state = "",
    postcode = "",
  ] = fields.map((field) => field?.trim());
  const bsb = normaliseBsb(rawBsb);
  if (bsb === null) return null;
  const streams = [...(fields[7] ?? "").toUpperCase()].filter(isStream);
  const refer = /refer(?:\s+to)?(?:\s+bsb)?\s+(\d{3}-?\d{3})/i.exec(address);
  const entry: BsbDirectoryEntry = {
    bsb,
    mnemonic,
    name,
    address,
    suburb,
    state,
    postcode,
    streams,
    status: /merged$/i.test(name) ? "merged" : /closed\)?$/i.test(name) ? "closed" : "open",
    referTo: refer?.[1] === undefined ? null : normaliseBsb(refer[1]),
  };
  return change === undefined ? entry : { ...entry, change };
}

function isStream(char: string): char is PaymentStream {
  return char === "P" || char === "E" || char === "H" || char === "N";
}

/** Split one CSV line. Handles quoted fields and doubled quotes; fields cannot span lines. */
function splitCsv(line: string): string[] {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line.charAt(i);
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      fields.push(field);
      field = "";
    } else {
      field += char;
    }
  }
  fields.push(field);
  return fields;
}
