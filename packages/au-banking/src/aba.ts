/**
 * ABA files: the Australian direct entry (BECS, also called Cemtex) file format.
 *
 * Field layout follows the banks' published specifications:
 * - Westpac, "Australian Direct Entry import file format", effective June 2026
 *   https://www.westpac.com.au/content/dam/public/wbc/documents/pdf/col/olpimportaude.pdf
 * - NAB, "File Specifications: Australian Direct Entry Payments and Dishonour report"
 *   https://www.nab.com.au/content/dam/nab/documents/guides/banking/nab-connect-australian-direct-entry-payments-and-dishonour-report.pdf
 * - Bank of Queensland, "Direct Entry File Specification"
 *   https://boq.com.au/content/dam/boq/files/help-and-support/internet-and-apps/direct-entry-file-specification.pdf
 */

import { normaliseAccountNumber } from "./account";
import { normaliseBsb } from "./bsb";

/** Every ABA record is exactly this many characters, not counting the line ending. */
export const ABA_RECORD_LENGTH = 120;

/** Largest amount that fits the 10-digit amount and total fields, in cents. */
export const MAX_ABA_AMOUNT = 9_999_999_999;

/** Largest withholding tax that fits the 8-digit field, in cents. */
export const MAX_WITHHOLDING_TAX = 99_999_999;

/** Industry standard direct entry transaction codes, as listed by Westpac and NAB. */
export const ABA_TRANSACTION_CODES = {
  13: "Externally initiated debit items",
  50: "Externally initiated credit items, except those with codes 51 to 57",
  51: "Australian Government security interest",
  52: "Basic family payments / additional family payment",
  53: "Pay",
  54: "Pension",
  55: "Allotment",
  56: "Dividend",
  57: "Debenture / note interest",
} as const;

/** A direct entry transaction code. 13 is a debit; 50 to 57 are credits. */
export type AbaTransactionCode = keyof typeof ABA_TRANSACTION_CODES;

/**
 * The indicator in position 18 of a detail record.
 * - " " (blank): none.
 * - "N": new or varied BSB, account or name details.
 * - "T": a drawing under a Transaction Negotiation Authority (listed by NAB).
 * - "W": withholding tax; dividend paid to a resident of a country with a double tax agreement.
 * - "X": withholding tax; dividend paid to a resident of any other country.
 * - "Y": withholding tax; interest paid to any non-resident.
 */
export type AbaIndicator = " " | "N" | "T" | "W" | "X" | "Y";

/** The descriptive record (type 0) at the top of the file. */
export interface AbaHeader {
  /** Reel sequence number, 1 to 99. Defaults to 1. */
  readonly reelSequence?: number;
  /** Your bank's 3-letter financial institution abbreviation, e.g. "CBA", "WBC", "NAB", "ANZ". */
  readonly bank: string;
  /** User preferred specification: the name your bank registered for you. Up to 26 characters. */
  readonly userName: string;
  /** Direct entry user ID (APCA user ID), up to 6 digits. */
  readonly userId: string | number;
  /** Description of the entries, e.g. "PAYROLL". Up to 12 characters. */
  readonly description: string;
  /**
   * Date to process the file. An ISO date string ("2026-12-15") is used as written, with no time
   * zone conversion. A Date uses its local calendar date. Years 2000 to 2099 only.
   */
  readonly processingDate: Date | string;
  /**
   * Time to process, as HHmm, in positions 81 to 84. Not part of the Westpac, NAB or BOQ
   * specifications, which leave these positions blank; only set it if your bank asks for it.
   */
  readonly time?: string;
}

