// Reads how wide the characters of a font file are (spec 0069; GLOSSARY: Deck, Theme), for the width tables of the deck
// slides: TrueType, and WOFF2 as Ziffr serves its own fonts, with the weight and the optical size of a variable font
// taken from its `HVAR` table. Only widths are read, nothing of a character's shape. Node's own Brotli opens WOFF2.
import { readFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";

/** The table names WOFF2 writes as a number, in the order of the WOFF2 specification. */
const WOFF2_TAGS = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop", "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill"];

/** The tables of a TrueType file, each from where it starts. */
function trueTypeTables(f) {
  const tables = new Map();
  for (let i = 0; i < f.readUInt16BE(4); i++) tables.set(f.toString("latin1", 12 + i * 16, 16 + i * 16), f.subarray(f.readUInt32BE(20 + i * 16)));
  return tables;
}

/** The tables of a WOFF2 file: a list of names and lengths, then all tables in one Brotli stream, in that order. A table
 * stored transformed is marked, as its bytes are not the font's own. */
function woff2Tables(f, path) {
  if (f.toString("latin1", 4, 8) === "ttcf") throw new Error(`${path}: a font collection, which this reader does not know`);
  let at = 48;
  const length = () => {
    for (let value = 0, i = 0; i < 5; i++) {
      const byte = f[at++];
      value = value * 128 + (byte & 127);
      if (!(byte & 128)) return value;
    }
    throw new Error(`${path}: a length that does not end`);
  };
  const list = Array.from({ length: f.readUInt16BE(12) }, () => {
    const flags = f[at++];
    let tag = WOFF2_TAGS[flags & 63];
    if ((flags & 63) === 63) {
      tag = f.toString("latin1", at, at + 4);
      at += 4;
    }
    const version = flags >> 6;
    const original = length();
    // For the outlines (glyf, loca) version 0 is the transformed form, for every other table version 0 is the plain one.
    const transformed = tag === "glyf" || tag === "loca" ? version === 0 : version !== 0;
    return { tag, transformed, stored: transformed ? length() : original };
  });
  const data = brotliDecompressSync(f.subarray(at, at + f.readUInt32BE(20)));
  const tables = new Map();
  let from = 0;
  for (const { tag, transformed, stored } of list) {
    if (transformed && tag !== "glyf" && tag !== "loca") throw new Error(`${path}: a transformed ${tag} table, which this reader does not know`);
    tables.set(tag, data.subarray(from, from + stored));
    from += stored;
  }
  if (from !== data.length) throw new Error(`${path}: the tables do not fill the file's data`);
  return tables;
}

/** The glyph of a character, 0 for none (cmap format 4, which holds every character of the tables' blocks). */
function characterMap(cmap, path) {
  let map = 0;
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const at = cmap.readUInt32BE(8 + i * 8);
    if (cmap.readUInt16BE(4 + i * 8) === 3 && cmap.readUInt16BE(at) === 4) map = at;
  }
  if (!map) throw new Error(`${path}: no character map this reader knows`);
  const segments = cmap.readUInt16BE(map + 6) / 2;
  return (code) => {
    for (let i = 0; i < segments; i++) {
      if (cmap.readUInt16BE(map + 14 + i * 2) < code) continue;
      const start = cmap.readUInt16BE(map + 16 + segments * 2 + i * 2);
      if (start > code) return 0;
      const delta = cmap.readUInt16BE(map + 16 + segments * 4 + i * 2);
      const offsetAt = map + 16 + segments * 6 + i * 2;
      const offset = cmap.readUInt16BE(offsetAt);
      if (!offset) return (code + delta) & 0xffff;
      const found = cmap.readUInt16BE(offsetAt + offset + (code - start) * 2);
      return found ? (found + delta) & 0xffff : 0;
    }
    return 0;
  };
}

/** The axes of a variable font (fvar), each with its smallest, default and largest value. */
function axesOf(fvar) {
  if (!fvar) return [];
  const [from, count, size] = [fvar.readUInt16BE(4), fvar.readUInt16BE(8), fvar.readUInt16BE(10)];
  return Array.from({ length: count }, (_, i) => {
    const at = from + i * size;
    const [min, normal, max] = [4, 8, 12].map((k) => fvar.readInt32BE(at + k) / 65536);
    return { tag: fvar.toString("latin1", at, at + 4), min, default: normal, max };
  });
}

/** The pairs by which `avar` bends each axis; none for a font without the table. */
function bendsOf(avar) {
  if (!avar) return [];
  let at = 8;
  return Array.from({ length: avar.readUInt16BE(6) }, () => {
    const count = avar.readUInt16BE(at);
    at += 2;
    return Array.from({ length: count }, () => {
      const pair = [avar.readInt16BE(at) / 16384, avar.readInt16BE(at + 2) / 16384];
      at += 4;
      return pair;
    });
  });
}

