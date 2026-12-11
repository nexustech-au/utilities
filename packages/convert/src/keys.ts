// Converting the keys of objects, deeply, with exceptions.

import type {
  CamelKeys,
  CaseName,
  ConstantKeys,
  ConvertKeys,
  KebabKeys,
  PascalKeys,
  SnakeKeys,
} from "./types";
import { toCamel, toConstant, toKebab, toPascal, toSnake } from "./words";

/** A path through an object: keys, and indexes for arrays. */
export type KeyPath = readonly (string | number)[];

/**
 * Picks keys to leave alone: the exact key, a pattern, or a function given the key and its
 * full path (ending with the key).
 */
export type KeyMatcher = string | RegExp | ((key: string, path: KeyPath) => boolean);

export interface ConvertKeysOptions {
  /** Keys to leave exactly as they are. Their values are still converted. */
  exclude?: KeyMatcher | readonly KeyMatcher[];
  /**
   * Keys with a fixed new name, which wins over the rule: `{ user_id: "userID" }`.
   * Use `invertRename()` to get the map for the way back.
   */
  rename?: Readonly<Record<string, string>>;
  /**
   * Paths whose values are left untouched, such as `"metadata"` or `"items.*.attributes"`.
   * Segments are separated by dots, `*` matches any one key or array index, and a segment
   * matches a key either before or after conversion, so one list works both ways.
   * The key at the end of the path is still converted.
   */
  stopPaths?: readonly string[];
  /** Convert nested objects too. Default `true`. With `false`, only the first object level. */
  deep?: boolean;
  /**
   * What to do when two keys in one object end up the same, like `user_name` and `userName`.
   * `"throw"` (the default) throws a `ConvertKeysError`; `"last"` keeps the later value.
   */
  onCollision?: "throw" | "last";
}

/** Thrown for key collisions and circular references. */
export class ConvertKeysError extends Error {
  readonly code: "collision" | "circular";
  readonly path: KeyPath;

  constructor(code: "collision" | "circular", message: string, path: KeyPath) {
    super(message);
    this.name = "ConvertKeysError";
    this.code = code;
    this.path = path;
  }
}

const CASES: Record<CaseName, (key: string) => string> = {
  camel: toCamel,
  pascal: toPascal,
  snake: toSnake,
  kebab: toKebab,
  constant: toConstant,
};

const hasOwn = (object: object, key: string): boolean => Object.hasOwn(object, key);

/**
 * True for objects made by `{}`, `JSON.parse`, `Object.create(null)` or another realm's
 * `Object`. Arrays, dates, maps, sets, typed arrays and class instances are not plain.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === null || Object.getPrototypeOf(proto) === null;
}

/** Turns `{ user_id: "userID" }` into `{ userID: "user_id" }`, for the way back. */
export function invertRename(rename: Readonly<Record<string, string>>): Record<string, string> {
  const inverted: Record<string, string> = Object.create(null);
  for (const [from, to] of Object.entries(rename)) {
    if (hasOwn(inverted, to)) {
      throw new Error(`Can't invert rename: "${inverted[to]}" and "${from}" both become "${to}"`);
    }
    inverted[to] = from;
  }
  return inverted;
}

function formatPath(path: KeyPath): string {
  return path.length === 0 ? "the top level" : path.join(".");
}

interface Segment {
  from: string;
  to: string;
}

class Walker {
  readonly convert: (key: string) => string;
  readonly exclude: readonly KeyMatcher[];
  readonly rename: Readonly<Record<string, string>>;
  readonly stopPaths: readonly (readonly string[])[];
  readonly deep: boolean;
  readonly lastWins: boolean;
  readonly path: (string | number)[] = [];
  readonly segments: Segment[] = [];
  readonly ancestors = new Set<object>();

  constructor(convert: (key: string) => string, options: ConvertKeysOptions) {
    this.convert = convert;
    const { exclude = [] } = options;
    this.exclude = Array.isArray(exclude) ? exclude : [exclude as KeyMatcher];
    this.rename = options.rename ?? {};
    this.stopPaths = (options.stopPaths ?? []).map((path) => path.split("."));
    this.deep = options.deep ?? true;
    this.lastWins = options.onCollision === "last";
  }

  isExcluded(key: string): boolean {
    return this.exclude.some((matcher) => {
      if (typeof matcher === "string") return matcher === key;
      if (matcher instanceof RegExp) return key.search(matcher) !== -1;
      return matcher(key, this.path.slice());
    });
  }

