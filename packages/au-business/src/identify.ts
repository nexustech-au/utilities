import { formatAbn, formatAcn, formatGstBranchNumber, isValidAbn, isValidAcn } from "./au";
import { stripIdentifier } from "./digits";
import { isValidGtin, isValidNzbn } from "./gs1";
import { formatIrdNumber, isValidIrdNumber } from "./nz";

/** The identifiers that {@link identify} recognises. */
export type IdentifierType =
  | "abn"
  | "gst-branch"
  | "acn"
  | "arbn"
  | "arsn"
  | "nzbn"
  | "ird"
  | "gtin8"
  | "gtin12"
  | "gtin13"
  | "gtin14";

/** One identifier a string could be. */
export interface IdentifierMatch {
  type: IdentifierType;
  /** The digits only. */
  value: string;
  /** The usual display format. */
  formatted: string;
}

const LABELS = ["ABN", "ACN", "ARBN", "ARSN", "NZBN", "IRD", "GST", "GTIN", "EAN", "UPC", "GLN"];

/**
 * Say which identifiers a string could be. Every match passes its length and
 * check-digit tests; a string can match several (a valid ACN is also a valid
 * ARBN and ARSN, an NZBN is also a GTIN-13, and a GST branch number may also
 * be a GTIN-14). Returns an empty array when
 * nothing matches. The most likely business identifier comes first.
 *
 * It never puts back dropped leading zeros: "4085616" matches nothing, though
 * it may be ACN 004 085 616. A short number could be many things, so use
 * `restoreAcn` or `restoreGln` only when you already know what the
 * value is.
 */
export function identify(input: string): IdentifierMatch[] {
  const value = stripIdentifier(input, LABELS);
  const matches: IdentifierMatch[] = [];
  if (!/^\d+$/.test(value)) return matches;

  if (value.length === 11 && isValidAbn(value)) {
    matches.push({ type: "abn", value, formatted: formatAbn(value) as string });
  }
  const branch = value.length === 14 ? formatGstBranchNumber(value) : null;
  if (branch !== null) matches.push({ type: "gst-branch", value, formatted: branch });
  if (value.length === 9 && isValidAcn(value)) {
    const formatted = formatAcn(value) as string;
    matches.push({ type: "acn", value, formatted });
    matches.push({ type: "arbn", value, formatted });
    matches.push({ type: "arsn", value, formatted });
  }
  if (value.length === 13 && isValidNzbn(value)) {
    matches.push({ type: "nzbn", value, formatted: value });
  }
  if ((value.length === 8 || value.length === 9) && isValidIrdNumber(value)) {
    const formatted = formatIrdNumber(value) as string;
    matches.push({
      type: "ird",
      value: formatted.replaceAll("-", "").replace(/^0/, ""),
      formatted,
    });
  }
  for (const length of [8, 12, 13, 14] as const) {
    if (value.length === length && isValidGtin(value, length)) {
      matches.push({ type: `gtin${length}`, value, formatted: value });
    }
  }
  return matches;
}
