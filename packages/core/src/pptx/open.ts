// The one way into an uploaded .pptx (spec 0118, ticket 2): every limit and refusal of the spec is checked here, before
// anything else of the module reads the file, and again for each workbook or other Office package inside it. The file is
// untrusted (AGENTS.md rule 4). Nothing is run, nothing it points to is fetched and nothing is written to disk. A
// refusal is a PptxRefused with a stable code and plain words.

import { readPart, type Parts } from "./package";
import { all, checkXml, parseXml, PptxRefused } from "./xml";
import { unpack, zipEntries } from "./zip";

const MiB = 1024 * 1024;
const MAX_FILE = 20 * MiB;
/** Entries of one package. */
const MAX_ENTRIES = 2000;
/** Entries of the file and every package inside it together. */
const MAX_ALL_ENTRIES = 10000;
/** Bytes unpacked from the file and every package inside it together. */
const MAX_UNPACKED = 200 * MiB;
const MAX_XML = 10 * MiB;
/** A part larger than this may not unpack to more than `MAX_RATIO` times its packed size. */
const RATIO_FROM = MiB;
const MAX_RATIO = 100;
/** A deck, its workbooks, and one more package inside those. */
const MAX_NESTING = 2;

/** What is still allowed for the file as a whole. */
type Budget = { bytes: number; entries: number };

const XML_NAME = /\.(xml|rels|vml)$/i;
const PACKAGE_NAME = /\.(xls[xmb]|xlt[xm]|doc[xm]|ppt[xm])$/i;
// The first bytes of a ZIP entry, and of the older compound file that holds OLE objects and encrypted Office files.
const ZIP = [0x50, 0x4b, 0x03, 0x04];
const COMPOUND = [0xd0, 0xcf, 0x11, 0xe0];
const startsWith = (data: Uint8Array, magic: number[]) => magic.every((byte, i) => data[i] === byte);
/** Whether a compound file has a directory entry of this name (stored in UTF-16). Searched as bytes: Node's own UTF-16
 * search can loop for ever on some buffers. */
const holds = (data: Uint8Array, name: string) => Buffer.from(data.buffer, data.byteOffset, data.byteLength).includes(Buffer.from(name, "utf16le"));

// Macros, ActiveX and OLE controls by what a part is declared as or linked as, whatever it is called. Plain embedded
// objects and chart workbooks are not among them.
const ACTIVE_TYPE = /vbaProject|vbaData|activeX|controlProperties|macroEnabled|macrosheet/i;
const ACTIVE_RELATION = /vbaProject|vbaData|activeX|macrosheet|\/(control|ctrlProp)$/i;
const ACTIVE_NAME = /vbaProject|(^|\/)(activeX|macrosheets)\//i;

/** Refuses a name that is a path out of the package, or not a plain part name. */
function checkName(name: string): void {
  const steps = name.replace(/\/$/, "").split("/");
  const odd = name.length > 260 || /[\\\u0000-\u001f\u007f]/.test(name) || /^[a-z]:/i.test(name);
  if (odd || steps.some((step) => step === "" || step === "." || step === "..")) throw new PptxRefused("unsafe");
}

/** The text of an XML part by its byte order mark, UTF-8 without one. */
function xmlText(data: Uint8Array): string {
  const encoding = data[0] === 0xff && data[1] === 0xfe ? "utf-16le" : data[0] === 0xfe && data[1] === 0xff ? "utf-16be" : "utf-8";
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(data);
  } catch {
    throw new PptxRefused("broken");
  }
}

/** Whether a part with another name says it is XML. Pictures (SVG among them) are never read as XML. */
function looksLikeXml(name: string, data: Uint8Array): boolean {
  if (/\.svg$/i.test(name)) return false;
  const head = Buffer.from(data.subarray(0, 64)).toString("latin1").replace(/\0/g, "");
  return /^(\xef\xbb\xbf|\xff\xfe|\xfe\xff)?\s*<\?xml/.test(head);
}

function checkXmlPart(name: string, data: Uint8Array): void {
  if (data.length > MAX_XML) throw new PptxRefused("too-large");
  // Office writes VML that is not well-formed XML, and this module never reads it: only a DOCTYPE is looked for.
  if (/\.vml$/i.test(name)) {
    if (/<!(DOCTYPE|ENTITY)/i.test(xmlText(data))) throw new PptxRefused("unsafe");
  } else checkXml(xmlText(data));
}

