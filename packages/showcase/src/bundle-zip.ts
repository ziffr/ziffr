// Reads a zip as a Showcase bundle without trusting it (GLOSSARY: Showcase File). The central directory is parsed here, strictly,
// and every entry is checked against the caps BEFORE anything is inflated; the bytes are then inflated in small slices while
// counting, so a zip bomb stops at its declared size and never at the machine's memory. Pure: no files, no database.
import { Inflate } from "fflate";

/** Why a zip was refused: a short code, a plain sentence and what to do. */
export type ZipFault = { code: string; message: string; fix: string };

/** The caps a zip is held to (the bundle's own numbers, passed in so both shapes share them). */
export type ZipCaps = { entries: number; fileBytes: number; totalBytes: number; ratio: number; ratioFloor: number };

/** One plain file taken out of a zip. */
export type ZipEntry = { name: string; bytes: Uint8Array };

/** The result of reading a zip: files in the zip's order and the folder entries, or the first fault. */
export type ZipRead = { ok: true; entries: ZipEntry[]; directories: string[] } | { ok: false; fault: ZipFault };

type Central = { name: string; method: number; crc: number; csize: number; usize: number; offset: number; dir: boolean };

const SLICE = 1024;
const AGAIN = "Zip the files again with a standard tool and try once more.";

class Fault extends Error {
  constructor(public fault: ZipFault) { super(fault.message); }
}
const fail = (code: string, message: string, fix = AGAIN): never => { throw new Fault({ code, message, fix }); };
const nameOf = (bytes: Uint8Array) => { let s = ""; for (const b of bytes) s += String.fromCharCode(b); return s; };

let crcTable: Uint32Array | undefined;
/** CRC-32 of the bytes, as a zip stores it. */
function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Finds the end-of-directory record whose comment runs exactly to the end of the file (a fake record inside a comment never matches). */
function endRecord(v: DataView, length: number): number {
  for (let e = length - 22; e >= 0 && e >= length - 22 - 0xffff; e--) {
    if (v.getUint32(e, true) === 0x06054b50 && e + 22 + v.getUint16(e + 20, true) === length) return e;
  }
  return fail("not_zip", "This is not a zip file, or it is cut off.");
}

/** Applies the rules to one directory entry that can be judged from its header alone. */
function judge(c: Central, flags: number, madeBy: number, ext: number, caps: ZipCaps): void {
  const type = madeBy >> 8 === 3 ? (ext >>> 16) & 0xf000 : 0;
  if (flags & 1) fail("encrypted", `“${c.name}” is encrypted; encrypted zips are not accepted.`);
  if (c.method !== 0 && c.method !== 8) fail("method", `“${c.name}” is packed in a way that is not accepted (only stored and deflate).`);
  if (type === 0xa000) fail("symlink", `“${c.name}” is a link; links are not accepted, only plain files.`, "Copy the file itself into the folder.");
  if (type !== 0 && type !== (c.dir ? 0x4000 : 0x8000)) fail("special_file", `“${c.name}” is not a plain file.`, "Only plain files are accepted.");
  if (c.csize === 0xffffffff || c.usize === 0xffffffff) fail("zip64", "A zip64 file is not accepted: the files are far too big.");
  if (c.dir && c.usize !== 0) fail("corrupt", `“${c.name}” is a folder with content.`);
  if (c.usize > caps.fileBytes) fail("file_too_big", `“${c.name}” is ${c.usize.toLocaleString("en")} bytes unpacked; a file may weigh at most ${caps.fileBytes.toLocaleString("en")}.`, "Make the file smaller.");
  // A real zip bomb is a few kilobytes that inflate to megabytes: the ratio per file is bounded, for files big enough to matter.
  if (c.usize > caps.ratioFloor && c.usize > c.csize * caps.ratio) fail("ratio", `“${c.name}” unpacks to far more than it weighs (over ${caps.ratio} times); it is refused as a possible zip bomb.`);
}