/** One payment or debit: a detail record (type 1). */
export interface AbaTransaction {
  /** BSB of the account to credit or debit. */
  readonly bsb: string;
  /** Account to credit or debit: up to 9 digits. Spaces and hyphens are removed. */
  readonly account: string;
  /** Title of the account. Up to 32 characters. */
  readonly accountName: string;
  /** Amount in cents: a whole number from 1 to 9,999,999,999. */
  readonly amount: number;
  /** Lodgement reference, shown on the payee's statement. Up to 18 characters. */
  readonly reference: string;
  /** Defaults to 50 (general credit). */
  readonly transactionCode?: AbaTransactionCode;
  /** Defaults to blank. Must be W, X or Y when withholdingTax is more than zero. */
  readonly indicator?: AbaIndicator;
  /** Your BSB, used to trace or return the entry. Defaults to options.trace.bsb. */
  readonly traceBsb?: string;
  /** Your account, used to trace or return the entry. Defaults to options.trace.account. */
  readonly traceAccount?: string;
  /** Name of the remitter (you), shown on the payee's statement. Up to 16 characters. */
  readonly remitterName?: string;
  /** Withholding tax in cents, up to 99,999,999. Defaults to 0. */
  readonly withholdingTax?: number;
}

/** Options for createAbaFile and abaDetailRecord. */
export interface AbaOptions {
  /** Cut text that is too long instead of throwing. Defaults to false. */
  readonly truncate?: boolean;
  /** Convert text fields to upper case. Defaults to false; the BECS character set allows lower case. */
  readonly uppercase?: boolean;
  /** Line ending after each record. Defaults to CRLF. */
  readonly lineEnding?: "\r\n" | "\n";
  /** Trace BSB and account for transactions that do not set their own. */
  readonly trace?: { readonly bsb: string; readonly account: string };
  /** Remitter name for transactions that do not set their own. */
  readonly remitterName?: string;
}

/**
 * A balancing record: one last detail record to your own account that makes the file's credits
 * equal its debits. BOQ and Commonwealth Bank (CommBiz) ask for self-balanced files; NAB accepts
 * them; Westpac's guide does not mention them. Ask your bank.
 */
export interface AbaBalance {
  readonly bsb: string;
  readonly account: string;
  readonly accountName: string;
  /** Defaults to the header description. */
  readonly reference?: string;
  /** Defaults to options.remitterName. */
  readonly remitterName?: string;
}

/** Everything createAbaFile needs. */
export interface AbaFileInput extends AbaOptions {
  readonly header: AbaHeader;
  readonly transactions: readonly AbaTransaction[];
  readonly balance?: AbaBalance;
}

/** The header of a parsed file. */
export interface AbaParsedHeader {
  readonly reelSequence: number;
  readonly bank: string;
  readonly userName: string;
  /** Six digits, as in the file. */
  readonly userId: string;
  readonly description: string;
  /** ISO date. The file has a 2-digit year, read as 2000 to 2099. */
  readonly processingDate: string;
  /** HHmm, if positions 81 to 84 hold a time. */
  readonly time?: string;
}

/** A detail record from a parsed file, with every field filled in. */
export interface AbaParsedTransaction extends AbaTransaction {
  readonly transactionCode: AbaTransactionCode;
  readonly indicator: AbaIndicator;
  readonly traceBsb: string;
  readonly traceAccount: string;
  readonly remitterName: string;
  readonly withholdingTax: number;
}

/** The file total record (type 7) of a parsed file. */
export interface AbaTotals {
  readonly netTotal: number;
  readonly creditTotal: number;
  readonly debitTotal: number;
  readonly count: number;
}

/** Something wrong in a file that parseAbaFile could still read. */
export interface AbaIssue {
  /** Line number, from 1. */
  readonly line: number;
  readonly field: string;
  readonly message: string;
}

/** The result of parseAbaFile. */
export interface AbaFile {
  readonly header: AbaParsedHeader;
  readonly transactions: AbaParsedTransaction[];
  /** The totals as written in the file's type 7 record. */
  readonly totals: AbaTotals;
  /** Problems found when strict is false. Empty when the file is clean. */
  readonly issues: AbaIssue[];
}

/** Thrown for a value that cannot go in, or be read from, an ABA file. */
export class AbaError extends Error {
  /** The field at fault, e.g. "bsb" or "header.userName". */
  readonly field: string;
  /** Index of the transaction at fault, when there is one. */
  readonly index: number | undefined;
  /** Line number in the file (from 1), when parsing. */
  readonly line: number | undefined;

  constructor(message: string, field: string, index?: number, line?: number) {
    super(message);
    this.name = "AbaError";
    this.field = field;
    this.index = index;
    this.line = line;
  }
}

