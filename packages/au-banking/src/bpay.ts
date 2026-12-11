/**
 * BPAY biller codes and customer reference numbers (CRNs).
 *
 * BPAY says a CRN is 2 to 20 digits and includes a check digit
 * (https://www.auspayplus.com.au/solutions/bpay-support). Each biller chooses the routine that
 * makes the check digit. BPAY names routines with a rule code of the form WxxMyyyFz (weights,
 * modulus, flags), plus a translation letter for some modulus 11 rules. The tables below come from
 * an older BPAY document as reproduced on the Tcler's Wiki (https://wiki.tcl-lang.org/page/bpay).
 */

/** Shortest CRN BPAY allows, including the check digit. */
export const MIN_CRN_LENGTH = 2;
/** Longest CRN BPAY allows, including the check digit. */
export const MAX_CRN_LENGTH = 20;

/**
 * A check digit routine: "MOD10V01", "MOD10V05", or a BPAY rule code such as "W01M101F3".
 */
export type CrnRoutine = "MOD10V01" | "MOD10V05" | (string & {});

/**
 * Named routines and their rule codes.
 * - MOD10V01 is the Luhn algorithm. BPAY recommends it to billers with no routine of their own.
 * - MOD10V05 weights the digits 1, 2, 3 and so on from the left, and the check digit is the
 *   total modulo 10, with no subtraction. Westpac uses it by default for its billers.
 */
export const CRN_ROUTINES: Readonly<Record<"MOD10V01" | "MOD10V05", string>> = {
  MOD10V01: "W01M101F3",
  MOD10V05: "W04M100F7",
};

interface Rule {
  readonly weights: readonly number[];
  readonly maxDigits: number;
  readonly divideBy: number;
  readonly subtractFrom: number;
  readonly checkLength: number;
  readonly startLeft: boolean;
  /** Y: add the digits of a product over 9. T: keep only its last digit. N: use it as it is. */
  readonly addDigits: "Y" | "T" | "N";
  readonly keepZero: boolean;
  readonly cd10: string;
  readonly cd11: string;
}

const cycle = (pattern: readonly number[], length = 20): number[] =>
  Array.from({ length }, (_, i) => pattern[i % pattern.length] as number);
const range = (from: number, to: number): number[] =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => (from < to ? from + i : from - i));

/** Weights tables, keyed by the two digits after W. Weights are listed left to right. */
const WEIGHTS: Readonly<Record<string, readonly number[]>> = {
  "01": cycle([1, 2]),
  "02": cycle([2, 1]),
  "03": [...cycle([2, 1], 17), 0, 0, 0],
  "04": range(1, 20),
  "05": range(20, 1),
  "06": range(2, 21),
  "07": range(21, 2),
  "08": cycle([2, 1, 7, 4, 5, 3]),
  "09": cycle([3, 2, 7, 6, 5, 4]),
  "10": cycle([3, 2, 9, 8, 7, 4]),
  "11": cycle([3, 5, 2, 4, 6, 1]),
  "12": cycle([3, 7, 1]),
  "13": [6, 2, 7, 5, 3, 2, 8, 6, 2, 7, 5, 3, 2, 8, 6, 2, 7, 5, 3, 2],
  "14": cycle([7, 1, 3]),
  "15": cycle([9, 7, 3, 1]),
  "16": cycle([9, 7, 5, 3, 1]),
  "17": [20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 2, 1, 4, 3],
  "18": range(39, 1).filter((n) => n % 2 === 1),
  "19": [1024, 512, 256, 128, 64, 32, 16, 8, 4, 2],
  "20": [0, 0, 5, 2, 7, 4, 3],
  "21": [0, 0, 7, 6, 9, 2, 3],
  "22": [0, 0, 11, 3, 7, 19, 13],
  "23": [5, 8, 4, 2, 1, 6, 3, 7],
  "24": [6, 9, 7, 5, 3, 8, 4, 2],
  "25": [0, 0, 15, 17, 12, 13, 7, 18, 14, 3],
  "26": [0, 0, 7, 1, 3, 9, 1, 7, 9, 1, 3, 7, 9, 1],
  "27": [1, 6, 7, 2, 9, 4],
  "28": [7, 9, 10, 5, 8, 4, 2],
  "29": [3, 9, 7, 3, 1, 7, 5, 3, 1],
  "30": cycle([13, 11, 7, 5, 3, 2, 1]),
  "31": [10, 7, 8, 4, 6, 3, 5, 2],
  "32": [17, 13, 3, 5, 7],
};

/** Modulus tables: [divide by, subtract from, check digit length]. */
const MODULI: Readonly<Record<string, readonly [number, number, number]>> = {
  "090": [9, 0, 1],
  "091": [9, 9, 1],
  "100": [10, 0, 1],
  "101": [10, 10, 1],
  "102": [10, 9, 1],
  "103": [10, 17, 1],
  "110": [11, 0, 1],
  "111": [11, 11, 1],
  "112": [11, 0, 1],
  "113": [11, 0, 1],
  "130": [13, 0, 2],
  "131": [13, 13, 2],
  "132": [13, 61, 2],
  "970": [97, 0, 2],
  "971": [97, 97, 2],
};

/** Flags: [start from the left, add digits of products over 9, keep a zero check digit]. */
const FLAGS: readonly (readonly [boolean, "Y" | "T" | "N", boolean])[] = [
  [false, "N", false],
  [false, "N", true],
  [false, "Y", false],
  [false, "Y", true],
  [false, "T", false],
  [false, "T", true],
  [true, "N", false],
  [true, "N", true],
  [true, "Y", false],
  [true, "Y", true],
];

