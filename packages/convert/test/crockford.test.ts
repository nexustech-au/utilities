import { describe, expect, test } from "bun:test";
import { CrockfordError, fromCrockford, toCrockford } from "../src/index";
import vectorFile from "../vectors/crockford.json";

type EncodeCase = { name: string; value: string; length?: number; encoded: string };
type DecodeCase = { name: string; encoded: string; length?: number; value: string };
type ErrorCase = {
  name: string;
  function: "toCrockford" | "fromCrockford";
  value?: string | number;
  encoded?: string;
  length?: number;
  code: string;
};

const encodeCases = vectorFile.encode as EncodeCase[];
const decodeCases = vectorFile.decode as DecodeCase[];
const errorCases = vectorFile.errors as ErrorCase[];

function thrown(run: () => unknown): CrockfordError {
  try {
    run();
  } catch (error) {
    if (error instanceof CrockfordError) return error;
    throw error;
  }
  throw new Error("expected a CrockfordError");
}

describe("Crockford Base 32 vectors (vectors/crockford.json)", () => {
  test.each(encodeCases.map((c) => [c.name, c] as const))("encode: %s", (_, c) => {
    expect(toCrockford(c.value, c.length)).toBe(c.encoded);
    expect(fromCrockford(c.encoded)).toBe(BigInt(c.value));
  });

  test.each(decodeCases.map((c) => [c.name, c] as const))("decode: %s", (_, c) => {
    expect(fromCrockford(c.encoded, c.length)).toBe(BigInt(c.value));
  });

  test.each(errorCases.map((c) => [c.name, c] as const))("error: %s", (_, c) => {
    const error =
      c.function === "toCrockford"
        ? thrown(() => toCrockford(c.value as string | number, c.length))
        : thrown(() => fromCrockford(c.encoded as string, c.length));
    expect(error.code).toBe(c.code as CrockfordError["code"]);
    expect(error.name).toBe("CrockfordError");
  });
});

describe("toCrockford", () => {
  test("takes numbers and bigints as well as strings", () => {
    expect(toCrockford(12345678901, 9)).toBe("00BFXR71N");
    expect(toCrockford(BigInt("12345678901"), 9)).toBe("00BFXR71N");
  });

  test("refuses a negative bigint", () => {
    expect(thrown(() => toCrockford(BigInt(-1))).code).toBe("invalid_value");
  });

  test("messages say what was wrong", () => {
    expect(thrown(() => toCrockford("12 345")).message).toBe(
      '"12 345" is not a whole number of 0 or more. Give a bigint, a safe integer, or a string of decimal digits, 0x and hex digits, or 0b and binary digits.',
    );
    expect(thrown(() => toCrockford(BigInt(-1))).message).toStartWith('"-1" is not');
    expect(thrown(() => toCrockford("35184372088832", 9)).message).toBe(
      "35184372088832 needs 10 characters in Crockford Base 32, more than the length of 9.",
    );
  });

  test("every 11- and 13-digit number fits 9 characters", () => {
    expect(toCrockford("9999999999999", 9)).toHaveLength(9);
    expect(toCrockford("10000000000", 9)).toHaveLength(9);
  });

  test("round trips at random", () => {
    for (let i = 0; i < 1000; i++) {
      const value = BigInt(Math.floor(Math.random() * 1e13));
      const encoded = toCrockford(value, 9);
      expect(encoded).toMatch(/^[0-9A-HJKMNP-TV-Z]{9}$/);
      expect(fromCrockford(encoded, 9)).toBe(value);
    }
  });
});

describe("fromCrockford", () => {
  test("messages say what was wrong", () => {
    expect(thrown(() => fromCrockford("0-1")).message).toBe(
      '"-" at position 2 of "0-1" is not in Crockford Base 32.',
    );
    expect(thrown(() => fromCrockford("12345678", 9)).message).toBe(
      '"12345678" is 8 characters long, not 9.',
    );
    expect(thrown(() => fromCrockford("1", 0)).message).toBe(
      "The length must be a whole number above 0, not 0.",
    );
  });

  test("each alias decodes like its letter, in either case", () => {
    for (const [alias, digit] of [
      ["i", "1"],
      ["I", "1"],
      ["l", "1"],
      ["L", "1"],
      ["o", "0"],
      ["O", "0"],
    ]) {
      expect(fromCrockford(`Z${alias}`)).toBe(fromCrockford(`Z${digit}`));
    }
    expect(thrown(() => fromCrockford("u")).code).toBe("invalid_character");
  });
});
