import { describe, expect, test } from "bun:test";
import {
  ConvertKeysError,
  camelKeys,
  constantKeys,
  convertKeys,
  invertRename,
  isPlainObject,
  kebabKeys,
  pascalKeys,
  snakeKeys,
} from "../src/index";

const response = {
  user_id: 42,
  first_name: "Dana",
  address_line_1: "1 George St",
  created_at: new Date("2026-12-15T00:00:00Z"),
  roles: [{ role_name: "admin" }, { role_name: "billing" }],
  metadata: { "Some Key": "kept", nested_value: { a_b: 1 } },
  tags: ["first_tag", "second_tag"],
  nothing: null,
};

describe("convertKeys", () => {
  test("converts deeply through objects and arrays", () => {
    expect(camelKeys(response)).toEqual({
      userId: 42,
      firstName: "Dana",
      addressLine1: "1 George St",
      createdAt: response.created_at,
      roles: [{ roleName: "admin" }, { roleName: "billing" }],
      metadata: { someKey: "kept", nestedValue: { aB: 1 } },
      tags: ["first_tag", "second_tag"],
      nothing: null,
    });
  });

  test("never changes the input", () => {
    const input = { user_id: 1, nested: { first_name: "x" } };
    const copy = structuredClone(input);
    camelKeys(input);
    expect(input).toEqual(copy);
  });

  test("round trips an API payload", () => {
    const stopPaths = ["metadata"];
    const camel = camelKeys(response, { stopPaths });
    expect(snakeKeys(camel, { stopPaths })).toEqual(response as never);
  });

  test("has shortcuts for each case", () => {
    expect(pascalKeys({ user_id: 1 })).toEqual({ UserId: 1 });
    expect(kebabKeys({ userId: 1 })).toEqual({ "user-id": 1 });
    expect(constantKeys({ userId: 1 })).toEqual({ USER_ID: 1 });
    expect(convertKeys({ userId: 1 }, "snake")).toEqual({ user_id: 1 });
  });

  test("takes a function for the case", () => {
    expect(convertKeys({ a: { b: 1 } }, (key) => `x_${key}`)).toEqual({ x_a: { x_b: 1 } });
  });

  test("rejects unknown cases", () => {
    // @ts-expect-error not a case name
    expect(() => convertKeys({}, "train")).toThrow('Unknown case "train"');
    // @ts-expect-error not a case name
    expect(() => convertKeys({}, "toString")).toThrow(TypeError);
  });

  test("returns primitives and top-level arrays", () => {
    expect(camelKeys(5)).toBe(5);
    expect(camelKeys("a_b")).toBe("a_b");
    expect(camelKeys(null)).toBe(null);
    expect(camelKeys(undefined)).toBe(undefined);
    expect(camelKeys([{ a_b: 1 }, [{ c_d: 2 }]])).toEqual([{ aB: 1 }, [{ cD: 2 }]]);
  });

  test("passes non-plain values through untouched", () => {
    class Money {
      cents_value = 100;
    }
    const values = {
      date: new Date(0),
      map: new Map([["a_b", 1]]),
      set: new Set(["a_b"]),
      regex: /a_b/,
      bytes: new Uint8Array([1, 2]),
      buffer: new ArrayBuffer(2),
      money: new Money(),
      error: new Error("x"),
      fn: () => 1,
    };
    const result = camelKeys(values);
    for (const [key, value] of Object.entries(values)) {
      expect((result as Record<string, unknown>)[key]).toBe(value);
    }
    // Types can't tell class instances from plain objects, so this needs a cast.
    expect((result.money as unknown as Money).cents_value).toBe(100);
  });

  test("converts null-prototype objects and keeps the null prototype", () => {
    const bare = Object.create(null) as Record<string, unknown>;
    bare.user_id = 1;
    const result = camelKeys({ bare_value: bare }).bareValue as Record<string, unknown>;
    expect(Object.getPrototypeOf(result)).toBe(null);
    expect(result.userId).toBe(1);
  });

  test("only converts own enumerable string keys", () => {
    const symbol = Symbol("s");
    const input = { a_b: 1, [symbol]: 2 };
    Object.defineProperty(input, "hidden_key", { value: 3, enumerable: false });
    const result = camelKeys(input) as Record<string | symbol, unknown>;
    expect(Object.keys(result)).toEqual(["aB"]);
    expect(result[symbol]).toBeUndefined();
  });
});

