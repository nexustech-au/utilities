/**
 * A small, safe XML reader for the ABR's simple documents.
 *
 * It reads elements, text, the five predefined entities, numeric character
 * references and CDATA. It ignores attributes, comments, processing
 * instructions and namespace prefixes. It rejects DOCTYPE declarations, so no
 * entity can be defined and nothing can expand. Input size and nesting depth
 * are limited.
 *
 * The result: an element with child elements becomes an object (with no
 * prototype) keyed by local name; a repeated child becomes an array; an element
 * with no child elements becomes its text (an empty string when empty).
 */

/** A parsed XML value. */
export type XmlValue = string | XmlObject | XmlValue[];

/** A parsed XML element with children. */
export interface XmlObject {
  [name: string]: XmlValue;
}

/** Limits for {@link parseXml}. */
export interface ParseXmlOptions {
  /** Largest input accepted, in characters. Default 5,000,000. */
  maxLength?: number;
  /** Deepest nesting accepted. Default 64. */
  maxDepth?: number;
}

/** Thrown when the XML is malformed or breaks a limit. */
export class XmlParseError extends Error {
  override name = "XmlParseError";
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body.startsWith("#")) {
      const code = body[1] === "x" ? Number.parseInt(body.slice(2), 16) : Number(body.slice(1));
      if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) || code === 0) {
        throw new XmlParseError(`Invalid character reference ${match}`);
      }
      return String.fromCodePoint(code);
    }
    const value = ENTITIES[body];
    if (value === undefined) throw new XmlParseError(`Unknown entity ${match}`);
    return value;
  });
}

function localName(qualified: string): string {
  const colon = qualified.indexOf(":");
  return colon === -1 ? qualified : qualified.slice(colon + 1);
}

interface Frame {
  name: string;
  children: XmlObject;
  hasChildren: boolean;
  text: string;
}

function addChild(parent: Frame, name: string, value: XmlValue): void {
  parent.hasChildren = true;
  const existing = parent.children[name];
  if (existing === undefined) parent.children[name] = value;
  else if (Array.isArray(existing)) existing.push(value);
  else parent.children[name] = [existing, value];
}

function newObject(): XmlObject {
  return Object.create(null) as XmlObject;
}

/** Parse an XML document. Returns an object with the root element as its only key. */
export function parseXml(xml: string, options: ParseXmlOptions = {}): XmlObject {
  const maxLength = options.maxLength ?? 5_000_000;
  const maxDepth = options.maxDepth ?? 64;
  if (xml.length > maxLength) throw new XmlParseError(`XML is longer than ${maxLength} characters`);
  if (xml.includes("\u0000")) throw new XmlParseError("XML can't contain NUL characters");

  const root: Frame = { name: "", children: newObject(), hasChildren: false, text: "" };
  const stack: Frame[] = [root];
  let index = xml.charCodeAt(0) === 0xfeff ? 1 : 0;
  let sawRoot = false;

  while (index < xml.length) {
    const top = stack[stack.length - 1] as Frame;
    const open = xml.indexOf("<", index);
    if (open === -1) {
      top.text += xml.slice(index);
      break;
    }
    if (open > index) top.text += xml.slice(index, open);

    if (xml.startsWith("<!--", open)) {
      const end = xml.indexOf("-->", open + 4);
      if (end === -1) throw new XmlParseError("Unclosed comment");
      index = end + 3;
    } else if (xml.startsWith("<![CDATA[", open)) {
      const end = xml.indexOf("]]>", open + 9);
      if (end === -1) throw new XmlParseError("Unclosed CDATA section");
      // Mark CDATA text so entity decoding leaves it alone.
      top.text += `\u0000${xml.slice(open + 9, end)}\u0000`;
      index = end + 3;
    } else if (xml.startsWith("<?", open)) {
      const end = xml.indexOf("?>", open + 2);
      if (end === -1) throw new XmlParseError("Unclosed processing instruction");
      index = end + 2;
    } else if (xml.startsWith("<!", open)) {
      throw new XmlParseError("DOCTYPE and other declarations are not allowed");
    } else if (xml[open + 1] === "/") {
      const end = xml.indexOf(">", open + 2);
      if (end === -1) throw new XmlParseError("Unclosed end tag");
      const name = localName(xml.slice(open + 2, end).trim());
      const frame = stack.pop() as Frame;
      if (stack.length === 0 || frame.name !== name) {
        throw new XmlParseError(`Unexpected end tag </${name}>`);
      }
      addChild(stack[stack.length - 1] as Frame, name, finish(frame));
      index = end + 1;
    } else {
      const end = findTagEnd(xml, open + 1);
      const selfClosing = xml[end - 1] === "/";
      const body = xml.slice(open + 1, selfClosing ? end - 1 : end);
      const match = /^[^\s/>]+/.exec(body);
      if (match === null) throw new XmlParseError("Missing element name");
      const name = localName(match[0]);
      if (stack.length === 1) {
        if (sawRoot) throw new XmlParseError("More than one root element");
        sawRoot = true;
      }
      if (selfClosing) addChild(top, name, "");
      else {
        if (stack.length > maxDepth)
          throw new XmlParseError(`XML is nested deeper than ${maxDepth}`);
        stack.push({ name, children: newObject(), hasChildren: false, text: "" });
      }
      index = end + 1;
    }
  }

  if (stack.length !== 1) throw new XmlParseError("Unclosed element");
  if (!sawRoot) throw new XmlParseError("No root element");
  if (root.text.replaceAll("\u0000", "").trim() !== "") {
    throw new XmlParseError("Text outside the root element");
  }
  return root.children;
}

/** Find the ">" that ends a start tag, skipping quoted attribute values. */
function findTagEnd(xml: string, from: number): number {
  let quote: string | null = null;
  for (let i = from; i < xml.length; i++) {
    const char = xml[i];
    if (quote !== null) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === ">") return i;
  }
  throw new XmlParseError("Unclosed start tag");
}

function finish(frame: Frame): XmlValue {
  if (frame.hasChildren) return frame.children;
  // Split on the CDATA markers: even parts are ordinary text, odd parts CDATA.
  return frame.text
    .split("\u0000")
    .map((part, i) => (i % 2 === 0 ? decodeEntities(part) : part))
    .join("")
    .trim();
}