/** Reads the central directory: names, sizes and kinds, with every structural rule applied before any data is touched. */
function directory(bytes: Uint8Array, v: DataView, e: number, caps: ZipCaps): Central[] {
  const count = v.getUint16(e + 10, true);
  const cdSize = v.getUint32(e + 12, true);
  const cdOffset = v.getUint32(e + 16, true);
  if (v.getUint16(e + 4, true) !== 0 || v.getUint16(e + 6, true) !== 0 || v.getUint16(e + 8, true) !== count) fail("multi_disk", "A zip in several parts is not accepted.");
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) fail("zip64", "A zip64 file is not accepted: the files are far too big.");
  if (count > caps.entries) fail("too_many_files", `The zip holds ${count} entries; at most ${caps.entries} are allowed.`, "Leave out what the Showcase does not need.");
  if (cdOffset + cdSize > e) fail("corrupt", "The zip's directory points outside the file.");
  const out: Central[] = [];
  let p = cdOffset;
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > cdOffset + cdSize || v.getUint32(p, true) !== 0x02014b50) fail("corrupt", "The zip's directory is damaged.");
    const nameLen = v.getUint16(p + 28, true);
    const skip = nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (p + 46 + skip > cdOffset + cdSize) fail("corrupt", "The zip's directory is damaged.");
    // Latin-1 on purpose: a byte above 0x7e then shows up as a character the path rules refuse, and never decodes into something else.
    const name = nameOf(bytes.subarray(p + 46, p + 46 + nameLen));
    const c: Central = { name, method: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), csize: v.getUint32(p + 20, true), usize: v.getUint32(p + 24, true), offset: v.getUint32(p + 42, true), dir: name.endsWith("/") };
    judge(c, v.getUint16(p + 8, true), v.getUint16(p + 4, true), v.getUint32(p + 38, true), caps);
    total += c.usize;
    if (total > caps.totalBytes) fail("too_big", `The files together are over ${caps.totalBytes.toLocaleString("en")} bytes unpacked.`, "Leave out what the Showcase does not need.");
    out.push(c);
    p += 46 + skip;
  }
  if (p !== cdOffset + cdSize) fail("corrupt", "The zip's directory is damaged.");
  return out;
}

/** Where each entry's data starts, after checking its local header agrees with the directory and that no two entries share bytes. */
function placeData(bytes: Uint8Array, v: DataView, list: Central[], cdOffset: number): number[] {
  const starts: number[] = [];
  const ranges: [number, number][] = [];
  for (const c of list) {
    const o = c.offset;
    if (o + 30 > cdOffset || v.getUint32(o, true) !== 0x04034b50) fail("corrupt", `“${c.name}” has a damaged header.`);
    const nameLen = v.getUint16(o + 26, true);
    const start = o + 30 + nameLen + v.getUint16(o + 28, true);
    if (nameOf(bytes.subarray(o + 30, o + 30 + nameLen)) !== c.name) fail("corrupt", `“${c.name}” is named differently inside the zip; it is refused.`);
    if (start + c.csize > cdOffset) fail("corrupt", `“${c.name}” runs outside the file.`);
    starts.push(start);
    ranges.push([o, start + c.csize]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) if (ranges[i][0] < ranges[i - 1][1]) fail("overlap", "Entries of the zip overlap; it is refused.");
  return starts;
}

/** Inflates one entry in small slices, counting as it goes and stopping the moment it passes the size the directory declared. */
function unpack(c: Central, data: Uint8Array): Uint8Array {
  if (c.method === 0) {
    if (c.csize !== c.usize) fail("corrupt", `“${c.name}” is stored with the wrong size.`);
    return data.slice();
  }
  const chunks: Uint8Array[] = [];
  let seen = 0;
  const inflate = new Inflate((chunk) => {
    seen += chunk.length;
    if (seen > c.usize) fail("bomb", `“${c.name}” unpacks to more than it says; it is refused.`);
    chunks.push(chunk.slice());
  });
  try {
    // Small slices keep what one push can produce small (one slice of input inflates to at most about a thousand times itself).
    for (let i = 0; i < data.length || i === 0; i += SLICE) inflate.push(data.subarray(i, i + SLICE), i + SLICE >= data.length);
  } catch (e) {
    if (e instanceof Fault) throw e;
    return fail("corrupt", `“${c.name}” could not be unpacked.`);
  }
  if (seen !== c.usize) fail("corrupt", `“${c.name}” unpacks to a different size than it says.`);
  const out = new Uint8Array(seen);
  let at = 0;
  for (const ch of chunks) { out.set(ch, at); at += ch.length; }
  return out;
}

/** Reads a zip safely: the structure and the caps first, then the contents, each checked against its CRC. Never throws. */
export function readZip(bytes: Uint8Array, caps: ZipCaps): ZipRead {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const e = endRecord(v, bytes.length);
    const list = directory(bytes, v, e, caps);
    const starts = placeData(bytes, v, list, v.getUint32(e + 16, true));
    const entries: ZipEntry[] = [];
    const directories: string[] = [];
    list.forEach((c, i) => {
      if (c.dir) { directories.push(c.name.slice(0, -1)); return; }
      const out = unpack(c, bytes.subarray(starts[i], starts[i] + c.csize));
      if (crc32(out) !== c.crc) fail("corrupt", `“${c.name}” does not match its checksum.`);
      entries.push({ name: c.name, bytes: out });
    });
    return { ok: true, entries, directories };
  } catch (e) {
    if (e instanceof Fault) return { ok: false, fault: e.fault };
    return { ok: false, fault: { code: "corrupt", message: "The zip could not be read.", fix: AGAIN } };
  }
}