describe("deep", () => {
  test("deep: false converts only the first object level", () => {
    const nested = { first_name: "x" };
    const result = camelKeys({ user_id: 1, user_info: nested }, { deep: false });
    expect(result).toEqual({ userId: 1, userInfo: { first_name: "x" } } as never);
    expect(result.userInfo).toBe(nested as never);
  });

  test("deep: false treats a top-level array as transparent", () => {
    expect(camelKeys([{ a_b: { c_d: 1 } }], { deep: false })).toEqual([
      { aB: { c_d: 1 } },
    ] as never);
  });
});

describe("exclude", () => {
  test("leaves excluded keys exactly as they are, but converts their values", () => {
    const result = camelKeys(
      { user_id: 1, legacy_field: { inner_key: 1 }, x_api_key: "k" },
      { exclude: ["legacy_field", /^x_/] },
    );
    expect(result).toEqual({ userId: 1, legacy_field: { innerKey: 1 }, x_api_key: "k" } as never);
  });

  test("takes a single matcher", () => {
    expect(camelKeys({ a_b: 1, c_d: 2 }, { exclude: "a_b" })).toEqual({ a_b: 1, cD: 2 } as never);
  });

  test("works with global and sticky patterns every time", () => {
    const pattern = /_x$/g;
    expect(camelKeys({ a_x: 1, b_x: 2, c_x: 3 }, { exclude: pattern })).toEqual({
      a_x: 1,
      b_x: 2,
      c_x: 3,
    } as never);
  });

  test("passes the key and its path to a predicate", () => {
    const seen: unknown[] = [];
    const result = camelKeys(
      { items: [{ item_id: 1, sku_code: "A" }] },
      {
        exclude: (key, path) => {
          seen.push(path);
          return key === "sku_code" && path[0] === "items";
        },
      },
    );
    expect(result).toEqual({ items: [{ itemId: 1, sku_code: "A" }] } as never);
    expect(seen).toEqual([["items"], ["items", 0, "item_id"], ["items", 0, "sku_code"]]);
  });
});

describe("rename", () => {
  const ids = { user_id: "userID", api_url: "apiURL" };

  test("wins over the rule", () => {
    expect(camelKeys({ user_id: 1, api_url: "u", other_key: 2 }, { rename: ids })).toEqual({
      userID: 1,
      apiURL: "u",
      otherKey: 2,
    } as never);
  });

  test("round trips with invertRename", () => {
    const request = { userID: 1, apiURL: "u", otherKey: 2, nested: { userID: 3 } };
    const snake = snakeKeys(request, { rename: invertRename(ids) });
    expect(snake).toEqual({
      user_id: 1,
      api_url: "u",
      other_key: 2,
      nested: { user_id: 3 },
    } as never);
    expect(camelKeys(snake, { rename: ids })).toEqual(request as never);
  });

  test("ignores inherited properties of the map", () => {
    expect(camelKeys({ constructor_name: 1, toString: 2 }, { rename: {} })).toEqual({
      constructorName: 1,
      toString: 2,
    });
  });

  test("invertRename refuses maps it can't invert", () => {
    expect(() => invertRename({ a: "x", b: "x" })).toThrow(
      `Can't invert rename: "a" and "b" both become "x"`,
    );
  });

  test("invertRename handles __proto__ safely", () => {
    const inverted = invertRename(JSON.parse('{"a": "__proto__"}'));
    expect(Object.keys(inverted)).toEqual(["__proto__"]);
    expect(Object.getOwnPropertyDescriptor(inverted, "__proto__")?.value).toBe("a");
  });
});

describe("stopPaths", () => {
  test("leaves the value at a path untouched", () => {
    const result = camelKeys(response, { stopPaths: ["metadata"] });
    expect(result.metadata).toBe(response.metadata as never);
    expect(result.firstName).toBe("Dana");
  });

  test("matches any key or index with *", () => {
    const input = {
      items: [
        { item_id: 1, attributes: { colour_name: "red" } },
        { item_id: 2, attributes: { size_code: "L" } },
      ],
    };
    expect(camelKeys(input, { stopPaths: ["items.*.attributes"] })).toEqual({
      items: [
        { itemId: 1, attributes: { colour_name: "red" } },
        { itemId: 2, attributes: { size_code: "L" } },
      ],
    } as never);
  });

  test("matches keys before or after conversion, so one list works both ways", () => {
    const stopPaths = ["custom_fields"];
    const camel = camelKeys({ custom_fields: { my_field: 1 } }, { stopPaths });
    expect(camel).toEqual({ customFields: { my_field: 1 } } as never);
    expect(snakeKeys(camel, { stopPaths })).toEqual({ custom_fields: { my_field: 1 } } as never);
  });

  test("matches array indexes", () => {
    expect(camelKeys([{ a_b: 1 }, { a_b: 2 }], { stopPaths: ["1"] })).toEqual([
      { aB: 1 },
      { a_b: 2 },
    ] as never);
  });

  test("does not match shorter or longer paths", () => {
    expect(camelKeys({ a_b: { c_d: { e_f: 1 } } }, { stopPaths: ["a_b.c_d.e_f.g"] })).toEqual({
      aB: { cD: { eF: 1 } },
    });
  });
});

