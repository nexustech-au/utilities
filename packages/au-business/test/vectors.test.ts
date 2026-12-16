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
} from "../src/index";
import vectorFile from "../vectors/identifiers.json";

const checks = {
  abn: [normaliseAbn, isValidAbn],
  acn: [normaliseAcn, isValidAcn],
  nzbn: [normaliseNzbn, isValidNzbn],
  "gst-branch": [normaliseGstBranchNumber, isValidGstBranchNumber],
} as const;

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

  test("ship in the package", () => {
    expect(pkg.files).toContain("vectors");
    expect(pkg.exports).toHaveProperty(["./vectors/identifiers.json"]);
  });
});
