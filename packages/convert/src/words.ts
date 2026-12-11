// Splitting strings into words, and joining words into cases.

const SEPARATOR = 0;
const UPPER = 1;
const LOWER = 2;
const DIGIT = 3;
type Kind = typeof SEPARATOR | typeof UPPER | typeof LOWER | typeof DIGIT;

const UPPER_RE = /^[\p{Lu}\p{Lt}]/u;
// Modifier letters and letters without case (Chinese, Arabic, Hebrew...) act as lower case.
const LOWER_RE = /^[\p{Ll}\p{Lm}\p{Lo}]/u;
const DIGIT_RE = /^\p{N}/u;
const MARK_RE = /^\p{M}$/u;
const HAS_LOWER_RE = /\p{Ll}/u;
const ACRONYM_RE = /^\p{Lu}{2,}s?$/u;
const PREFIX_RE = /^[_$@]+/;

function kindOf(unit: string): Kind {
  if (UPPER_RE.test(unit)) return UPPER;
  if (LOWER_RE.test(unit)) return LOWER;
  if (DIGIT_RE.test(unit)) return DIGIT;
  return SEPARATOR;
}

/**
 * Splits a string into words.
 *
 * - Anything that isn't a letter or a digit separates words: `_`, `-`, spaces, dots and so on.
 * - A capital after a lower-case letter starts a word: `userName` is `user`, `Name`.
 * - A run of capitals is one word (an acronym), and the last capital starts the next word
 *   when a lower-case letter follows it: `XMLHttpRequest` is `XML`, `Http`, `Request`.
 * - A lone `s` after an acronym stays with it: `userIDs` is `user`, `IDs`.
 * - A run of digits is always its own word: `addressLine1` is `address`, `Line`, `1`,
 *   `v2Api` is `v`, `2`, `Api` and `base64` is `base`, `64`.
 *
 * Words keep their original case.
 */
export function words(input: string): string[] {
  // Group each base character with any combining marks that follow it.
  const units: string[] = [];
  for (const char of input) {
    if (units.length > 0 && MARK_RE.test(char)) units[units.length - 1] += char;
    else units.push(char);
  }
  const kinds = units.map(kindOf);

  const result: string[] = [];
  let current = "";
  for (let i = 0; i < units.length; i++) {
    const kind = kinds[i];
    if (kind === SEPARATOR) {
      if (current) result.push(current);
      current = "";
      continue;
    }
    if (current && isBoundary(units, kinds, i)) {
      result.push(current);
      current = "";
    }
    current += units[i];
  }
  if (current) result.push(current);
  return result;
}

function isBoundary(units: string[], kinds: Kind[], i: number): boolean {
  const previous = kinds[i - 1];
  const kind = kinds[i];
  if ((previous === DIGIT) !== (kind === DIGIT)) return true;
  if (previous === LOWER) return kind === UPPER;
  // previous is UPPER here
  if (kind !== UPPER || kinds[i + 1] !== LOWER) return false;
  // "IDs": an "s" that ends the word belongs to the acronym.
  return !(units[i + 1] === "s" && kinds[i + 2] !== LOWER);
}

/** Leading `_`, `$` and `@` are kept by the code cases, so `_id` and `$ref` stay distinct. */
function split(input: string): [prefix: string, list: string[]] {
  const prefix = PREFIX_RE.exec(input)?.[0] ?? "";
  return [prefix, words(input.slice(prefix.length))];
}

const lower = (word: string): string => word.toLowerCase();
const upper = (word: string): string => word.toUpperCase();
const capitalise = (word: string): string => {
  const lowered = word.toLowerCase();
  const first = String.fromCodePoint(lowered.codePointAt(0) as number);
  return first.toUpperCase() + lowered.slice(first.length);
};

/** `user_id` to `userId`. Leading `_`, `$` and `@` are kept. */
export function toCamel(input: string): string {
  const [prefix, list] = split(input);
  return prefix + list.map((word, i) => (i === 0 ? lower(word) : capitalise(word))).join("");
}

/** `user_id` to `UserId`. Leading `_`, `$` and `@` are kept. */
export function toPascal(input: string): string {
  const [prefix, list] = split(input);
  return prefix + list.map(capitalise).join("");
}

/** `userId` to `user_id`. Leading `_`, `$` and `@` are kept. */
export function toSnake(input: string): string {
  const [prefix, list] = split(input);
  return prefix + list.map(lower).join("_");
}

/** `userId` to `user-id`. Leading `_`, `$` and `@` are kept. */
export function toKebab(input: string): string {
  const [prefix, list] = split(input);
  return prefix + list.map(lower).join("-");
}

/** `userId` to `USER_ID`. Leading `_`, `$` and `@` are kept. */
export function toConstant(input: string): string {
  const [prefix, list] = split(input);
  return prefix + list.map(upper).join("_");
}

/**
 * Words for display. Acronyms are kept when the input has lower-case letters to tell
 * them apart, so `userID` gives `ID` but `USER_ID` gives `Id`.
 */
function displayWords(input: string, transform: (word: string, i: number) => string): string {
  const list = words(input);
  const keepAcronyms = HAS_LOWER_RE.test(input);
  return list
    .map((word, i) => (keepAcronyms && ACRONYM_RE.test(word) ? word : transform(word, i)))
    .join(" ");
}

/** `user_first_name` to `User First Name`. `userID` gives `User ID`. */
export function toTitle(input: string): string {
  return displayWords(input, capitalise);
}

/** `user_first_name` to `User first name`. `XMLHttpRequest` gives `XML http request`. */
export function toSentence(input: string): string {
  return displayWords(input, (word, i) => (i === 0 ? capitalise(word) : lower(word)));
}
