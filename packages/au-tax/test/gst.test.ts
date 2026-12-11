import { describe, expect, test } from "bun:test";
import {
  apportion,
  fromExclusive,
  fromInclusive,
  GST_RATE,
  isBalanced,
  wholeDollars,
} from "../src";

describe("fromInclusive", () => {
  test("takes one eleventh as GST", () => {
    expect(fromInclusive(1100)).toEqual({ exclusive: 1000, gst: 100, total: 1100 });
    expect(fromInclusive(0)).toEqual({ exclusive: 0, gst: 0, total: 0 });
  });

  test("rounds to the nearest cent", () => {
    expect(fromInclusive(5).gst).toBe(0); // 0.45c
    expect(fromInclusive(6).gst).toBe(1); // 0.55c
    expect(fromInclusive(1999).gst).toBe(182); // 181.73c
  });

  test("always balances, deriving the exclusive part by subtraction", () => {
    for (let total = -2000; total <= 20_000; total += 7) {
      const split = fromInclusive(total);
      expect(split.exclusive + split.gst).toBe(total);
      expect(isBalanced(split)).toBe(true);
    }
  });

  test("mirrors credit notes", () => {
    expect(fromInclusive(-6)).toEqual({ exclusive: -5, gst: -1, total: -6 });
    expect(fromInclusive(-1100)).toEqual({ exclusive: -1000, gst: -100, total: -1100 });
  });

  test("handles the largest safe amounts exactly", () => {
    const split = fromInclusive(Number.MAX_SAFE_INTEGER);
    expect(split.exclusive + split.gst).toBe(Number.MAX_SAFE_INTEGER);
  });

  test("accepts a rate as a fraction", () => {
    expect(fromInclusive(1100, { rate: GST_RATE }).gst).toBe(100);
    expect(fromInclusive(1000, { rate: { numerator: 0, denominator: 1 } }).gst).toBe(0);
  });

  test("rejects amounts that are not whole cents", () => {
    expect(() => fromInclusive(10.5)).toThrow("totalCents must be a whole number of cents");
    expect(() => fromInclusive(Number.NaN)).toThrow(TypeError);
    expect(() => fromInclusive("1100" as unknown as number)).toThrow('got "1100"');
    expect(() => fromInclusive(10n as unknown as number)).toThrow("got 10n");
    expect(() => fromInclusive(2 ** 60)).toThrow(RangeError);
  });

  test("rejects bad rates", () => {
    expect(() => fromInclusive(100, { rate: { numerator: 0.1, denominator: 1 } })).toThrow(
      "rate.numerator",
    );
    expect(() => fromInclusive(100, { rate: { numerator: -1, denominator: 10 } })).toThrow(
      "rate.numerator",
    );
    expect(() => fromInclusive(100, { rate: { numerator: 1, denominator: 0 } })).toThrow(
      "rate.denominator",
    );
  });
});

describe("fromExclusive", () => {
  test("adds 10%", () => {
    expect(fromExclusive(1000)).toEqual({ exclusive: 1000, gst: 100, total: 1100 });
  });

  test("rounds half a cent up", () => {
    expect(fromExclusive(5)).toEqual({ exclusive: 5, gst: 1, total: 6 });
    expect(fromExclusive(4)).toEqual({ exclusive: 4, gst: 0, total: 4 });
    expect(fromExclusive(15)).toEqual({ exclusive: 15, gst: 2, total: 17 });
  });

  test("mirrors credit notes", () => {
    expect(fromExclusive(-5)).toEqual({ exclusive: -5, gst: -1, total: -6 });
  });

  test("rejects a total too large to hold", () => {
    expect(() => fromExclusive(Number.MAX_SAFE_INTEGER)).toThrow("total is too large");
  });
});

describe("isBalanced", () => {
  test("spots splits that do not add up", () => {
    expect(isBalanced({ exclusive: 1000, gst: 100, total: 1101 })).toBe(false);
    expect(isBalanced({ exclusive: 1000.5, gst: 99.5, total: 1100 })).toBe(false);
  });
});

describe("apportion", () => {
  test("shares by largest remainder, ties to the earlier line", () => {
    expect(apportion(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(apportion(2, [5, 5, 5])).toEqual([1, 1, 0]);
    expect(apportion(10, [1, 2, 7])).toEqual([1, 2, 7]);
    expect(apportion(7, [1, 0, 2])).toEqual([2, 0, 5]);
  });

  test("always adds up to the total", () => {
    const weights = [1999, 4550, 7, 123_456, 1];
    for (let total = 0; total < 500; total += 13) {
      expect(apportion(total, weights).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  test("mirrors negative totals", () => {
    expect(apportion(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(apportion(-1, [1, 0])).toEqual([-1, 0]);
  });

  test("handles negative and mixed weights", () => {
    expect(apportion(4, [-1, -1])).toEqual([2, 2]);
    expect(apportion(10, [30, -10])).toEqual([15, -5]);
    const shares = apportion(9, [1000, -300, 7]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(9);
  });

  test("zero weights", () => {
    expect(apportion(0, [0, 0])).toEqual([0, 0]);
    expect(() => apportion(5, [0, 0])).toThrow("add up to zero");
  });

  test("rejects weights that are not whole numbers", () => {
    expect(() => apportion(5, [1.5])).toThrow("weights[0]");
  });
});

describe("wholeDollars", () => {
  test("drops the cents", () => {
    expect(wholeDollars(123_499)).toBe(1234);
    expect(wholeDollars(99)).toBe(0);
    expect(wholeDollars(-150)).toBe(-1);
  });
});