/** Modulus 11 translations: what to use instead of a check digit of 10 or 11. */
const TRANSLATIONS: Readonly<Record<string, readonly [string, string]>> = {
  a: ["", ""],
  b: ["", "0"],
  c: ["", "1"],
  d: ["0", ""],
  e: ["0", "1"],
  f: ["0", "10"],
  g: ["1", ""],
  h: ["1", "0"],
  i: ["1", "10"],
  j: ["11", "0"],
  k: ["11", "1"],
  l: ["11", "10"],
};

const MAX_DIGITS: Readonly<Record<string, number>> = {
  "20": 7,
  "21": 7,
  "22": 7,
  "23": 8,
  "24": 8,
  "25": 10,
  "26": 14,
  "27": 6,
  "28": 7,
  "29": 9,
  "31": 8,
  "32": 5,
};

function getRule(routine: CrnRoutine): Rule {
  const code = CRN_ROUTINES[routine as keyof typeof CRN_ROUTINES] ?? routine;
  const match = /^W(\d\d)M(\d{3})F(\d)([a-l])?$/i.exec(code);
  const weights = WEIGHTS[match?.[1] ?? ""];
  const modulus = MODULI[match?.[2] ?? ""];
  const flags = FLAGS[Number(match?.[3])];
  const translation = TRANSLATIONS[match?.[4]?.toLowerCase() ?? "a"];
  if (!match || !weights || !modulus || !flags || !translation) {
    throw new Error(`Unknown BPAY check digit routine: ${JSON.stringify(routine)}`);
  }
  if (match[4] !== undefined && modulus[0] !== 11) {
    throw new Error(`BPAY check digit routine ${code}: translations apply to modulus 11 only`);
  }
  return {
    weights,
    maxDigits: MAX_DIGITS[match[1] as string] ?? weights.length,
    divideBy: modulus[0],
    subtractFrom: modulus[1],
    checkLength: modulus[2],
    startLeft: flags[0],
    addDigits: flags[1],
    keepZero: flags[2],
    cd10: translation[0],
    cd11: translation[1],
  };
}

/** Work out the check digit(s) for a CRN body, or null if the routine cannot make one. */
function checkDigits(body: string, rule: Rule): string | null {
  if (body.length > rule.maxDigits) return null;
  const digits = [...body].map(Number);
  const weights = rule.startLeft ? rule.weights : [...rule.weights].reverse();
  if (!rule.startLeft) digits.reverse();
  let sum = 0;
  digits.forEach((digit, i) => {
    let product = digit * (weights[i] as number);
    if (product > 9 && rule.addDigits === "Y") {
      product = [...String(product)].reduce((total, d) => total + Number(d), 0);
    } else if (product > 9 && rule.addDigits === "T") {
      product %= 10;
    }
    sum += product;
  });
  let check = sum % rule.divideBy;
  if (check !== 0 && rule.subtractFrom !== 0) check = rule.subtractFrom - check;
  else if (check === 0 && !rule.keepZero) check = rule.subtractFrom;
  check = Math.abs(check);
  let text = String(check);
  if (check === 10 && rule.cd10 !== "") text = rule.cd10;
  else if (check === 11 && rule.cd11 !== "") text = rule.cd11;
  if (rule.checkLength === 2) text = text.padStart(2, "0");
  return text.length === rule.checkLength ? text : null;
}

function digitsOnly(value: string): string | null {
  const digits = value.replace(/\s/g, "");
  return /^\d+$/.test(digits) ? digits : null;
}

/**
 * True if the biller code is 3 to 10 digits (spaces are ignored). BPAY does not publish a
 * format rule for biller codes; codes in use are mostly 4 to 6 digits.
 */
export function isValidBillerCode(code: string): boolean {
  const digits = digitsOnly(code);
  return digits !== null && digits.length >= 3 && digits.length <= 10;
}

/**
 * True if the CRN is 2 to 20 digits and its check digit is right for the routine.
 * Spaces are ignored. The default routine is MOD10V01 (Luhn).
 * Throws if the routine is not known.
 */
export function isValidCrn(crn: string, routine: CrnRoutine = "MOD10V01"): boolean {
  const rule = getRule(routine);
  const digits = digitsOnly(crn);
  if (digits === null || digits.length < MIN_CRN_LENGTH || digits.length > MAX_CRN_LENGTH) {
    return false;
  }
  const body = digits.slice(0, -rule.checkLength);
  return body !== "" && checkDigits(body, rule) === digits.slice(-rule.checkLength);
}

/**
 * Work out the check digit(s) for a CRN body with the routine. Spaces are ignored.
 * Throws if the body is not digits, if the routine is not known, or if the routine cannot make
 * a check digit for this body (some modulus 11 routines cannot).
 */
export function crnCheckDigit(base: string, routine: CrnRoutine = "MOD10V01"): string {
  const rule = getRule(routine);
  const digits = digitsOnly(base);
  if (digits === null) throw new Error(`CRN base must be digits: ${JSON.stringify(base)}`);
  const check = checkDigits(digits, rule);
  if (check === null) {
    throw new Error(`BPAY routine ${routine} cannot make a check digit for ${digits}`);
  }
  return check;
}

/**
 * Make a CRN by appending the check digit(s) to the base. The default routine is MOD10V01 (Luhn).
 * Throws if the result would be longer than 20 digits, or for the reasons crnCheckDigit throws.
 */
export function generateCrn(base: string, routine: CrnRoutine = "MOD10V01"): string {
  const check = crnCheckDigit(base, routine);
  const crn = base.replace(/\s/g, "") + check;
  if (crn.length > MAX_CRN_LENGTH) {
    throw new Error(`A CRN can be at most ${MAX_CRN_LENGTH} digits; ${crn} is ${crn.length}`);
  }
  return crn;
}