/**
 * Characters allowed in text fields: the BECS character set as listed by Westpac, NAB and BOQ.
 * Letters, digits, space and + - @ ! ^ $ % & ' ( ) * . / # = : ; ? , [ ] _
 */
const BECS_CHARACTER = /[A-Za-z0-9 +\-@!^$%&'()*./#=:;?,[\]_]/;

const INDICATORS: readonly string[] = [" ", "N", "T", "W", "X", "Y"];
const WITHHOLDING_INDICATORS: readonly string[] = ["W", "X", "Y"];

/** Where a value came from, for error messages. */
interface Place {
  readonly prefix: string;
  readonly index?: number;
}

function fail(place: Place, field: string, message: string): never {
  const name = place.prefix + field;
  throw new AbaError(`${name}: ${message}`, name, place.index);
}

function isDebit(code: AbaTransactionCode): boolean {
  return code === 13;
}

function text(
  value: string | undefined,
  width: number,
  field: string,
  place: Place,
  options: AbaOptions,
): string {
  if (value === undefined || value.trim() === "") fail(place, field, "is required");
  let result = value.trim();
  if (options.uppercase) result = result.toUpperCase();
  for (const char of result) {
    if (!BECS_CHARACTER.test(char)) {
      fail(place, field, `${JSON.stringify(char)} is not in the BECS character set`);
    }
  }
  if (result.length > width) {
    if (!options.truncate) {
      fail(place, field, `${JSON.stringify(result)} is longer than ${width} characters`);
    }
    result = result.slice(0, width).trimEnd();
  }
  return result.padEnd(width, " ");
}

/** 9999999999 as 9,999,999,999, without relying on Intl. */
function grouped(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+$)/g, ",");
}

function number(
  value: number,
  width: number,
  min: number,
  max: number,
  field: string,
  place: Place,
): string {
  if (!Number.isSafeInteger(value)) fail(place, field, `${value} is not a whole number`);
  if (value < min || value > max)
    fail(place, field, `${value} must be from ${min} to ${grouped(max)}`);
  return String(value).padStart(width, "0");
}

function bsb(value: string | undefined, field: string, place: Place): string {
  const normal = value === undefined ? null : normaliseBsb(value);
  if (normal === null) fail(place, field, `${JSON.stringify(value)} is not a valid BSB (NNN-NNN)`);
  return normal;
}

function account(value: string | undefined, field: string, place: Place): string {
  const digits = value === undefined ? null : normaliseAccountNumber(value);
  if (digits === null) fail(place, field, `${JSON.stringify(value)} must be digits`);
  if (digits.length > 9) fail(place, field, `${JSON.stringify(value)} is longer than 9 digits`);
  if (!/[1-9]/.test(digits)) fail(place, field, "must not be all zeros");
  return digits.padStart(9, " ");
}

function detail(tx: AbaTransaction, place: Place, options: AbaOptions): string {
  const code = tx.transactionCode ?? 50;
  if (!(code in ABA_TRANSACTION_CODES)) {
    fail(place, "transactionCode", `${code} is not a direct entry transaction code`);
  }
  const indicator = tx.indicator ?? " ";
  if (!INDICATORS.includes(indicator)) {
    fail(place, "indicator", `${JSON.stringify(indicator)} must be blank, N, T, W, X or Y`);
  }
  const tax = tx.withholdingTax ?? 0;
  const taxField = number(tax, 8, 0, MAX_WITHHOLDING_TAX, "withholdingTax", place);
  if (tax > 0 && !WITHHOLDING_INDICATORS.includes(indicator)) {
    fail(place, "indicator", "must be W, X or Y when withholdingTax is more than zero");
  }
  const record =
    "1" +
    bsb(tx.bsb, "bsb", place) +
    account(tx.account, "account", place) +
    indicator +
    String(code) +
    number(tx.amount, 10, 1, MAX_ABA_AMOUNT, "amount", place) +
    text(tx.accountName, 32, "accountName", place, options) +
    text(tx.reference, 18, "reference", place, options) +
    bsb(tx.traceBsb ?? options.trace?.bsb, "traceBsb", place) +
    account(tx.traceAccount ?? options.trace?.account, "traceAccount", place) +
    text(tx.remitterName ?? options.remitterName, 16, "remitterName", place, options) +
    taxField;
  return record;
}