  isStopped(): boolean {
    const segments = this.segments;
    return this.stopPaths.some(
      (stop) =>
        stop.length === segments.length &&
        stop.every((part, i) => {
          const segment = segments[i] as Segment;
          return part === "*" || part === segment.from || part === segment.to;
        }),
    );
  }

  enter(value: object): void {
    if (this.ancestors.has(value)) {
      throw new ConvertKeysError(
        "circular",
        `Circular reference at ${formatPath(this.path)}`,
        this.path.slice(),
      );
    }
    this.ancestors.add(value);
  }

  child(from: string | number, to: string | number, value: unknown, level: number): unknown {
    this.path.push(from);
    this.segments.push({ from: String(from), to: String(to) });
    const result = this.isStopped() ? value : this.walk(value, level);
    this.path.pop();
    this.segments.pop();
    return result;
  }

  walk(value: unknown, level: number): unknown {
    if (Array.isArray(value)) {
      this.enter(value);
      const result = value.map((item, i) => this.child(i, i, item, level));
      this.ancestors.delete(value);
      return result;
    }
    if (!isPlainObject(value) || (level > 0 && !this.deep)) return value;

    this.enter(value);
    const result: Record<string, unknown> =
      Object.getPrototypeOf(value) === null ? Object.create(null) : {};
    const sources = new Map<string, string>();
    for (const key of Object.keys(value)) {
      this.path.push(key);
      const excluded = this.isExcluded(key);
      this.path.pop();
      const name = excluded
        ? key
        : hasOwn(this.rename, key)
          ? (this.rename[key] as string)
          : this.convert(key);

      const earlier = sources.get(name);
      if (earlier !== undefined && !this.lastWins) {
        throw new ConvertKeysError(
          "collision",
          `Keys "${earlier}" and "${key}" both become "${name}" at ${formatPath(this.path)}. ` +
            `Rename or exclude one, or set onCollision: "last".`,
          this.path.slice(),
        );
      }
      sources.set(name, key);

      const converted = this.child(key, name, value[key], level + 1);
      // Never assign "__proto__": that would set the prototype instead of a key.
      Object.defineProperty(result, name, {
        value: converted,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    this.ancestors.delete(value);
    return result;
  }
}

/**
 * Converts the keys of plain objects to another case, through nested objects and arrays.
 * Other values, including dates, maps, sets, typed arrays and class instances, are kept as
 * they are. The input is never changed.
 *
 * @param toCase a case name, or a function that converts one key
 */
export function convertKeys<T, C extends CaseName>(
  value: T,
  toCase: C,
  options?: ConvertKeysOptions,
): ConvertKeys<T, C>;
export function convertKeys(
  value: unknown,
  toCase: (key: string) => string,
  options?: ConvertKeysOptions,
): unknown;
export function convertKeys(
  value: unknown,
  toCase: CaseName | ((key: string) => string),
  options: ConvertKeysOptions = {},
): unknown {
  const convert = typeof toCase === "function" ? toCase : hasOwn(CASES, toCase) && CASES[toCase];
  if (!convert) throw new TypeError(`Unknown case "${String(toCase)}"`);
  return new Walker(convert, options).walk(value, 0);
}

/** `{ user_id: 1 }` to `{ userId: 1 }`, deeply. */
export function camelKeys<T>(value: T, options?: ConvertKeysOptions): CamelKeys<T> {
  return convertKeys(value, "camel", options);
}

/** `{ user_id: 1 }` to `{ UserId: 1 }`, deeply. */
export function pascalKeys<T>(value: T, options?: ConvertKeysOptions): PascalKeys<T> {
  return convertKeys(value, "pascal", options);
}

/** `{ userId: 1 }` to `{ user_id: 1 }`, deeply. */
export function snakeKeys<T>(value: T, options?: ConvertKeysOptions): SnakeKeys<T> {
  return convertKeys(value, "snake", options);
}

/** `{ userId: 1 }` to `{ "user-id": 1 }`, deeply. */
export function kebabKeys<T>(value: T, options?: ConvertKeysOptions): KebabKeys<T> {
  return convertKeys(value, "kebab", options);
}

/** `{ userId: 1 }` to `{ USER_ID: 1 }`, deeply. */
export function constantKeys<T>(value: T, options?: ConvertKeysOptions): ConstantKeys<T> {
  return convertKeys(value, "constant", options);
}