describe("collisions", () => {
  test("throw by default", () => {
    let error: unknown;
    try {
      camelKeys({ items: [{ user_name: "a", userName: "b" }] });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ConvertKeysError);
    const { code, path, message, name } = error as ConvertKeysError;
    expect(name).toBe("ConvertKeysError");
    expect(code).toBe("collision");
    expect(path).toEqual(["items", 0]);
    expect(message).toBe(
      'Keys "user_name" and "userName" both become "userName" at items.0. ' +
        'Rename or exclude one, or set onCollision: "last".',
    );
  });

  test("report the top level", () => {
    expect(() => snakeKeys({ userName: 1, user_name: 2 })).toThrow("at the top level");
  });

  test("keep the last value with onCollision: last", () => {
    expect(camelKeys({ user_name: "a", userName: "b" }, { onCollision: "last" })).toEqual({
      userName: "b",
    } as never);
  });

  test("count renamed and excluded keys", () => {
    expect(() => camelKeys({ a: 1, b: 2 }, { rename: { a: "b" } })).toThrow(ConvertKeysError);
  });
});

describe("circular references", () => {
  test("throw a clear error", () => {
    const node: Record<string, unknown> = { node_name: "a" };
    node.child_node = { parent_node: node };
    expect(() => camelKeys(node)).toThrow("Circular reference at child_node.parent_node");
  });

  test("throw for arrays too", () => {
    const list: unknown[] = [];
    list.push({ items: list });
    let error: unknown;
    try {
      camelKeys(list);
    } catch (caught) {
      error = caught;
    }
    expect((error as ConvertKeysError).code).toBe("circular");
    expect((error as ConvertKeysError).path).toEqual([0, "items"]);
  });

  test("allow the same object in two places", () => {
    const shared = { shared_key: 1 };
    expect(camelKeys({ a_a: shared, b_b: [shared, shared] })).toEqual({
      aA: { sharedKey: 1 },
      bB: [{ sharedKey: 1 }, { sharedKey: 1 }],
    });
  });

  test("are not checked inside stop paths", () => {
    const node: Record<string, unknown> = {};
    node.self = node;
    expect(camelKeys({ raw_data: node }, { stopPaths: ["raw_data"] }).rawData).toBe(node);
  });
});

describe("prototype pollution", () => {
  const hostile =
    '{"__proto__": {"polluted": true}, "constructor": {"prototype": {"polluted": true}}, "prototype": {"polluted": true}}';

  test("JSON with __proto__, constructor and prototype keys can't pollute", () => {
    const input = JSON.parse(hostile);
    const result = camelKeys(input) as Record<string, unknown>;
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(Object.keys(result)).toEqual(["__proto", "constructor", "prototype"]);
  });

  test("a __proto__ key that survives conversion becomes an own property", () => {
    const input = JSON.parse(hostile);
    for (const options of [
      { exclude: "__proto__" },
      { rename: JSON.parse('{"__proto__": "__proto__"}') },
    ]) {
      const result = camelKeys(input, options) as Record<string, unknown>;
      expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
      expect(Object.hasOwn(result, "__proto__")).toBe(true);
      expect(Object.getOwnPropertyDescriptor(result, "__proto__")?.value).toEqual({
        polluted: true,
      });
      expect((result as { polluted?: unknown }).polluted).toBeUndefined();
    }
    const identity = convertKeys(input, (key) => key) as Record<string, unknown>;
    expect(Object.hasOwn(identity, "__proto__")).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
  });

  test("renaming to constructor or prototype is safe", () => {
    const result = convertKeys({ a: { b: 1 } }, () => "constructor") as Record<string, unknown>;
    expect(Object.hasOwn(result, "constructor")).toBe(true);
    expect(({} as { constructor: unknown }).constructor).toBe(Object);
  });
});

describe("isPlainObject", () => {
  test("accepts plain objects", () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject(JSON.parse("{}"))).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
  });

  test("rejects everything else", () => {
    for (const value of [null, undefined, 1, "x", [], new Date(), new Map(), new (class {})()]) {
      expect(isPlainObject(value)).toBe(false);
    }
  });
});
