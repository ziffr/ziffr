// Reading the XML inside an uploaded Office file (spec 0118, ticket 1). The file is edited by replacing stretches of the
// original text, never by writing a document out again, so this keeps for every element where it stands in the source.
// The XML is untrusted: a DOCTYPE (and with it any entity) and an encoding other than UTF-8 or UTF-16 are refused, and the
// depth and the number of elements, attributes and pieces of text are limited: each costs far more memory than its bytes.

import { SaxesParser } from "saxes";

// The words a person reads for each refusal.
const REFUSALS = {
  "not-a-pptx": "This is not a PowerPoint file (.pptx).",
  "password-protected": "This file is protected with a password. Save a copy without one and try again.",
  "too-large": "This file is too large, or unpacks to too much, to be opened.",
  "active-content": "This file holds macros, ActiveX controls or add-ins. Save it as a .pptx without them and try again.",
  unsafe: "This file holds something that is not opened, for safety.",
  broken: "This file is damaged and cannot be read.",
};

/** Why a file is refused as a whole; `code` is stable for callers, the message is plain words for a person. */
export class PptxRefused extends Error {
  readonly code: keyof typeof REFUSALS;
  constructor(code: keyof typeof REFUSALS) {
    super(REFUSALS[code]);
    this.code = code;
    this.name = "PptxRefused";
  }
}

const MAX_DEPTH = 100;
/** Elements, attributes and pieces of text of one XML part. */
export const MAX_PART_NODES = 500_000;

/** Sets the refusals shared by both ways of reading XML. The returned `count` is to be called for every element and
 * piece of text (attributes are counted here), and throws past `max`; `nodes` is how many were counted. */
function guard(parser: SaxesParser<{ xmlns: true }>, max: number) {
  const read = {
    nodes: 0,
    count: () => {
      if (++read.nodes > max) throw new PptxRefused("too-large");
    },
  };
  parser.on("error", () => {
    throw new PptxRefused("broken");
  });
  parser.on("doctype", () => {
    throw new PptxRefused("unsafe");
  });
  parser.on("xmldecl", ({ encoding }) => {
    if (encoding && !/^utf-(8|16(le|be)?)$/i.test(encoding)) throw new PptxRefused("unsafe");
  });
  // As each attribute is read, so one element with a great many is stopped in time.
  parser.on("attribute", read.count);
  return read;
}

// Namespaces by the prefix this module calls them, whatever prefix the file itself uses.
const PREFIXES: Record<string, string> = {
  "http://schemas.openxmlformats.org/drawingml/2006/main": "a",
  "http://schemas.openxmlformats.org/drawingml/2006/chart": "c",
  "http://schemas.openxmlformats.org/drawingml/2006/diagram": "dgm",
  "http://schemas.openxmlformats.org/presentationml/2006/main": "p",
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships": "r",
  "http://schemas.openxmlformats.org/markup-compatibility/2006": "mc",
  "http://schemas.microsoft.com/office/drawing/2012/chart": "c15",
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main": "x",
  "http://schemas.openxmlformats.org/package/2006/relationships": "rel",
  "http://schemas.openxmlformats.org/package/2006/content-types": "types",
};

/** One element and where it stands: `start`..`end` is all of it, `inner`..`close` what is between its tags. */
export type Element = {
  /** "a:t" and the like, by namespace, not by the file's prefix. */
  name: string;
  /** The tag as the file writes it, needed to write a sibling. */
  tag: string;
  attrs: Record<string, string>;
  children: Element[];
  text: string;
  start: number;
  inner: number;
  close: number;
  end: number;
};

/** One stretch of the source to replace; `start === end` inserts. */
export type Splice = { start: number; end: number; with: string };

