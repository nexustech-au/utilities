// Compile-time checks: `bunx tsc --noEmit` fails if any of these are wrong.
import { expect, test } from "bun:test";
import {
  type CamelCase,
  type CamelKeys,
  type ConstantCase,
  type ConvertCase,
  camelKeys,
  convertKeys,
  type KebabCase,
  type KebabKeys,
  type PascalCase,
  type SnakeCase,
  type SnakeKeys,
  snakeKeys,
  toCamel,
  toSnake,
  type Words,
} from "../src/index";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
function assertType<T extends true>(): T | undefined {
  return undefined;
}

test("string case types follow the runtime rules", () => {
  assertType<Equal<CamelCase<"user_first_name">, "userFirstName">>();
  assertType<Equal<CamelCase<"XMLHttpRequest">, "xmlHttpRequest">>();
  assertType<Equal<CamelCase<"address_line_1">, "addressLine1">>();
  assertType<Equal<CamelCase<"_id">, "_id">>();
  assertType<Equal<CamelCase<"$ref">, "$ref">>();
  assertType<Equal<CamelCase<"SCREAMING_CASE">, "screamingCase">>();
  assertType<Equal<CamelCase<"">, "">>();
  assertType<Equal<PascalCase<"user-id">, "UserId">>();
  assertType<Equal<SnakeCase<"addressLine1">, "address_line_1">>();
  assertType<Equal<SnakeCase<"userID">, "user_id">>();
  assertType<Equal<SnakeCase<"userIDs">, "user_ids">>();
  assertType<Equal<SnakeCase<"HTTPServer">, "http_server">>();
  assertType<Equal<SnakeCase<"v2Api">, "v_2_api">>();
  assertType<Equal<SnakeCase<"base64">, "base_64">>();
  assertType<Equal<SnakeCase<"__typeName">, "__type_name">>();
  assertType<Equal<SnakeCase<"some key.name">, "some_key_name">>();
  assertType<Equal<KebabCase<"userId">, "user-id">>();
  assertType<Equal<ConstantCase<"userId">, "USER_ID">>();
  assertType<Equal<ConvertCase<"user_id", "camel">, "userId">>();
  assertType<Equal<CamelCase<string>, string>>();
  assertType<Equal<Words<"XMLHttpRequest">, ["XML", "Http", "Request"]>>();
  assertType<Equal<Words<"IDsList">, ["IDs", "List"]>>();
  assertType<Equal<Words<string>, string[]>>();

  // The types match the runtime for these.
  expect(toCamel("XMLHttpRequest")).toBe("xmlHttpRequest");
  expect(toSnake("userIDs")).toBe("user_ids");
});

test("key types convert deeply", () => {
  interface ApiUser {
    user_id: number;
    first_name?: string;
    created_at: Date;
    roles: { role_name: string }[];
    address: { address_line_1: string; post_code: string } | null;
    tuple: [{ a_b: 1 }, string];
    readonly read_only: boolean;
    meta: Record<string, unknown>;
    fn: () => void;
  }
  type User = CamelKeys<ApiUser>;
  assertType<
    Equal<
      User,
      {
        userId: number;
        firstName?: string;
        createdAt: Date;
        roles: { roleName: string }[];
        address: { addressLine1: string; postCode: string } | null;
        tuple: [{ aB: 1 }, string];
        readonly readOnly: boolean;
        meta: Record<string, unknown>;
        fn: () => void;
      }
    >
  >();
  assertType<
    Equal<SnakeKeys<{ userId: { firstName: string }[] }>, { user_id: { first_name: string }[] }>
  >();
  assertType<Equal<KebabKeys<{ userId: 1 }>, { "user-id": 1 }>>();
  assertType<Equal<CamelKeys<{ 1: "a"; [Symbol.iterator]: 1 }>, { 1: "a" }>>();
  assertType<Equal<CamelKeys<string>, string>>();

  const user = camelKeys({ user_id: 1, roles: [{ role_name: "admin" }] });
  assertType<Equal<typeof user, { userId: number; roles: { roleName: string }[] }>>();
  const back = snakeKeys(user);
  assertType<Equal<typeof back, { user_id: number; roles: { role_name: string }[] }>>();
  const custom = convertKeys({ a: 1 }, (key) => key.toUpperCase());
  assertType<Equal<typeof custom, unknown>>();

  expect(user.roles[0]?.roleName).toBe("admin");
  expect(back.user_id).toBe(1);
});
