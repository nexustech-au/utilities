/** Words that mark the legal form rather than the name, dropped wherever they appear. */
const LEGAL_FORM_WORDS = new Set(["pty", "proprietary", "ltd", "limited", "inc", "co"]);

/** "t/a", "trading as", "atf" and "as trustee for" join two names. */
const NAME_SEPARATOR = /\s+(?:t\s*\/\s*a|trading\s+as|atf|as\s+trustee\s+for)\s+/u;

/**
 * Normalise a business name for comparing and matching. Returns every name the
 * text holds: "A t/a B" gives both A and B, and "A ATF B" (or "as trustee for")
 * gives the trustee A and the trust B. Each name is:
 *
 * - NFKC-normalised and lowercased, with "&" read as "and";
 * - stripped of punctuation (apostrophes and dots join, as in "joe's" and
 *   "p.t.y."; other marks separate words) and of extra spaces;
 * - stripped of the legal-form words pty, proprietary, ltd, limited, p/l, inc
 *   and co, of a leading "the", and of an "and" left at the end ("& Co").
 *
 * Names that come out empty are left out, and repeats are kept once, in order.
 *
 * ```ts
 * normaliseBusinessName("The Smith Family Trust"); // ["smith family trust"]
 * normaliseBusinessName("J. Smith & Co Pty Ltd ATF The Smith Trust T/A Smith's Plumbing");
 * // ["j smith", "smith trust", "smiths plumbing"]
 * ```
 */
export function normaliseBusinessName(name: string): string[] {
  const prepared = name.normalize("NFKC").toLowerCase().replace(/&/g, " and ");
  const names: string[] = [];
  for (const part of ` ${prepared} `.split(NAME_SEPARATOR)) {
    const words = part
      .replace(/\bp\s*\/\s*l\b/gu, " ")
      .replace(/['‘’ʼ.]/gu, "")
      .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
      .trim()
      .split(" ")
      .filter((word) => word !== "" && !LEGAL_FORM_WORDS.has(word));
    if (words[0] === "the") words.shift();
    // "Smith & Co" leaves "smith and" once "co" is gone.
    if (words.length > 1 && words.at(-1) === "and") words.pop();
    const normalised = words.join(" ");
    if (normalised !== "" && !names.includes(normalised)) names.push(normalised);
  }
  return names;
}

/**
 * Score how alike two business names are, from 0 (nothing alike) to 1 (the
 * same). Both names go through {@link normaliseBusinessName} first, so case,
 * punctuation, "&", a leading "the" and legal forms such as "Pty Ltd" don't
 * count. When a name holds more than one form ("A t/a B"), the best score over
 * every pair of forms is returned.
 *
 * The score for two forms is one minus their Levenshtein distance (counted in
 * Unicode code points) divided by the length of the longer form. It is the
 * same whichever order the names are given in. An empty name, or one that
 * normalises to nothing, scores 0.
 *
 * ```ts
 * businessNameSimilarity("Acme Pty Ltd", "ACME P/L"); // 1
 * businessNameSimilarity("Acme Building Supplies Pty Ltd", "Acme Bulding Supplies"); // ≈ 0.95
 * ```
 */
export function businessNameSimilarity(a: string, b: string): number {
  let best = 0;
  for (const left of normaliseBusinessName(a)) {
    for (const right of normaliseBusinessName(b)) {
      best = Math.max(best, formSimilarity(left, right));
      if (best === 1) return 1;
    }
  }
  return best;
}

function formSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const left = Array.from(a);
  const right = Array.from(b);
  const longest = Math.max(left.length, right.length);
  return 1 - levenshtein(left, right) / longest;
}

/** Edits (insert, delete, substitute) to turn one sequence into the other. */
function levenshtein(a: readonly string[], b: readonly string[]): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const substitution = (previous[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min(
        (previous[j] as number) + 1,
        (current[j - 1] as number) + 1,
        substitution,
      );
    }
    previous = current;
  }
  return previous[b.length] as number;
}
