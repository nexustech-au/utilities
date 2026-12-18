import { describe, expect, test } from "bun:test";
import pkg from "../package.json";
import {
  isValidAbn,
  isValidAcn,
  isValidGstBranchNumber,
  isValidNzbn,
  normaliseAbn,
  normaliseAcn,
  normaliseGstBranchNumber,
  normaliseNzbn,
  restoreAcn,
  restoreGln,
} from "../src/index";
import vectorFile from "../vectors/identifiers.json";

const checks = {
  abn: [normaliseAbn, isValidAbn],
  acn: [normaliseAcn, isValidAcn],
  nzbn: [normaliseNzbn, isValidNzbn],
  "gst-branch": [normaliseGstBranchNumber, isValidGstBranchNumber],
} as const;

const restorers = { acn: restoreAcn, gln: restoreGln } as const;

describe("published identifier vectors", () => {
  test.each(vectorFile.vectors.map((v) => [v.type, JSON.stringify(v.input), v] as const))(
    "%s %s",
    (_type, _input, vector) => {
      const [normalise, isValid] = checks[vector.type as keyof typeof checks];
      expect(normalise(vector.input)).toBe(vector.normalised);
      expect(isValid(vector.input)).toBe(vector.valid);
    },
  );

  test("cover the separators and both outcomes for every type", () => {
    const inputs = vectorFile.vectors.map((v) => v.input).join("");
    for (const separator of [" ", " ", " ", "-", "–", ".", "/"]) {
      expect(inputs).toContain(separator);
    }
    for (const type of Object.keys(checks)) {
      const ofType = vectorFile.vectors.filter((v) => v.type === type);
      expect(ofType.some((v) => v.valid)).toBe(true);
      expect(ofType.some((v) => !v.valid)).toBe(true);
    }
  });

  test("are version 3", () => {
    expect(vectorFile.version).toBe(3);
  });

  test.each(vectorFile.restore.map((v) => [v.type, JSON.stringify(v.input), v] as const))(
    "restore %s %s",
    (_type, _input, vector) => {
      const restore = restorers[vector.type as keyof typeof restorers];
      const expected =
        vector.value === null ? null : { value: vector.value, restored: vector.restored };
      expect(restore(vector.input)).toEqual(expected);
      if (vector.value === null) expect(vector.restored).toBe(false);
    },
  );

  test("cover restored, unchanged and refused values for every restore type", () => {
    for (const type of Object.keys(restorers)) {
      const ofType = vectorFile.restore.filter((v) => v.type === type);
      expect(ofType.some((v) => v.restored)).toBe(true);
      expect(ofType.some((v) => v.value !== null && !v.restored)).toBe(true);
      expect(ofType.some((v) => v.value === null)).toBe(true);
    }
  });

  test("ship in the package", () => {
    expect(pkg.files).toContain("vectors");
    expect(pkg.exports).toHaveProperty(["./vectors/identifiers.json"]);
  });
});
