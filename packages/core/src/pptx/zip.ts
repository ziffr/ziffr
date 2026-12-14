// Reading the ZIP structure of an uploaded Office file (spec 0118, ticket 2). Ziffr reads the central directory itself,
// because the sizes a ZIP states are only claims: each entry is unpacked with a hard ceiling and must come out exactly as
// long as stated. Nothing is written to disk. ZIP64, split archives, entries that share bytes and entries whose
// local header states another method or size than the directory are refused. Which names,
// sizes and contents are allowed is `open.ts`'s business; nothing else should call this.

import { inflateRawSync } from "node:zlib";
import { PptxRefused } from "./xml";

/** One entry as the archive states it; `data` is still packed and `size` is only what the archive claims. */
export type ZipEntry = { name: string; size: number; packed: boolean; data: Uint8Array };

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** The entries of an archive in the order of its directory. Refuses more than `maxEntries` before reading them. */
export function zipEntries(bytes: Uint8Array, maxEntries: number): ZipEntry[] {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const broken = () => new PptxRefused("broken");
  let end = file.length - 22;
  const lowest = Math.max(0, end - 0xffff);
  while (end >= lowest && !(file.readUInt32LE(end) === END && end + 22 + file.readUInt16LE(end + 20) === file.length)) end--;
  if (end < lowest || end < 0) throw new PptxRefused("not-a-pptx");
  const count = file.readUInt16LE(end + 10);
  const [length, start] = [file.readUInt32LE(end + 12), file.readUInt32LE(end + 16)];
  if (file.readUInt16LE(end + 4) || file.readUInt16LE(end + 6) || file.readUInt16LE(end + 8) !== count) throw broken();
  if (count > maxEntries) throw new PptxRefused("too-large");
  if (start + length !== end) throw broken();

  const entries: ZipEntry[] = [];
  const spans: [number, number][] = [];
  let at = start;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || file.readUInt32LE(at) !== CENTRAL) throw broken();
    const flags = file.readUInt16LE(at + 8);
    if (flags & 0x41) throw new PptxRefused("password-protected");
    const method = file.readUInt16LE(at + 10);
    const [packedSize, size] = [file.readUInt32LE(at + 20), file.readUInt32LE(at + 24)];
    const [nameLength, extra, comment] = [file.readUInt16LE(at + 28), file.readUInt16LE(at + 30), file.readUInt16LE(at + 32)];
    const local = file.readUInt32LE(at + 42);
    const rawName = file.subarray(at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extra + comment;
    if (at > end || (method !== 0 && method !== 8) || local + 30 > start || file.readUInt32LE(local) !== LOCAL) throw broken();
    // Another reader may go by the header beside the data. With a data descriptor (flag 8) its sizes may be left at zero.
    const later = file.readUInt16LE(local + 6) & 8;
    const disagrees = (at: number, stated: number) => file.readUInt32LE(local + at) !== stated && !(later && file.readUInt32LE(local + at) === 0);
    if (file.readUInt16LE(local + 8) !== method || disagrees(18, packedSize) || disagrees(22, size)) throw broken();
    const from = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
    // The name too.
    if (from + packedSize > start || !rawName.equals(file.subarray(local + 30, local + 30 + file.readUInt16LE(local + 26)))) throw broken();
    let name: string;
    try {
      name = new TextDecoder("utf-8", { fatal: true }).decode(rawName);
    } catch {
      throw new PptxRefused("unsafe");
    }
    spans.push([local, from + packedSize]);
    entries.push({ name, size, packed: method === 8, data: file.subarray(from, from + packedSize) });
  }
  if (at !== end) throw broken();
  spans.sort((a, b) => a[0] - b[0]);
  if (spans.some(([from], i) => i > 0 && from < spans[i - 1][1])) throw broken();
  return entries;
}

/** The unpacked bytes of an entry, never more than `ceiling`; refuses one that is not as long as the archive states. */
export function unpack(entry: ZipEntry, ceiling: number): Uint8Array {
  let data: Uint8Array = entry.data;
  if (entry.packed) {
    try {
      data = inflateRawSync(entry.data, { maxOutputLength: Math.max(1, ceiling) });
    } catch (error) {
      throw new PptxRefused((error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE" ? "too-large" : "broken");
    }
  }
  if (data.length > ceiling) throw new PptxRefused("too-large");
  if (data.length !== entry.size) throw new PptxRefused("broken");
  return data;
}
