// Which cells are struck through (spec 0147: held until confirmed). The parser does not say, so the styles of .xlsx,
// .ods and .xls files are read here. Cells are "row,column" (from 0) per tab index.
import { attribute, partText, tags } from "./spreadsheet-reading-xml";

type Struck = Map<number, Set<string>>;

/** The struck-through cells of an unpacked .xlsx or .ods, or of the workbook stream of an .xls. */
export function struckCells(entries: Map<string, Uint8Array>): Struck {
  if (entries.has("Workbook")) return xls(entries.get("Workbook")!);
  if (entries.has("content.xml")) return ods(partText(entries.get("styles.xml")) + partText(entries.get("content.xml")));
  return xlsx(entries);
}

function add(out: Struck, sheet: number, r: number, c: number): void {
  let cells = out.get(sheet);
  if (!cells) out.set(sheet, (cells = new Set()));
  cells.add(`${r},${c}`);
}

/** Which of the cell formats of an .xlsx strike their text through. */
function struckFormats(styles: string): boolean[] {
  const fonts: boolean[] = [];
  const fontOfFormat: number[] = [];
  let inFonts = false;
  let inFormats = false;
  let font = -1;
  for (const tag of tags(styles)) {
    if (tag.name === "fonts") inFonts = !tag.closing && !tag.empty;
    else if (tag.name === "cellXfs") inFormats = !tag.closing && !tag.empty;
    else if (inFonts && tag.name === "font" && !tag.closing) font = fonts.push(false) - 1;
    else if (inFonts && tag.name === "strike" && !tag.closing && font >= 0) {
      if (!/val\s*=\s*["'](0|false)["']/.test(tag.attributes)) fonts[font] = true;
    } else if (inFormats && tag.name === "xf" && !tag.closing) fontOfFormat.push(Number(attribute(tag.attributes, "fontId") ?? 0));
  }
  return fontOfFormat.map((id) => fonts[id] === true);
}

/** The struck cells of one tab part of an .xlsx, as rows and columns. */
function struckIn(xml: string, struckStyle: boolean[]): [number, number][] {
  const out: [number, number][] = [];
  let r = -1;
  let c = -1;
  for (const tag of tags(xml)) {
    if (tag.closing || (tag.name !== "row" && tag.name !== "c")) continue;
    const ref = attribute(tag.attributes, "r");
    if (tag.name === "row") {
      r = ref ? Number(ref) - 1 : r + 1;
      c = -1;
      continue;
    }
    const parts = /^([A-Z]{1,3})(\d{1,7})$/.exec(ref ?? "");
    if (parts) {
      r = Number(parts[2]) - 1;
      c = [...parts[1]!].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
    } else c++;
    if (struckStyle[Number(attribute(tag.attributes, "s") ?? 0)]) out.push([r, c]);
  }
  return out;
}

function xlsx(entries: Map<string, Uint8Array>): Struck {
  const out: Struck = new Map();
  const text = (path: string) => partText(entries.get(path));
  const struckStyle = struckFormats(text("xl/styles.xml"));
  if (!struckStyle.includes(true)) return out;

  const targets = new Map<string, string>();
  for (const tag of tags(text("xl/_rels/workbook.xml.rels"))) {
    if (tag.name !== "Relationship" || tag.closing) continue;
    const target = attribute(tag.attributes, "Target") ?? "";
    targets.set(attribute(tag.attributes, "Id") ?? "", target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }
  // Many tabs may name one part; it is read once.
  const read = new Map<string, [number, number][]>();
  let index = 0;
  for (const tag of tags(text("xl/workbook.xml"))) {
    if (tag.name !== "sheet" || tag.closing) continue;
    const path = targets.get(attribute(tag.attributes, "r:id") ?? "") ?? "";
    let cells = read.get(path);
    if (!cells) read.set(path, (cells = struckIn(text(path), struckStyle)));
    for (const [r, c] of cells) add(out, index, r, c);
    index++;
  }
  return out;
}

function ods(xml: string): Struck {
  const out: Struck = new Map();
  const struck = new Set<string>();
  let style: string | null = null;
  let sheet = -1;
  let r = 0;
  let c = 0;
  let rowRepeat = 1;
  // The styles come before the cells that use them: styles.xml is given first, then content.xml with its own.
  for (const tag of tags(xml)) {
    const { name, attributes, closing } = tag;
    if (name === "style") style = closing || tag.empty ? null : (attribute(attributes, "style:name") ?? null);
    else if (style !== null && /text-line-through-(?:style|type)\s*=\s*["'](?!none)/.test(attributes)) struck.add(style);
    else if (name === "table") {
      if (!closing) {
        sheet++;
        r = 0;
      }
    } else if (name === "table-row") {
      if (closing) r += rowRepeat;
      else {
        rowRepeat = Number(attribute(attributes, "table:number-rows-repeated") ?? 1);
        c = 0;
        if (tag.empty) r += rowRepeat;
      }
    } else if (!closing && (name === "table-cell" || name === "covered-table-cell")) {
      const repeat = Number(attribute(attributes, "table:number-columns-repeated") ?? 1);
      // Only cells with a value matter, and those are never repeated thousands of times.
      if (struck.has(attribute(attributes, "table:style-name") ?? "")) {
        for (let i = 0; i < Math.min(repeat, 100); i++) add(out, sheet, r, c + i);
      }
      c += repeat;
    }
  }
  return out;
}

/** BIFF8: FONT records carry the strikeout bit, XF records name a font, and each cell record names an XF. */
function xls(stream: Uint8Array): Struck {
  const out: Struck = new Map();
  const view = new DataView(stream.buffer, stream.byteOffset, stream.byteLength);
  const fonts: boolean[] = [];
  const xfs: number[] = [];
  const sheetStarts: number[] = [];
  let sheet = -1;
  const struck = (xf: number) => {
    const font = xfs[xf] ?? 0;
    // Font index 4 does not exist in the file format, so later fonts are counted one higher.
    return fonts[font > 4 ? font - 1 : font] === true;
  };
  for (let at = 0; at + 4 <= stream.length; ) {
    const type = view.getUint16(at, true);
    const length = view.getUint16(at + 2, true);
    const body = at + 4;
    if (body + length > stream.length) break;
    if (type === 0x0031) fonts.push((view.getUint16(body + 2, true) & 0x08) !== 0);
    else if (type === 0x00e0) xfs.push(view.getUint16(body, true));
    else if (type === 0x0085) sheetStarts.push(view.getUint32(body, true));
    else if (type === 0x0809) sheet = sheetStarts.indexOf(at) >= 0 ? sheetStarts.indexOf(at) : sheet;
    else if (sheet >= 0 && [0x00fd, 0x0203, 0x027e, 0x0006, 0x0204, 0x0205].includes(type)) {
      if (struck(view.getUint16(body + 4, true))) add(out, sheet, view.getUint16(body, true), view.getUint16(body + 2, true));
    } else if (sheet >= 0 && type === 0x00bd) {
      const row = view.getUint16(body, true);
      const first = view.getUint16(body + 2, true);
      for (let i = 0; 4 + i * 6 < length - 2; i++) if (struck(view.getUint16(body + 4 + i * 6, true))) add(out, sheet, row, first + i);
    }
    at = body + length;
  }
  return out;
}
