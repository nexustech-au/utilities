/** Crockford's Base 32 alphabet: digits, then letters without I, L, O and U. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Each character's value, for decoding: either case, with I and L read as 1 and O as 0. */
const VALUES: ReadonlyMap<string, bigint> = new Map(
  [...ALPHABET, ..."il", ..."o"].flatMap((char): [string, bigint][] => {
    const value = BigInt(
      ALPHABET.indexOf(char.toUpperCase().replace(/[IL]/, "1").replace("O", "0")),
    );
    return [
      [char.toUpperCase(), value],
      [char.toLowerCase(), value],
    ];
  }),
);

const THIRTY_TWO = BigInt(32);
const ZERO = BigInt(0);

export type CrockfordErrorCode =
  | "invalid_value"
  | "invalid_length"
  | "too_long"
  | "invalid_character";

/** Thrown when a value can't be encoded or a string can't be decoded. */
export class CrockfordError extends Error {
  readonly code: CrockfordErrorCode;

  constructor(code: CrockfordErrorCode, message: string) {
    super(message);
    this.name = "CrockfordError";
    this.code = code;
  }
}

function checkLength(length: number | undefined): void {
  if (length !== undefined && !(Number.isInteger(length) && length > 0)) {
    throw new CrockfordError(
      "invalid_length",
      `The length must be a whole number above 0, not ${length}.`,
    );
  }
}

function toBigInt(value: bigint | number | string): bigint {
  if (typeof value === "bigint") {
    if (value >= ZERO) return value;
  } else if (typeof value === "number") {
    if (Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  } else if (/^(?:[0-9]+|0[xX][0-9a-fA-F]+|0[bB][01]+)$/.test(value)) {
    return BigInt(value);
  }
  throw new CrockfordError(
    "invalid_value",
    `${JSON.stringify(typeof value === "bigint" ? value.toString() : value)} is not a whole number of 0 or more. Give a bigint, a safe integer, or a string of decimal digits, 0x and hex digits, or 0b and binary digits.`,
  );
}

/**
 * Writes a whole number in Crockford Base 32, most significant digit first. With a
 * `length`, pads it on the left with `0` to that many characters, and throws if it
 * needs more. The number may be a bigint, a safe integer, or a string: decimal digits,
 * `0x` and hex digits, or `0b` and binary digits, in either case. Leading zeros are
 * ignored.
 *
 * `toCrockford("12345678901", 9)` is `"00BFXR71N"`.
 */
export function toCrockford(value: bigint | number | string, length?: number): string {
  checkLength(length);
  let rest = toBigInt(value);
  let encoded = "";
  do {
    encoded = ALPHABET.charAt(Number(rest % THIRTY_TWO)) + encoded;
    rest /= THIRTY_TWO;
  } while (rest > ZERO);
  if (length === undefined) return encoded;
  if (encoded.length > length) {
    throw new CrockfordError(
      "too_long",
      `${value} needs ${encoded.length} characters in Crockford Base 32, more than the length of ${length}.`,
    );
  }
  return encoded.padStart(length, "0");
}

/**
 * Reads a Crockford Base 32 string back into a whole number. Either case is accepted,
 * and I and L are read as 1, O as 0. With a `length`, the string must be exactly that
 * long. Throws on any other character, including hyphens and the check symbols.
 *
 * `fromCrockford("00bfxr71n")` is `12345678901n`.
 */
export function fromCrockford(encoded: string, length?: number): bigint {
  checkLength(length);
  if (length !== undefined && encoded.length !== length) {
    throw new CrockfordError(
      "invalid_length",
      `${JSON.stringify(encoded)} is ${encoded.length} characters long, not ${length}.`,
    );
  }
  if (encoded === "") {
    throw new CrockfordError("invalid_character", "An empty string is not Crockford Base 32.");
  }
  let value = ZERO;
  for (const [index, char] of [...encoded].entries()) {
    const digit = VALUES.get(char);
    if (digit === undefined) {
      throw new CrockfordError(
        "invalid_character",
        `${JSON.stringify(char)} at position ${index + 1} of ${JSON.stringify(encoded)} is not in Crockford Base 32.`,
      );
    }
    value = value * THIRTY_TWO + digit;
  }
  return value;
}
