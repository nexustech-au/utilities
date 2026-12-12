import { describe, expect, test } from "bun:test";
import { parseXml, XmlParseError } from "../src/index";

describe("parseXml", () => {
  test("reads elements, repeats, empty elements and text", () => {
    const doc = parseXml(
      `<?xml version="1.0" encoding="utf-8"?>
      <!-- a comment -->
      <a:root xmlns:a="urn:x" id='1>2'>
        <one>first</one>
        <many><v>1</v></many>
        <many><v>2</v></many>
        <empty />
        <blank></blank>
      </a:root>`,
    );
    expect(JSON.parse(JSON.stringify(doc))).toEqual({
      root: { one: "first", many: [{ v: "1" }, { v: "2" }], empty: "", blank: "" },
    });
  });

  test("puts a third repeat in the same array", () => {
    const doc = parseXml("<r><x>1</x><x>2</x><x>3</x></r>");
    expect(JSON.parse(JSON.stringify(doc))).toEqual({ r: { x: ["1", "2", "3"] } });
  });

  test("decodes entities and keeps CDATA as written", () => {
    const doc = parseXml(
      "<r><a>Tom &amp; Jerry &lt;&gt; &quot;&apos; &#65;&#x42;</a><b><![CDATA[&amp; <raw>]]> tail</b></r>",
    );
    expect(doc.r).toEqual(
      Object.assign(Object.create(null), { a: `Tom & Jerry <> "' AB`, b: "&amp; <raw> tail" }),
    );
  });

  test("ignores a byte order mark", () => {
    expect(Object.keys(parseXml("﻿<r>1</r>"))).toEqual(["r"]);
  });

  test("objects have no prototype, so __proto__ elements are harmless", () => {
    const doc = parseXml("<r><__proto__><polluted>yes</polluted></__proto__></r>");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(doc.r)).toBeNull();
  });

  test.each([
    ['<!DOCTYPE r [<!ENTITY x "boom">]><r>&x;</r>', "DOCTYPE"],
    ["<r>&custom;</r>", "Unknown entity"],
    ["<r>&#0;</r>", "Invalid character"],
    ["<r>&#xD800;</r>", "Invalid character"],
    ["<r>&#x110000;</r>", "Invalid character"],
    ["<r><!-- open</r>", "Unclosed comment"],
    ["<r><![CDATA[open</r>", "Unclosed CDATA"],
    ["<?xml open", "Unclosed processing"],
    ["<r></r", "Unclosed end tag"],
    ["<r><a></b></r>", "Unexpected end tag"],
    ["</r>", "Unexpected end tag"],
    ["<r", "Unclosed start tag"],
    ["< >", "Missing element name"],
    ["<r></r><s></s>", "More than one root"],
    ["<r><a>", "Unclosed element"],
    ["", "No root element"],
    ["text<r></r>", "Text outside"],
    ["<r>\u0000</r>", "NUL"],
  ])("rejects %p", (xml, message) => {
    expect(() => parseXml(xml)).toThrow(message);
  });

  test("limits size and depth", () => {
    expect(() => parseXml("<r>12345</r>", { maxLength: 5 })).toThrow(XmlParseError);
    const deep = `${"<a>".repeat(10)}${"</a>".repeat(10)}`;
    expect(() => parseXml(deep, { maxDepth: 5 })).toThrow("deeper");
    expect(() => parseXml(deep)).not.toThrow();
  });

  test("text after the root is rejected but whitespace is fine", () => {
    expect(() => parseXml("<r></r>\n  ")).not.toThrow();
    expect(() => parseXml("<r></r>tail")).toThrow("Text outside");
  });
});