/** A value of an axis as the font's tables count it: -1 to 1 around the default, bent by `avar`. */
function normalized(value, axis, bend) {
  const v = Math.min(axis.max, Math.max(axis.min, value));
  let n = v < axis.default ? (v - axis.default) / (axis.default - axis.min) : v > axis.default ? (v - axis.default) / (axis.max - axis.default) : 0;
  const i = bend?.findIndex(([from]) => from >= n) ?? -1;
  if (i >= 0) {
    const [from, to] = bend[i];
    const [before, was] = bend[i - 1] ?? bend[i];
    n = from === n || from === before ? to : was + ((n - before) / (from - before)) * (to - was);
  }
  return Math.round(n * 16384) / 16384;
}

/** How much one region of the variation store counts at these coordinates: 0 to 1. */
function share(region, coords) {
  return region.reduce((all, [start, peak, end], i) => {
    const c = coords[i];
    if (peak === 0 || start > peak || peak > end || (start < 0 && end > 0) || c === peak) return all;
    if (c <= start || c >= end) return 0;
    return all * (c < peak ? (c - start) / (peak - start) : (end - c) / (end - peak));
  }, 1);
}

/** What `HVAR` adds to a glyph's advance width at these coordinates. */
function widthChanges(hvar, coords) {
  const store = hvar.readUInt32BE(4);
  const mapping = hvar.readUInt32BE(8);
  const regionList = store + hvar.readUInt32BE(store + 2);
  const axisCount = hvar.readUInt16BE(regionList);
  const shares = Array.from({ length: hvar.readUInt16BE(regionList + 2) }, (_, r) =>
    share(Array.from({ length: axisCount }, (_, a) => [0, 2, 4].map((k) => hvar.readInt16BE(regionList + 4 + (r * axisCount + a) * 6 + k) / 16384)), coords));
  /** Which row of which part of the store a glyph reads; without a mapping, the row of its own number. */
  const rowOf = (glyph) => {
    if (!mapping) return [0, glyph];
    const format = hvar.readUInt8(mapping);
    const entry = hvar.readUInt8(mapping + 1);
    const count = format ? hvar.readUInt32BE(mapping + 2) : hvar.readUInt16BE(mapping + 2);
    const size = ((entry & 0x30) >> 4) + 1;
    const bits = (entry & 0x0f) + 1;
    const value = hvar.readUIntBE(mapping + (format ? 6 : 4) + Math.min(glyph, count - 1) * size, size);
    return [Math.floor(value / 2 ** bits), value % 2 ** bits];
  };
  return (glyph) => {
    const [outer, inner] = rowOf(glyph);
    if (outer === 0xffff) return 0;
    const data = store + hvar.readUInt32BE(store + 8 + outer * 4);
    const words = hvar.readUInt16BE(data + 2);
    const [long, wide] = [(words & 0x8000) !== 0, words & 0x7fff];
    const regions = hvar.readUInt16BE(data + 4);
    const [big, small] = long ? [4, 2] : [2, 1];
    let at = data + 6 + regions * 2 + inner * (wide * big + (regions - wide) * small);
    let sum = 0;
    for (let i = 0; i < regions; i++) {
      const size = i < wide ? big : small;
      sum += hvar.readIntBE(at, size) * shares[hvar.readUInt16BE(data + 6 + i * 2)];
      at += size;
    }
    return Math.round(sum);
  };
}

/**
 * A TrueType or WOFF2 file's units per em, its axes, and the advance width of a character: `advance(code, at)`, where
 * `at` gives a variable font's axis values by tag (`{ wght: 700, opsz: 14 }`; an axis not named stands at its default).
 * Null for a character the file lacks.
 */
export function readFont(path) {
  const f = readFileSync(path);
  const tables = f.toString("latin1", 0, 4) === "wOF2" ? woff2Tables(f, path) : trueTypeTables(f);
  const metrics = tables.get("hhea").readUInt16BE(34);
  const hmtx = tables.get("hmtx");
  const glyph = characterMap(tables.get("cmap"), path);
  const axes = axesOf(tables.get("fvar"));
  const bends = bendsOf(tables.get("avar"));
  const changes = new Map();
  const changeAt = (at) => {
    if (!axes.length) return () => 0;
    if (!tables.has("HVAR")) throw new Error(`${path}: a variable font without the HVAR table`);
    const coords = axes.map((axis, i) => normalized(at[axis.tag] ?? axis.default, axis, bends[i]));
    const key = coords.join(" ");
    if (!changes.has(key)) changes.set(key, widthChanges(tables.get("HVAR"), coords));
    return changes.get(key);
  };
  return {
    unitsPerEm: tables.get("head").readUInt16BE(18),
    axes,
    bends,
    advance: (code, at = {}) => {
      const g = glyph(code);
      return g ? hmtx.readUInt16BE(Math.min(g, metrics - 1) * 4) + changeAt(at)(g) : null;
    },
  };
}
