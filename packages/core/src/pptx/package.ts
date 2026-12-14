// The parts of an opened .pptx or workbook: reading, changing and packing them again (spec 0118, ticket 1). A file is
// only ever opened by `open.ts`, which applies the limits and refusals.

import { zipSync, type Zippable } from "fflate";
import { PptxRefused } from "./xml";

const MAX_XML = 10 * 1024 * 1024;

/** The entries of an opened file by name, in the order they came. */
export type Parts = Map<string, Uint8Array>;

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
