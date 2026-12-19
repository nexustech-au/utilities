# @nexustech/convert

Case conversion for strings and object keys, such as snake_case API payloads to camelCase and back.

- **Robust word splitting**: camelCase, PascalCase, snake_case, kebab-case, spaces and dots, acronyms like `XMLHttpRequest`, digits, and letters from any language.
- **Every common case**: camel, Pascal, snake, kebab and CONSTANT for code; Title and Sentence for display.
- **Object keys, deeply**: through nested objects and arrays, with exceptions: keys to leave alone, fixed renames, and paths whose contents are user data.
- **Safe**: the input is never changed, other objects (dates, maps, class instances) pass through, `__proto__` keys can't pollute anything, and key collisions and circular references throw clear errors.
- **Typed**: `camelKeys(apiResponse)` returns the camelCase type, worked out from the input type.
- **Crockford Base 32**: whole numbers to short, case-insensitive IDs and back, with an optional fixed length.
- **No dependencies**, and nothing that needs Node. It runs in Cloudflare Workers, browsers, Node 20+ and Bun.

## Install

```sh
bun add @nexustech/convert
# or
npm install @nexustech/convert
```

ESM only. Needs Node 20 or later.

## API payloads

Convert a snake_case response to camelCase, and a camelCase request back to snake_case. State the exceptions once and use them both ways:

```ts
import { camelKeys, invertRename, snakeKeys, type ConvertKeysOptions } from "@nexustech/convert";

const rename = { user_id: "userID" };

const fromApi: ConvertKeysOptions = {
  rename, // the rule would give userId
  exclude: [/^x_/], // keys left exactly as they are
  stopPaths: ["metadata", "items.*.attributes"], // user data: keys left untouched
};
const toApi: ConvertKeysOptions = { ...fromApi, rename: invertRename(rename) };

const response = await fetch("https://api.example.com/orders/1").then((r) => r.json());
// {
//   order_id: 1, user_id: 42, x_trace_id: "abc",
//   metadata: { "Gift Note": "Happy birthday" },
//   items: [{ product_code: "A1", unit_price: 1999, attributes: { colour_name: "red" } }],
// }

const order = camelKeys(response, fromApi);
// {
//   orderId: 1, userID: 42, x_trace_id: "abc",
//   metadata: { "Gift Note": "Happy birthday" },
//   items: [{ productCode: "A1", unitPrice: 1999, attributes: { colour_name: "red" } }],
// }

const body = snakeKeys({ ...order, deliveryNote: "Leave at the door" }, toApi);
// the response again, plus delivery_note: "Leave at the door"
```

`stopPaths` match a key either before or after conversion, so the same list works in both directions. `exclude` keeps the original key, so it works both ways too.

With a typed input, the result is typed:

```ts
interface ApiUser {
  user_id: number;
  first_name: string;
  roles: { role_name: string }[];
  created_at: Date;
}

const user = camelKeys(apiUser); // { userId: number; firstName: string; roles: { roleName: string }[]; createdAt: Date }
```

## Strings

```ts
import {
  toCamel,
  toConstant,
  toKebab,
  toPascal,
  toSentence,
  toSnake,
  toTitle,
  words,
} from "@nexustech/convert";

toCamel("user_first_name"); // "userFirstName"
toPascal("user-first-name"); // "UserFirstName"
toSnake("XMLHttpRequest"); // "xml_http_request"
toKebab("userID"); // "user-id"
toConstant("addressLine1"); // "ADDRESS_LINE_1"
toTitle("userID"); // "User ID"
toSentence("XMLHttpRequest"); // "XML http request"
words("getHTTPSUrl"); // ["get", "HTTPS", "Url"]
```

### How words are split

| Rule                                                          | Example                                      |
| ------------------------------------------------------------- | -------------------------------------------- |
| Anything that isn't a letter or digit separates words         | `user_id`, `user-id`, `user id`, `user.id`   |
| A capital after a lower-case letter starts a word             | `userName` is `user`, `Name`                 |
| A run of capitals is an acronym                               | `userID` is `user`, `ID`                     |
| The last capital of a run starts a word if lower case follows | `XMLHttpRequest` is `XML`, `Http`, `Request` |
| A lone `s` after an acronym stays with it                     | `userIDs` is `user`, `IDs`                   |
| A run of digits is always its own word                        | `addressLine1` is `address`, `Line`, `1`     |

The digit rule means `addressLine1` and `address_line_1` convert to each other, as do `v2Api` and `v_2_api`. It also means `base64` becomes `base_64` in snake case, and `1st` becomes `1_st`. If an API uses `base64` or `line1` as snake_case keys, list them in `rename` or `exclude`.