/** Refuses a package that declares or links active content. */
function refuseActiveContent(parts: Parts): void {
  for (const name of parts.keys()) {
    const lower = name.toLowerCase();
    const [tags, attribute, active] =
      lower === "[content_types].xml"
        ? [["types:Default", "types:Override"], "ContentType", ACTIVE_TYPE]
        : lower.endsWith(".rels")
          ? [["rel:Relationship"], "Type", ACTIVE_RELATION]
          : [[], "", ACTIVE_TYPE];
    if (!tags.length) continue;
    const root = parseXml(readPart(parts, name)!);
    if (tags.flatMap((tag) => all(root, tag)).some((e) => active.test(e.attrs[attribute] ?? ""))) throw new PptxRefused("active-content");
  }
}

/** Unpacks the entries of one package within the limits. */
function unpackAll(bytes: Uint8Array, budget: Budget): Parts {
  const entries = zipEntries(bytes, Math.min(MAX_ENTRIES, budget.entries));
  budget.entries -= entries.length;
  // Part names differ by more than upper and lower case.
  const seen = new Set<string>();
  for (const { name } of entries) {
    checkName(name);
    if (seen.has(name.toLowerCase())) throw new PptxRefused("unsafe");
    seen.add(name.toLowerCase());
    if (ACTIVE_NAME.test(name)) throw new PptxRefused("active-content");
  }
  const parts: Parts = new Map();
  for (const entry of entries) {
    let ceiling = Math.min(budget.bytes, XML_NAME.test(entry.name) ? MAX_XML : MAX_UNPACKED);
    ceiling = Math.min(ceiling, Math.max(RATIO_FROM, MAX_RATIO * entry.data.length));
    // What the archive itself states is enough to refuse; a smaller claim is caught while unpacking.
    if (entry.size > ceiling) throw new PptxRefused("too-large");
    const data = unpack(entry, ceiling);
    budget.bytes -= data.length;
    if (!entry.name.endsWith("/")) parts.set(entry.name, data);
    else if (data.length) throw new PptxRefused("unsafe");
  }
  return parts;
}

/** Opens one package, a presentation or a workbook, and everything inside it, or refuses it. */
export function openPackage(bytes: Uint8Array, budget: Budget = { bytes: MAX_UNPACKED, entries: MAX_ALL_ENTRIES }, depth = 0): Parts {
  if (bytes.length > MAX_FILE) throw new PptxRefused("too-large");
  if (startsWith(bytes, COMPOUND)) throw new PptxRefused(holds(bytes, "EncryptedPackage") ? "password-protected" : "not-a-pptx");
  const parts = unpackAll(bytes, budget);
  for (const [name, data] of parts) {
    if (startsWith(data, ZIP) || PACKAGE_NAME.test(name)) {
      if (depth >= MAX_NESTING) throw new PptxRefused("unsafe");
      openPackage(data, budget, depth + 1);
    } else if (startsWith(data, COMPOUND)) {
      // An OLE object or an old Office file: left as it is, unless it carries macros or cannot be looked into.
      if (holds(data, "_VBA_PROJECT")) throw new PptxRefused("active-content");
      if (holds(data, "EncryptedPackage")) throw new PptxRefused("password-protected");
    } else if (XML_NAME.test(name) || looksLikeXml(name, data)) checkXmlPart(name, data);
  }
  refuseActiveContent(parts);
  return parts;
}

const MAIN_TYPES = new Set(["presentation", "slideshow", "template"].map((kind) => `application/vnd.openxmlformats-officedocument.presentationml.${kind}.main+xml`));

/** Opens an uploaded .pptx: `openPackage`, and the presentation part must be declared as a presentation, slideshow or
 * template. */
export function openPptx(bytes: Uint8Array): Parts {
  const parts = openPackage(bytes);
  const source = readPart(parts, "[Content_Types].xml");
  if (!source || !parts.has("ppt/presentation.xml")) throw new PptxRefused("not-a-pptx");
  const root = parseXml(source);
  const declared =
    all(root, "types:Override").find((o) => o.attrs.PartName?.toLowerCase() === "/ppt/presentation.xml") ??
    all(root, "types:Default").find((d) => d.attrs.Extension?.toLowerCase() === "xml");
  if (!MAIN_TYPES.has(declared?.attrs.ContentType ?? "")) throw new PptxRefused("not-a-pptx");
  return parts;
}