/**
 * Make one detail record (type 1): a single payment line, 120 characters, without a line ending.
 * Throws an AbaError naming the field if a value cannot go in the record.
 */
export function abaDetailRecord(transaction: AbaTransaction, options: AbaOptions = {}): string {
  return detail(transaction, { prefix: "" }, options);
}

function processingDate(value: Date | string, place: Place): string {
  let year: number;
  let month: number;
  let day: number;
  if (typeof value === "string") {
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
    if (!match) fail(place, "processingDate", `${JSON.stringify(value)} is not an ISO date`);
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
      fail(place, "processingDate", `${value} is not a real date`);
    }
  } else {
    if (Number.isNaN(value.getTime())) fail(place, "processingDate", "is an invalid Date");
    year = value.getFullYear();
    month = value.getMonth() + 1;
    day = value.getDate();
  }
  if (year < 2000 || year > 2099) fail(place, "processingDate", "year must be from 2000 to 2099");
  const two = (n: number) => String(n).padStart(2, "0");
  return two(day) + two(month) + two(year % 100);
}

function descriptive(header: AbaHeader, options: AbaOptions): string {
  const place: Place = { prefix: "header." };
  const reel = number(header.reelSequence ?? 1, 2, 1, 99, "reelSequence", place);
  const bank = String(header.bank).toUpperCase();
  if (!/^[A-Z][A-Z&]{2}$/.test(bank)) {
    fail(place, "bank", `${JSON.stringify(header.bank)} must be a 3-letter abbreviation like CBA`);
  }
  const userId = String(header.userId);
  if (!/^\d{1,6}$/.test(userId))
    fail(place, "userId", `${JSON.stringify(userId)} must be 1 to 6 digits`);
  let time = "    ";
  if (header.time !== undefined) {
    if (!/^([01]\d|2[0-3])[0-5]\d$/.test(header.time)) {
      fail(place, "time", `${JSON.stringify(header.time)} must be HHmm`);
    }
    time = header.time;
  }
  return (
    "0" +
    " ".repeat(17) +
    reel +
    bank +
    " ".repeat(7) +
    text(header.userName, 26, "userName", place, options) +
    userId.padStart(6, "0") +
    text(header.description, 12, "description", place, options) +
    processingDate(header.processingDate, place) +
    time +
    " ".repeat(36)
  );
}

function total(value: number, field: string): string {
  if (value > MAX_ABA_AMOUNT) {
    throw new AbaError(`${field}: ${value} is too large for the 10-digit total field`, field);
  }
  return String(value).padStart(10, "0");
}

/**
 * Make an ABA file: a descriptive record, one detail record per transaction, an optional
 * balancing record, and the file total record. Each record is 120 characters followed by the line
 * ending (CRLF by default), including the last.
 * Throws an AbaError naming the field and transaction index if any value cannot go in the file.
 */
export function createAbaFile(input: AbaFileInput): string {
  const { header, transactions, balance } = input;
  if (transactions.length === 0) {
    throw new AbaError("transactions: a file needs at least one transaction", "transactions");
  }
  const records = [descriptive(header, input)];
  let credits = 0;
  let debits = 0;
  transactions.forEach((tx, index) => {
    records.push(detail(tx, { prefix: `transactions[${index}].`, index }, input));
    if (isDebit(tx.transactionCode ?? 50)) debits += tx.amount;
    else credits += tx.amount;
  });
  if (balance !== undefined && credits !== debits) {
    const amount = Math.abs(credits - debits);
    const code: AbaTransactionCode = credits > debits ? 13 : 50;
    const record: AbaTransaction = {
      bsb: balance.bsb,
      account: balance.account,
      accountName: balance.accountName,
      amount,
      reference: balance.reference ?? header.description,
      transactionCode: code,
      traceBsb: input.trace?.bsb ?? balance.bsb,
      traceAccount: input.trace?.account ?? balance.account,
      remitterName: balance.remitterName ?? input.remitterName,
    };
    records.push(detail(record, { prefix: "balance." }, input));
    if (code === 13) debits += amount;
    else credits += amount;
  }
  const count = records.length - 1;
  if (count > 999_999)
    throw new AbaError("transactions: more than 999,999 records", "transactions");
  records.push(
    "7999-999" +
      " ".repeat(12) +
      total(Math.abs(credits - debits), "netTotal") +
      total(credits, "creditTotal") +
      total(debits, "debitTotal") +
      " ".repeat(24) +
      String(count).padStart(6, "0") +
      " ".repeat(40),
  );
  const ending = input.lineEnding ?? "\r\n";
  return records.map((record) => record + ending).join("");
}