Acronyms are lower-cased in the code cases: `XMLHttpRequest` becomes `xmlHttpRequest`, and `user_id` becomes `userId`, not `userID`. Use `rename` for the exceptions.

The code cases (camel, Pascal, snake, kebab, constant) keep a leading `_`, `$` or `@`, so `_id`, `__typename`, `$ref` and `@type` stay distinct from `id`, `typename`, `ref` and `type`. Trailing separators are dropped.

Title and Sentence keep acronyms when the input has lower-case letters to tell them apart: `userID` gives `User ID`, but `USER_ID` gives `User Id`.

Letters from any script work. Letters without case, such as Chinese, act as lower case: `日本語Text` is `日本語`, `Text`.

## Object keys

```ts
convertKeys(
  value,
  "camel" | "pascal" | "snake" | "kebab" | "constant" | ((key) => string),
  options,
);
camelKeys(value, options);
pascalKeys(value, options);
snakeKeys(value, options);
kebabKeys(value, options);
constantKeys(value, options);
```

| Option        | Default   | Does                                                                                                                                                |
| ------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exclude`     | none      | Keys to leave exactly as they are: a string, a `RegExp`, a function `(key, path) => boolean`, or a list of these. Their values are still converted. |
| `rename`      | none      | Fixed new names that win over the rule, such as `{ user_id: "userID" }`. `invertRename(rename)` gives the map for the way back.                     |
| `stopPaths`   | none      | Dotted paths whose values are left untouched, such as `"metadata"` or `"items.*.attributes"`. `*` matches any one key or array index.               |
| `deep`        | `true`    | With `false`, only the first object level is converted. Arrays don't count as a level.                                                              |
| `onCollision` | `"throw"` | What to do when two keys become the same, such as `user_name` and `userName`. `"last"` keeps the later value.                                       |

The path given to an `exclude` function is the list of keys and array indexes from the top, ending with the key: `["items", 0, "sku_code"]`.

### What gets converted

Only plain objects are rebuilt: objects from `{}`, `JSON.parse`, `Object.create(null)` or another realm. Arrays are mapped. Everything else is returned as it is, by reference: `Date`, `Map`, `Set`, `RegExp`, typed arrays, `ArrayBuffer`, errors, functions and class instances.

Objects made with `Object.create(null)` are converted, and the result also has a null prototype.

Only own, enumerable string keys are copied. Symbol keys are dropped.

The input is never changed. With `deep: false`, nested objects in the result are the same objects as in the input.

### Errors

Both errors are a `ConvertKeysError`, with a `code` and the `path` where it happened.

```ts
import { ConvertKeysError, camelKeys } from "@nexustech/convert";

try {
  camelKeys({ items: [{ user_name: "a", userName: "b" }] });
} catch (error) {
  if (error instanceof ConvertKeysError) {
    error.code; // "collision"
    error.path; // ["items", 0]
    error.message; // Keys "user_name" and "userName" both become "userName" at items.0. Rename or exclude one, or set onCollision: "last".
  }
}
```

A circular reference throws with `code: "circular"`. The same object appearing twice, without a cycle, is fine: it's converted in both places. Values inside `stopPaths` aren't walked, so they can be circular.

### Prototype pollution

Keys are written with `Object.defineProperty`, never by assignment, so a `"__proto__"` key from `JSON.parse` becomes an ordinary own property and can't change any prototype. In the code cases, `__proto__` converts to `__proto` anyway. `constructor` and `prototype` keys are ordinary keys too, and `rename` only looks at its own keys.

## Crockford Base 32

`toCrockford` writes a whole number in [Crockford Base 32](https://www.crockford.com/base32.html), most significant digit first. `fromCrockford` reads it back. Both are pure functions.

```ts
import { CrockfordError, fromCrockford, toCrockford } from "@nexustech/convert";

