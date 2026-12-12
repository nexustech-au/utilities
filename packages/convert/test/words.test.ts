import { describe, expect, test } from "bun:test";
import {
  toCamel,
  toConstant,
  toKebab,
  toPascal,
  toSentence,
  toSnake,
  toTitle,
  words,
} from "../src/index";

describe("words", () => {
  test.each([
    ["userName", ["user", "Name"]],
    ["UserName", ["User", "Name"]],
    ["user_name", ["user", "name"]],
    ["user-name", ["user", "name"]],
    ["user name", ["user", "name"]],
    ["user.name", ["user", "name"]],
    ["USER_NAME", ["USER", "NAME"]],
    ["  hello--world..x ", ["hello", "world", "x"]],
    ["", []],
    ["___", []],
  ])("splits %p", (input, expected) => {
    expect(words(input)).toEqual(expected);
  });

  test.each([
    ["XMLHttpRequest", ["XML", "Http", "Request"]],
    ["userID", ["user", "ID"]],
    ["userIDs", ["user", "IDs"]],
    ["IDsList", ["IDs", "List"]],
    ["HTTPServer", ["HTTP", "Server"]],
    ["getHTTPSUrl", ["get", "HTTPS", "Url"]],
    ["IOStream", ["IO", "Stream"]],
    ["ID", ["ID"]],
  ])("keeps acronyms together in %p", (input, expected) => {
    expect(words(input)).toEqual(expected);
  });

  test.each([
    ["addressLine1", ["address", "Line", "1"]],
    ["address_line_1", ["address", "line", "1"]],
    ["v2Api", ["v", "2", "Api"]],
    ["base64", ["base", "64"]],
    ["1st place", ["1", "st", "place"]],
    ["sha256Hash", ["sha", "256", "Hash"]],
  ])("makes digits their own word in %p", (input, expected) => {
    expect(words(input)).toEqual(expected);
  });

  test("handles unicode letters and combining marks", () => {
    expect(words("caféCrème")).toEqual(["café", "Crème"]);
    expect(words("naïveBayes")).toEqual(["naïve", "Bayes"]);
    expect(words("éclairAu")).toEqual(["éclair", "Au"]);
    expect(words("́x")).toEqual(["x"]);
    expect(words("日本語Text")).toEqual(["日本語", "Text"]);
    expect(words("straßeNummer")).toEqual(["straße", "Nummer"]);
    expect(words("число_два")).toEqual(["число", "два"]);
    expect(words("١٢٣abc")).toEqual(["١٢٣", "abc"]);
  });
});

describe("code cases", () => {
  const cases = [
    ["user_first_name", "userFirstName", "UserFirstName", "user_first_name", "user-first-name"],
    ["XMLHttpRequest", "xmlHttpRequest", "XmlHttpRequest", "xml_http_request", "xml-http-request"],
    ["userID", "userId", "UserId", "user_id", "user-id"],
    ["addressLine1", "addressLine1", "AddressLine1", "address_line_1", "address-line-1"],
    ["v2Api", "v2Api", "V2Api", "v_2_api", "v-2-api"],
    ["base64", "base64", "Base64", "base_64", "base-64"],
    ["SCREAMING_CASE", "screamingCase", "ScreamingCase", "screaming_case", "screaming-case"],
  ] as const;

  test.each(cases)("converts %p", (input, camel, pascal, snake, kebab) => {
    expect(toCamel(input)).toBe(camel);
    expect(toPascal(input)).toBe(pascal);
    expect(toSnake(input)).toBe(snake);
    expect(toKebab(input)).toBe(kebab);
  });

  test("toConstant", () => {
    expect(toConstant("userFirstName")).toBe("USER_FIRST_NAME");
    expect(toConstant("addressLine1")).toBe("ADDRESS_LINE_1");
  });

  test("keeps leading _, $ and @", () => {
    expect(toCamel("_id")).toBe("_id");
    expect(toSnake("__typeName")).toBe("__type_name");
    expect(toCamel("$ref")).toBe("$ref");
    expect(toKebab("@typeName")).toBe("@type-name");
    expect(toConstant("_private_key")).toBe("_PRIVATE_KEY");
    expect(toPascal("_id")).toBe("_Id");
  });

  test("drops trailing separators", () => {
    expect(toCamel("class_")).toBe("class");
    expect(toCamel("__proto__")).toBe("__proto");
  });

  test("handles empty strings", () => {
    expect(toCamel("")).toBe("");
    expect(toSnake("")).toBe("");
    expect(toTitle("")).toBe("");
  });

  test("handles unicode", () => {
    expect(toCamel("café_crème")).toBe("caféCrème");
    expect(toSnake("ÉcoleNormale")).toBe("école_normale");
    expect(toPascal("𝒳_value")).toBe("𝒳Value");
  });

  test("round trips camel and snake for digits", () => {
    for (const camel of ["addressLine1", "v2Api", "base64", "line12Total"]) {
      expect(toCamel(toSnake(camel))).toBe(camel);
    }
    for (const snake of ["address_line_1", "v_2_api", "user_id", "first_name"]) {
      expect(toSnake(toCamel(snake))).toBe(snake);
    }
  });
});

describe("display cases", () => {
  test.each([
    ["user_first_name", "User First Name", "User first name"],
    ["userID", "User ID", "User ID"],
    ["XMLHttpRequest", "XML Http Request", "XML http request"],
    ["USER_ID", "User Id", "User id"],
    ["addressLine1", "Address Line 1", "Address line 1"],
    ["userIDs", "User IDs", "User IDs"],
  ])("converts %p", (input, title, sentence) => {
    expect(toTitle(input)).toBe(title);
    expect(toSentence(input)).toBe(sentence);
  });
});
