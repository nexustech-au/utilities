// Type-level case conversion. These follow the runtime rules in words.ts for ASCII keys.

/** The cases that `convertKeys` knows by name. */
export type CaseName = "camel" | "pascal" | "snake" | "kebab" | "constant";

type Separator =
  | " "
  | "_"
  | "-"
  | "."
  | "/"
  | "\\"
  | ":"
  | ","
  | ";"
  | "+"
  | "="
  | "|"
  | "~"
  | "!"
  | "?"
  | "#"
  | "%"
  | "&"
  | "*"
  | "("
  | ")"
  | "["
  | "]"
  | "{"
  | "}"
  | "<"
  | ">"
  | "'"
  | '"'
  | "`"
  | "^"
  | "$"
  | "@"
  | "\t"
  | "\n"
  | "\r";
type Digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9";
type PrefixChar = "_" | "$" | "@";

type Kind<C extends string> = C extends Separator
  ? "s"
  : C extends Digit
    ? "d"
    : Uppercase<C> extends Lowercase<C>
      ? "l"
      : C extends Uppercase<C>
        ? "u"
        : "l";

type Push<List extends string[], Word extends string> = Word extends "" ? List : [...List, Word];

// After an acronym, "s" then a non-lower-case character (or the end) stays with the acronym.
type PluralS<Rest extends string> = Rest extends `s${infer After}`
  ? After extends `${infer Next}${string}`
    ? Kind<Next> extends "l"
      ? false
      : true
    : true
  : false;

type IsBoundary<
  Previous extends string,
  K extends string,
  Rest extends string,
> = Previous extends "s"
  ? false
  : Previous extends "d"
    ? K extends "d"
      ? false
      : true
    : K extends "d"
      ? true
      : Previous extends "l"
        ? K extends "u"
          ? true
          : false
        : K extends "u"
          ? Rest extends `${infer Next}${string}`
            ? Kind<Next> extends "l"
              ? PluralS<Rest> extends true
                ? false
                : true
              : false
            : false
          : false;

/** The words of a string literal type, split as `words()` splits them at runtime. */
export type Words<
  S extends string,
  Current extends string = "",
  Previous extends string = "s",
  List extends string[] = [],
> = string extends S
  ? string[]
  : S extends `${infer C}${infer Rest}`
    ? Kind<C> extends "s"
      ? Words<Rest, "", "s", Push<List, Current>>
      : IsBoundary<Previous, Kind<C>, Rest> extends true
        ? Words<Rest, C, Kind<C>, Push<List, Current>>
        : Words<Rest, `${Current}${C}`, Kind<C>, List>
    : Push<List, Current>;

type Prefix<S extends string, P extends string = ""> = S extends `${infer C}${infer Rest}`
  ? C extends PrefixChar
    ? Prefix<Rest, `${P}${C}`>
    : [P, S]
  : [P, S];

type JoinCamel<List extends string[], First extends boolean> = List extends [
  infer Head extends string,
  ...infer Tail extends string[],
]
  ? `${First extends true ? Lowercase<Head> : Capitalize<Lowercase<Head>>}${JoinCamel<Tail, false>}`
  : "";

type JoinWith<List extends string[], Glue extends string, Upper extends boolean> = List extends [
  infer Head extends string,
  ...infer Tail extends string[],
]
  ? `${Upper extends true ? Uppercase<Head> : Lowercase<Head>}${Tail extends [] ? "" : Glue}${JoinWith<Tail, Glue, Upper>}`
  : "";

type WithPrefix<S extends string, C extends CaseName> = string extends S
  ? string
  : Prefix<S> extends [infer P extends string, infer Rest extends string]
    ? `${P}${Convert<Words<Rest>, C>}`
    : never;

type Convert<List extends string[], C extends CaseName> = C extends "camel"
  ? JoinCamel<List, true>
  : C extends "pascal"
    ? JoinCamel<List, false>
    : C extends "snake"
      ? JoinWith<List, "_", false>
      : C extends "kebab"
        ? JoinWith<List, "-", false>
        : JoinWith<List, "_", true>;

/** A string literal type in the named case: `ConvertCase<"user_id", "camel">` is `"userId"`. */
export type ConvertCase<S extends string, C extends CaseName> = WithPrefix<S, C>;
/** `CamelCase<"user_id">` is `"userId"`. */
export type CamelCase<S extends string> = WithPrefix<S, "camel">;
/** `PascalCase<"user_id">` is `"UserId"`. */
export type PascalCase<S extends string> = WithPrefix<S, "pascal">;
/** `SnakeCase<"userId">` is `"user_id"`. */
export type SnakeCase<S extends string> = WithPrefix<S, "snake">;
/** `KebabCase<"userId">` is `"user-id"`. */
export type KebabCase<S extends string> = WithPrefix<S, "kebab">;
/** `ConstantCase<"userId">` is `"USER_ID"`. */
export type ConstantCase<S extends string> = WithPrefix<S, "constant">;

/** Values that `convertKeys` passes through untouched. Class instances also pass through. */
export type Untouched =
  | Date
  | RegExp
  | Map<unknown, unknown>
  | Set<unknown>
  | WeakMap<object, unknown>
  | WeakSet<object>
  | ArrayBuffer
  | ArrayBufferView
  | Promise<unknown>
  | Error
  | ((...args: never[]) => unknown);

/** The type of `convertKeys(value, case)`: keys converted through objects and arrays. */
export type ConvertKeys<T, C extends CaseName> = T extends Untouched
  ? T
  : T extends readonly unknown[]
    ? { [K in keyof T]: ConvertKeys<T[K], C> }
    : T extends object
      ? {
          [K in keyof T as K extends string
            ? ConvertCase<K, C>
            : K extends number
              ? K
              : never]: ConvertKeys<T[K], C>;
        }
      : T;

/** `CamelKeys<{ user_id: string }>` is `{ userId: string }`, deeply. */
export type CamelKeys<T> = ConvertKeys<T, "camel">;
/** `PascalKeys<{ user_id: string }>` is `{ UserId: string }`, deeply. */
export type PascalKeys<T> = ConvertKeys<T, "pascal">;
/** `SnakeKeys<{ userId: string }>` is `{ user_id: string }`, deeply. */
export type SnakeKeys<T> = ConvertKeys<T, "snake">;
/** `KebabKeys<{ userId: string }>` is `{ "user-id": string }`, deeply. */
export type KebabKeys<T> = ConvertKeys<T, "kebab">;
/** `ConstantKeys<{ userId: string }>` is `{ USER_ID: string }`, deeply. */
export type ConstantKeys<T> = ConvertKeys<T, "constant">;