/** Parses one XML part into its root element; throws PptxRefused for a DOCTYPE, deep nesting, too much in it or broken XML. */
export function parseXml(source: string): Element {
  const parser = new SaxesParser({ xmlns: true });
  const open: Element[] = [];
  let root: Element | null = null;
  let started = 0;
  const read = guard(parser, MAX_PART_NODES);
  parser.on("opentagstart", () => {
    read.count();
    started = source.lastIndexOf("<", parser.position - 1);
  });
  parser.on("opentag", (tag) => {
    if (open.length >= MAX_DEPTH) throw new PptxRefused("unsafe");
    const prefix = PREFIXES[tag.uri];
    const attrs: Record<string, string> = Object.create(null);
    for (const a of Object.values(tag.attributes)) attrs[PREFIXES[a.uri] ? `${PREFIXES[a.uri]}:${a.local}` : a.name] = a.value;
    const element: Element = { name: prefix ? `${prefix}:${tag.local}` : tag.name, tag: tag.name, attrs, children: [], text: "", start: started, inner: parser.position, close: parser.position, end: parser.position };
    if (open.length) open[open.length - 1].children.push(element);
    else root = element;
    open.push(element);
  });
  const addText = (text: string) => {
    read.count();
    if (open.length) open[open.length - 1].text += text;
  };
  parser.on("text", addText);
  parser.on("cdata", addText);
  parser.on("closetag", () => {
    const element = open.pop()!;
    element.end = parser.position;
    // A self-closing element ends where its opening tag does; it has no inside.
    element.close = element.end === element.inner ? element.inner : source.lastIndexOf("</", element.end - 1);
  });
  parser.write(source).close();
  if (!root) throw new PptxRefused("broken");
  return root;
}

/** Refuses XML with a DOCTYPE, nested too deeply, with more than `max` in it or broken, without building anything from
 * it. Returns how many elements, attributes and pieces of text it holds. */
export function checkXml(source: string, max = MAX_PART_NODES): number {
  const parser = new SaxesParser({ xmlns: true });
  const read = guard(parser, Math.min(max, MAX_PART_NODES));
  let depth = 0;
  let elements = 0;
  parser.on("opentag", () => {
    elements++;
    if (++depth > MAX_DEPTH) throw new PptxRefused("unsafe");
  });
  parser.on("opentagstart", read.count);
  parser.on("text", read.count);
  parser.on("cdata", read.count);
  parser.on("closetag", () => {
    depth--;
  });
  parser.write(source).close();
  if (!elements) throw new PptxRefused("broken");
  return read.nodes;
}

/** The first child of a name. */
export function child(element: Element | undefined, name: string): Element | undefined {
  return element?.children.find((c) => c.name === name);
}

/** All children of a name. */
export function children(element: Element | undefined, name: string): Element[] {
  return element ? element.children.filter((c) => c.name === name) : [];
}

/** The element reached by following first children of these names. */
export function path(element: Element | undefined, ...names: string[]): Element | undefined {
  return names.reduce<Element | undefined>((found, name) => child(found, name), element);
}

/** Every element of a name below this one, in document order. */
export function all(element: Element, name: string, into: Element[] = []): Element[] {
  for (const c of element.children) {
    if (c.name === name) into.push(c);
    all(c, name, into);
  }
  return into;
}

/** Text made safe for an XML text node or attribute; characters XML cannot hold are dropped. */
export function escapeXml(text: string): string {
  return text
    .replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** The source with the splices applied; splices must not overlap. */
export function splice(source: string, splices: Splice[]): string {
  const sorted = [...splices].sort((a, b) => a.start - b.start || a.end - b.end);
  let out = "";
  let at = 0;
  for (const s of sorted) {
    if (s.start < at) throw new PptxRefused("broken");
    out += source.slice(at, s.start) + s.with;
    at = s.end;
  }
  return out + source.slice(at);
}

/** The splice that sets what is inside an element, opening a self-closing tag if needed. */
export function setInner(source: string, element: Element, inner: string): Splice {
  if (element.end !== element.inner || !source.slice(element.start, element.end).endsWith("/>")) {
    return { start: element.inner, end: element.close, with: inner };
  }
  return { start: element.end - 2, end: element.end, with: `>${inner}</${element.tag}>` };
}

/** The splice that sets one attribute of an element's opening tag. */
export function setAttribute(source: string, element: Element, name: string, value: string): Splice {
  const tag = source.slice(element.start, element.inner);
  const found = new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*')`).exec(tag);
  if (found) return { start: element.start + found.index, end: element.start + found.index + found[0].length, with: ` ${name}="${escapeXml(value)}"` };
  const at = element.start + 1 + element.tag.length;
  return { start: at, end: at, with: ` ${name}="${escapeXml(value)}"` };
}

/** The splice that takes an element out. */
export function remove(element: Element): Splice {
  return { start: element.start, end: element.end, with: "" };
}