/** Options for parseAbaFile. */
export interface AbaParseOptions {
  /** Throw on the first issue. Defaults to true. With false, issues are listed in the result. */
  readonly strict?: boolean;
}

/**
 * Read an ABA file back into objects and check it: record lengths, field formats, the character
 * set, and the type 7 totals and count against the detail records.
 * Accepts CRLF, LF, CR or LFCR line endings.
 * Throws an AbaError if the file cannot be read at all (records out of order, fields that
 * should be numbers are not). Other problems throw too, unless strict is false: then they are
 * returned in issues.
 */
export function parseAbaFile(text: string, options: AbaParseOptions = {}): AbaFile {
  const strict = options.strict ?? true;
  const lines = text.split(/\r\n|\n\r|\r|\n/);
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const issues: AbaIssue[] = [];
  const issue = (line: number, field: string, message: string, index?: number): void => {
    if (strict) throw new AbaError(`line ${line}: ${field}: ${message}`, field, index, line);
    issues.push({ line, field, message });
  };
  const broken = (line: number, field: string, message: string, index?: number): never => {
    throw new AbaError(`line ${line}: ${field}: ${message}`, field, index, line);
  };

  const records = lines.map((record, i) => {
    if (record.length > ABA_RECORD_LENGTH) {
      broken(i + 1, "record", `is ${record.length} characters; records are ${ABA_RECORD_LENGTH}`);
    }
    if (record.length < ABA_RECORD_LENGTH) {
      issue(i + 1, "record", `is ${record.length} characters; records are ${ABA_RECORD_LENGTH}`);
    }
    return record.padEnd(ABA_RECORD_LENGTH, " ");
  });

  const first = records[0];
  const last = records[records.length - 1];
  if (first === undefined || last === undefined || records.length < 3) {
    return broken(
      records.length,
      "file",
      "needs a type 0, at least one type 1 and a type 7 record",
    );
  }
  if (first[0] !== "0") broken(1, "recordType", "the first record must be type 0");
  if (last[0] !== "7") broken(records.length, "recordType", "the last record must be type 7");

  const blank = (line: number, record: string, from: number, to: number, field: string) => {
    if (record.slice(from - 1, to).trim() !== "") {
      issue(line, field, `positions ${from} to ${to} must be blank`);
    }
  };
  const digits = (line: number, value: string, field: string, index?: number): number => {
    if (!/^\d+$/.test(value)) broken(line, field, `${JSON.stringify(value)} must be digits`, index);
    return Number(value);
  };
  const checkText = (line: number, value: string, field: string, index?: number): string => {
    if (value.trim() === "") issue(line, field, "must not be blank", index);
    for (const char of value) {
      if (!BECS_CHARACTER.test(char)) {
        issue(line, field, `${JSON.stringify(char)} is not in the BECS character set`, index);
        break;
      }
    }
    return value.trimEnd();
  };
  const checkBsb = (line: number, value: string, field: string, index?: number): string => {
    if (!/^\d{3}-\d{3}$/.test(value))
      issue(line, field, `${JSON.stringify(value)} is not NNN-NNN`, index);
    return value;
  };
  const checkAccount = (line: number, value: string, field: string, index?: number): string => {
    if (!/^[A-Za-z0-9 -]*$/.test(value) || !/[1-9A-Za-z]/.test(value)) {
      issue(line, field, `${JSON.stringify(value)} is not a valid account number`, index);
    }
    return value.trim();
  };

  // Descriptive record.
  blank(1, first, 2, 18, "header");
  blank(1, first, 24, 30, "header");
  blank(1, first, 85, 120, "header");
  const timeField = first.slice(80, 84);
  if (timeField.trim() !== "" && !/^([01]\d|2[0-3])[0-5]\d$/.test(timeField)) {
    issue(1, "header.time", `${JSON.stringify(timeField)} must be blank or HHmm`);
  }
  const dateField = first.slice(74, 80);
  const date = /^(\d\d)(\d\d)(\d\d)$/.exec(dateField);
  const processingDate = date ? `20${date[3]}-${date[2]}-${date[1]}` : "";
  const check = new Date(`${processingDate}T00:00:00Z`);
  if (!date || Number.isNaN(check.getTime()) || check.getUTCDate() !== Number(date[1])) {
    broken(1, "header.processingDate", `${JSON.stringify(dateField)} is not a DDMMYY date`);
  }
  const header: AbaParsedHeader = {
    reelSequence: digits(1, first.slice(18, 20), "header.reelSequence"),
    bank: checkText(1, first.slice(20, 23), "header.bank"),
    userName: checkText(1, first.slice(30, 56), "header.userName"),
    userId: String(digits(1, first.slice(56, 62), "header.userId")).padStart(6, "0"),
    description: checkText(1, first.slice(62, 74), "header.description"),
    processingDate,
    ...(timeField.trim() === "" ? {} : { time: timeField }),
  };

  // Detail records.
  let credits = 0;
  let debits = 0;
  const transactions = records.slice(1, -1).map((record, index): AbaParsedTransaction => {
    const line = index + 2;
    if (record[0] !== "1")
      broken(line, "recordType", "records between the first and last must be type 1", index);
    const code = digits(line, record.slice(18, 20), "transactionCode", index) as AbaTransactionCode;
    if (!(code in ABA_TRANSACTION_CODES)) {
      issue(line, "transactionCode", `${code} is not a direct entry transaction code`, index);
    }
    const indicator = record.charAt(17) as AbaIndicator;
    if (!INDICATORS.includes(indicator)) {
      issue(
        line,
        "indicator",
        `${JSON.stringify(indicator)} must be blank, N, T, W, X or Y`,
        index,
      );
    }
    const amount = digits(line, record.slice(20, 30), "amount", index);
    if (amount === 0) issue(line, "amount", "must be more than zero", index);
    if (isDebit(code)) debits += amount;
    else credits += amount;
    return {
      bsb: checkBsb(line, record.slice(1, 8), "bsb", index),
      account: checkAccount(line, record.slice(8, 17), "account", index),
      indicator,
      transactionCode: code,
      amount,
      accountName: checkText(line, record.slice(30, 62), "accountName", index),
      reference: checkText(line, record.slice(62, 80), "reference", index),
      traceBsb: checkBsb(line, record.slice(80, 87), "traceBsb", index),
      traceAccount: checkAccount(line, record.slice(87, 96), "traceAccount", index),
      remitterName: checkText(line, record.slice(96, 112), "remitterName", index),
      withholdingTax: digits(line, record.slice(112, 120), "withholdingTax", index),
    };
  });

  // File total record.
  const n = records.length;
  if (last.slice(1, 8) !== "999-999") issue(n, "totals.bsb", "must be 999-999");
  blank(n, last, 9, 20, "totals");
  blank(n, last, 51, 74, "totals");
  blank(n, last, 81, 120, "totals");
  const totals: AbaTotals = {
    netTotal: digits(n, last.slice(20, 30), "totals.netTotal"),
    creditTotal: digits(n, last.slice(30, 40), "totals.creditTotal"),
    debitTotal: digits(n, last.slice(40, 50), "totals.debitTotal"),
    count: digits(n, last.slice(74, 80), "totals.count"),
  };
  const compare = (field: keyof AbaTotals, expected: number) => {
    if (totals[field] !== expected) {
      issue(n, `totals.${field}`, `file says ${totals[field]}, records add up to ${expected}`);
    }
  };
  compare("creditTotal", credits);
  compare("debitTotal", debits);
  compare("netTotal", Math.abs(credits - debits));
  compare("count", transactions.length);

  return { header, transactions, totals, issues };
}