toCrockford("12345678901"); // "BFXR71N"
toCrockford("12345678901", 9); // "00BFXR71N": padded on the left with 0
toCrockford(9999999999999, 9); // "9317757ZZ"
toCrockford("0x2DFDC1C35", 9); // "00BFXR71N": the same number as above, in hex
fromCrockford("00bfxr71n"); // 12345678901n
fromCrockford("00BFXR71N", 9); // 12345678901n, and the string must be 9 characters
```

- **The number** may be a bigint, a safe integer, or a string: decimal digits, `0x` and hex digits, or `0b` and binary digits, in either case (`toCrockford("0xFF")` is `"7Z"`). No signs, spaces or underscores. Leading zeros are ignored (`0x00ff` is `0xff`), because it's the number that's encoded: pass a `length` for a fixed width, such as 26 for a 128-bit UUID or 52 for a SHA-256 hash.
- **The alphabet** is `0123456789ABCDEFGHJKMNPQRSTVWXYZ`: no I, L, O or U. Output is upper case.
- **Decoding** accepts either case and reads `I` and `L` as `1`, `O` as `0`. Hyphens, spaces and Crockford's optional check symbols are refused.
- **`length`** pads the output with `0` to that many characters. If the number needs more, `toCrockford` throws rather than cut it. On `fromCrockford`, the string must be exactly that long. Nine characters hold any number below 32⁹ (35,184,372,088,832), so every 13-digit number fits.
- **It encodes the number, not bytes.** Byte-oriented Base 32 pads the last 5-bit group, so a 44-bit number held in 6 bytes takes 10 characters. Here it takes 9.
- **Errors** are a `CrockfordError` with a `code`: `invalid_value` (not a whole number of 0 or more), `too_long`, `invalid_length` (a length that isn't a whole number above 0, or a string of the wrong length) or `invalid_character`.
- It checks nothing about what the number means: check an identifier's own check digits before encoding and after decoding.

[`vectors/crockford.json`](vectors/crockford.json) holds test vectors for encoding, decoding and errors (CC0), for checking another implementation against this one. Values are strings, so they hold numbers beyond 2^53.

```ts
import vectors from "@nexustech/convert/vectors/crockford.json" with { type: "json" };
```

## Types

| Type                                                                               | Gives                                  |
| ---------------------------------------------------------------------------------- | -------------------------------------- |
| `CamelCase<S>`, `PascalCase<S>`, `SnakeCase<S>`, `KebabCase<S>`, `ConstantCase<S>` | A string literal type in that case     |
| `ConvertCase<S, C>`                                                                | The same, with the case as a parameter |
| `CamelKeys<T>`, `PascalKeys<T>`, `SnakeKeys<T>`, `KebabKeys<T>`, `ConstantKeys<T>` | `T` with its keys converted, deeply    |
| `ConvertKeys<T, C>`                                                                | The same, with the case as a parameter |
| `Words<S>`                                                                         | A tuple of the words in `S`            |

```ts
type A = CamelCase<"XMLHttpRequest">; // "xmlHttpRequest"
type B = SnakeCase<"addressLine1">; // "address_line_1"
type C = SnakeKeys<{ userId: number; roles: { roleName: string }[] }>; // { user_id: number; roles: { role_name: string }[] }
```

The types follow the same rules as the runtime, acronyms and digits included. Where they differ:

- **Options**: `rename`, `exclude`, `stopPaths` and `deep: false` aren't reflected in the type. Cast the result, or declare the type you expect.
- **Class instances**: the types can't tell a class instance from a plain object, so its keys are converted in the type but not at runtime. Dates, maps, sets, typed arrays, errors, promises and functions are left alone in both.
- **Separators**: the types treat ASCII punctuation and whitespace as separators. Other non-letters, such as `€`, are separators at runtime but part of a word in the type.
- **Non-ASCII letters**: a letter is upper case in the type if it changes with `Lowercase`. Combining marks and letters such as `ß` can split or capitalise differently.
- **Custom functions**: `convertKeys(value, fn)` returns `unknown`.
- **Very long keys**: past TypeScript's recursion limit the type becomes `string`.

## Compared with older helpers

This replaces earlier hand-written helpers of the `transformKeys({ sourceData, keysMap, fn })` and `snakeToCamel` / `camelToSnake` kind. The differences:

- In `transformKeys`, a `keysMap` entry was renamed first and then passed through `fn`. Here, `rename` is final: the new name is used exactly as given.
- `transformKeys` didn't convert inside arrays, and turned dates and other objects into `{}`. Here, arrays of objects are converted and other objects pass through.
- Older regular expressions turned `XMLHttpRequest` into `xmlhttp_request`, and `address_line_1` into `addressLine_1`. Here acronyms and digits follow the rules above.
- `keysMap["constructor"]` used to find `Object`. `rename` only looks at its own keys.
- New here: `exclude`, `stopPaths`, collision and circular reference errors, and types.

## Development

This package lives in the [nexustech-au/utilities](https://github.com/nexustech-au/utilities) monorepo and is developed with [Bun](https://bun.sh).

```sh
bun install
bunx biome check packages/convert
bun test --coverage packages/convert
cd packages/convert && bunx tsc --noEmit && bun run build
```

## Licence

Apache 2.0. See [LICENSE](../../LICENSE).
