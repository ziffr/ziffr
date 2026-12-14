// Opening and closing the ZIP of an uploaded .pptx, or of a workbook inside it (spec 0118, ticket 1). Nothing is written
// to disk, nothing the file points to is fetched, and the sizes are limited before anything is unpacked. The full set of
// limits and refusals is ticket 2: until then nothing in the app may call this module.

import { unzipSync, zipSync, type Zippable } from "fflate";
import { all, parseXml, PptxRefused } from "./xml";

const MAX_FILE = 20 * 1024 * 1024;
const MAX_ENTRIES = 2000;
const MAX_UNPACKED = 200 * 1024 * 1024;
const MAX_XML = 10 * 1024 * 1024;

/** The entries of an opened file by name, in the order they came. */
export type Parts = Map<string, Uint8Array>;

/** Unzips within the limits. fflate unpacks into a buffer of the size the entry states and never grows it, so the sum of
 * the stated sizes bounds the memory used. */
export function openZip(bytes: Uint8Array): Parts {
  if (bytes.length > MAX_FILE) throw new PptxRefused("too-large");
  const names = new Set<string>();
  let unpacked = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (entry) => {
        const name = entry.name;
        if (names.has(name) || name.startsWith("/") || name.includes("\\") || name.split("/").includes("..")) throw new PptxRefused("unsafe");
        names.add(name);
        unpacked += Math.max(entry.originalSize, entry.size);
        if (names.size > MAX_ENTRIES || unpacked > MAX_UNPACKED) throw new PptxRefused("too-large");
        if (/\.(xml|rels|vml)$/i.test(name) && entry.originalSize > MAX_XML) throw new PptxRefused("too-large");
        return true;
      },
    });
  } catch (error) {
    if (error instanceof PptxRefused) throw error;
    throw new PptxRefused("not-a-pptx");
  }
  return new Map(Object.entries(files));
}

// Macros, ActiveX and OLE controls by what a part is declared as or linked as, whatever it is called. Plain embedded
// objects and chart workbooks are not among them.
const ACTIVE_TYPE = /vbaProject|vbaData|activeX|controlProperties/i;
const ACTIVE_RELATION = /vbaProject|vbaData|activeX|\/(control|ctrlProp)$/i;

/** Refuses a package, a presentation or a workbook, that declares or links active content. */
export function refuseActiveContent(parts: Parts): void {
  for (const name of parts.keys()) {
    if (/vbaProject|(^|\/)activeX\//i.test(name)) throw new PptxRefused("unsafe");
    const [tags, attribute, active] =
      name.toLowerCase() === "[content_types].xml"
        ? [["types:Default", "types:Override"], "ContentType", ACTIVE_TYPE]
        : /\.rels$/i.test(name)
          ? [["rel:Relationship"], "Type", ACTIVE_RELATION]
          : [[], "", ACTIVE_TYPE];
    if (!tags.length) continue;
    const root = parseXml(readPart(parts, name)!);
    if (tags.flatMap((tag) => all(root, tag)).some((e) => active.test(e.attrs[attribute] ?? ""))) throw new PptxRefused("unsafe");
  }
}

/** The ZIP of the parts; pictures and workbooks, packed already, are stored as they are. */
export function closeZip(parts: Parts): Uint8Array {
  const files: Zippable = Object.create(null);
  // A fixed time, so the same input gives the same bytes and the copy says nothing about when it was filled.
  const mtime = new Date(1980, 0, 2);
  for (const [name, data] of parts) files[name] = [data, { level: /\.(png|jpe?g|gif|mp4|xlsx|bin)$/i.test(name) ? 0 : 6, mtime }];
  return zipSync(files);
}

/** One XML part as text, keeping a byte order mark; null when the file has no such part. */
export function readPart(parts: Parts, name: string): string | null {
  const data = parts.get(name);
  if (!data) return null;
  if (data.length > MAX_XML) throw new PptxRefused("too-large");
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);
  } catch {
    throw new PptxRefused("broken");
  }
}

/** Puts a changed XML part back. */
export function writePart(parts: Parts, name: string, text: string): void {
  parts.set(name, new TextEncoder().encode(text));
}
