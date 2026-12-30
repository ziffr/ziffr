// Which cells are struck through (spec 0147: held until confirmed). The parser does not say, so the styles of .xlsx,
// .ods and .xls files are read here. Cells are "row,column" (from 0) per tab index.

type Struck = Map<number, Set<string>>;

/** The struck-through cells of an unpacked .xlsx or .ods, or of the workbook stream of an .xls. */
export function struckCells(entries: Map<string, Uint8Array>): Struck {
  if (entries.has("Workbook")) return xls(entries.get("Workbook")!);
  if (entries.has("content.xml")) return ods(text(entries, "content.xml") + text(entries, "styles.xml"));
  return xlsx(entries);
}

const text = (entries: Map<string, Uint8Array>, path: string): string => {
  const bytes = entries.get(path);
  return bytes ? new TextDecoder().decode(bytes) : "";
};

const attribute = (tag: string, name: string): string | undefined =>
  new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag)?.slice(1).find((v) => v !== undefined);

function add(out: Struck, sheet: number, r: number, c: number): void {
  let cells = out.get(sheet);
  if (!cells) out.set(sheet, (cells = new Set()));
  cells.add(`${r},${c}`);
}

function xlsx(entries: Map<string, Uint8Array>): Struck {
  const out: Struck = new Map();
  const styles = text(entries, "xl/styles.xml");
  const fonts = /<(?:\w+:)?fonts[^>]*>([\s\S]*?)<\/(?:\w+:)?fonts>/.exec(styles)?.[1] ?? "";
  const struckFont = (fonts.match(/<(?:\w+:)?font(?:\s[^>]*)?(?:\/>|>[\s\S]*?<\/(?:\w+:)?font>)/g) ?? []).map((font) => {
    const strike = /<(?:\w+:)?strike\b[^>]*>/.exec(font)?.[0];
    return strike !== undefined && !/val\s*=\s*["'](0|false)["']/.test(strike);
  });
  if (!struckFont.includes(true)) return out;
  const xfs = /<(?:\w+:)?cellXfs[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(styles)?.[1] ?? "";
  const struckStyle = (xfs.match(/<(?:\w+:)?xf\b[^>]*>/g) ?? []).map((xf) => struckFont[Number(attribute(xf, "fontId") ?? 0)] === true);

  const targets = new Map<string, string>();
  for (const rel of text(entries, "xl/_rels/workbook.xml.rels").match(/<(?:\w+:)?Relationship\b[^>]*>/g) ?? []) {
    const target = attribute(rel, "Target") ?? "";
    targets.set(attribute(rel, "Id") ?? "", target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }
  const tabs = text(entries, "xl/workbook.xml").match(/<(?:\w+:)?sheet\s[^>]*>/g) ?? [];
  tabs.forEach((tab, index) => {
    const xml = text(entries, targets.get(attribute(tab, "r:id") ?? "") ?? "");
    let r = -1;
    let c = -1;
    for (const match of xml.matchAll(/<(?:\w+:)?(row|c)(?=[\s/>])([^>]*)>/g)) {
      const ref = attribute(match[2]!, "r");
      if (match[1] === "row") {
        r = ref ? Number(ref) - 1 : r + 1;
        c = -1;
        continue;
      }
      const parts = /^([A-Z]+)(\d+)$/.exec(ref ?? "");
      if (parts) {
        r = Number(parts[2]) - 1;
        c = [...parts[1]!].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
      } else c++;
      if (struckStyle[Number(attribute(match[2]!, "s") ?? 0)]) add(out, index, r, c);
    }
  });
  return out;
}

function ods(xml: string): Struck {
  const out: Struck = new Map();
  const struck = new Set<string>();
  for (const style of xml.matchAll(/<style:style\b([^>]*?)(?:\/>|>([\s\S]*?)<\/style:style>)/g)) {
    const through = /text-line-through-(?:style|type)\s*=\s*["'](?!none)/.test(style[2] ?? "");
    if (through) struck.add(attribute(style[1]!, "style:name") ?? "");
  }
  if (struck.size === 0) return out;
  let sheet = -1;
  let r = 0;
  let c = 0;
  let rowRepeat = 1;
  for (const match of xml.matchAll(/<(\/?)table:(table-row|table-cell|covered-table-cell|table)(?=[\s/>])([^>]*)>/g)) {
    const [, closing, kind, attributes] = match as unknown as [string, string, string, string];
    if (kind === "table") {
      if (!closing) {
        sheet++;
        r = 0;
      }
    } else if (kind === "table-row") {
      if (closing) r += rowRepeat;
      else {
        rowRepeat = Number(attribute(attributes, "table:number-rows-repeated") ?? 1);
        c = 0;
        if (attributes.endsWith("/")) r += rowRepeat;
      }
    } else if (!closing) {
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
