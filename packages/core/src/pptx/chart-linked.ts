// A workbook of its own for a chart that was linked to one outside the file (spec 0118, ticket 4a). The outside file is
// never read: the workbook is built from the figures the chart itself holds, every reference of the chart is pointed
// into it, and the link is taken out. The normal fill then writes the new figures into chart and workbook alike.

import { fixLabels } from "./chart-labels";
import { readPart, writePart, type Parts } from "./package";
import { relationsName } from "./slides";
import { all, child, children, escapeXml, parseXml, path, remove, setAttribute, splice, type Element, type Splice } from "./xml";

const MAX_CELLS = 20000;
const MAX_REFS = 500;
const MAX_TEXT = 1000;
const MAX_SHEET = 5 * 1024 * 1024;

const SHEET_NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TYPE = "application/vnd.openxmlformats-officedocument";
const XLSX = `${TYPE}.spreadsheetml.sheet`;
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/** The chart pointed at its new workbook; nothing in the file has changed until `commit`, which returns the workbook's
 * part name and takes that name. */
export type Localised = { source: string; book: Parts; replacedLabels: boolean; commit: () => string };

/** One reference of the chart with the figures it holds; `levels` has one list per column, the outermost first. */
type Ref = { f: Element; count: number; format: string; levels: (string | number | null)[][] };

function readRef(reference: Element): Ref | null {
  const kind = reference.name.slice(2, -3);
  const f = child(reference, "c:f");
  const cache = child(reference, `c:${kind}Cache`);
  const count = Number(child(cache, "c:ptCount")?.attrs.val);
  if (!f?.text || !cache || !Number.isInteger(count) || count < 0 || count > MAX_CELLS) return null;
  const holders = kind === "multiLvlStr" ? children(cache, "c:lvl").reverse() : [cache];
  if (holders.length > 8) return null;
  const levels = holders.map((holder) => {
    const values: (string | number | null)[] = Array.from({ length: count }, () => null);
    for (const point of children(holder, "c:pt")) {
      const at = Number(point.attrs.idx);
      const text = child(point, "c:v")?.text ?? "";
      const number = kind === "num" && text.trim() !== "" && Number.isFinite(Number(text));
      if (Number.isInteger(at) && at >= 0 && at < count) values[at] = number ? Number(text) : text.slice(0, MAX_TEXT);
    }
    return values;
  });
  return { f, count, format: (child(cache, "c:formatCode")?.text ?? "").slice(0, 255), levels };
}

const columnLetters = (column: number): string =>
  column > 26 ? columnLetters(Math.floor((column - 1) / 26)) + columnLetters(((column - 1) % 26) + 1) : String.fromCharCode(64 + column);

/** The workbook: one sheet, and the number formats the chart's figures were shown in. */
function workbookParts(cells: Map<number, Map<number, string>>, formats: string[]): Parts {
  const rows = [...cells].sort((a, b) => a[0] - b[0]);
  const data = rows.map(([row, list]) => `<row r="${row}">${[...list].sort((a, b) => a[0] - b[0]).map(([, xml]) => xml).join("")}</row>`).join("");
  const rel = (list: [string, string][]) =>
    `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
  const override = (part: string, type: string) => `<Override PartName="/xl/${part}" ContentType="${TYPE}.spreadsheetml.${type}+xml"/>`;
  const numberFormats = formats.length ? `<numFmts count="${formats.length}">${formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${escapeXml(f)}"/>`).join("")}</numFmts>` : "";
  const styles = formats.map((_, i) => `<xf numFmtId="${164 + i}" xfId="0" applyNumberFormat="1"/>`).join("");
  const files: Record<string, string> = {
    "[Content_Types].xml": `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${override("workbook.xml", "sheet.main")}${override("worksheets/sheet1.xml", "worksheet")}${override("styles.xml", "styles")}</Types>`,
    "_rels/.rels": rel([["officeDocument", "xl/workbook.xml"]]),
    "xl/workbook.xml": `${HEAD}<workbook ${SHEET_NS} xmlns:r="${REL}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": rel([["worksheet", "worksheets/sheet1.xml"], ["styles", "styles.xml"]]),
    "xl/worksheets/sheet1.xml": `${HEAD}<worksheet ${SHEET_NS}><sheetData>${data}</sheetData></worksheet>`,
    "xl/styles.xml": `${HEAD}<styleSheet ${SHEET_NS}>${numberFormats}<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0"/></cellStyleXfs><cellXfs count="${formats.length + 1}"><xf numFmtId="0" xfId="0"/>${styles}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  };
  const parts: Parts = new Map();
  for (const [name, text] of Object.entries(files)) writePart(parts, name, text);
  return parts;
}

/** Lays the references out in a sheet (names in row 1, categories in column A, one column per series) and returns the
 * splices that point the chart there; null when the chart holds too much or too little to do so. */
function layout(root: Element): { splices: Splice[]; book: Parts } | null {
  const refs = ["c:strRef", "c:numRef", "c:multiLvlStrRef"].flatMap((name) => all(root, name));
  if (!refs.length || refs.length > MAX_REFS) return null;
  const read = new Map<Element, Ref>();
  let held = 0;
  for (const reference of refs) {
    const ref = readRef(reference);
    if (!ref) return null;
    held += ref.count * ref.levels.length;
    if (held > MAX_CELLS * 4) return null;
    read.set(reference, ref);
  }
  const cells = new Map<number, Map<number, string>>();
  const formats: string[] = [];
  const placed = new Map<string, string>();
  const splices: Splice[] = [];
  let next = 1;
  let written = 0;
  let length = 0;
  let fits = true;
  const styleOf = (format: string) => {
    if (!format || format === "General") return "";
    if (!formats.includes(format)) formats.push(format);
    return ` s="${formats.indexOf(format) + 1}"`;
  };
  const put = (column: number, row: number, value: string | number | null, format: string) => {
    if (value === null) return;
    const head = `<c r="${columnLetters(column)}${row}"`;
    const xml = typeof value === "number" ? `${head}${styleOf(format)}><v>${value}</v></c>` : `${head} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
    length += xml.length;
    if (++written > MAX_CELLS || length > MAX_SHEET) fits = false;
    else cells.set(row, (cells.get(row) ?? new Map()).set(column, xml));
  };
  /** Writes one reference at a column and row, once per original text, and points the chart at it. */
  const place = (reference: Element | undefined, column: number, row: number) => {
    const ref = reference && read.get(reference);
    if (!ref || !fits) return;
    read.delete(reference);
    const key = ref.f.text;
    let target = placed.get(key);
    if (!target) {
      const last = column + ref.levels.length - 1;
      ref.levels.forEach((values, i) => values.forEach((value, j) => put(column + i, row + j, value, ref.format)));
      const range = ref.count > 1 || last > column ? `:$${columnLetters(last)}$${row + Math.max(ref.count, 1) - 1}` : "";
      target = `Sheet1!$${columnLetters(column)}$${row}${range}`;
      placed.set(key, target);
      next = Math.max(next, last + 1);
    }
    splices.push({ start: ref.f.inner, end: ref.f.close, with: target });
  };
  const referenceIn = (holder: Element | undefined) => holder?.children.find((c) => read.has(c));
  const series = all(root, "c:ser");
  for (const s of series) place(referenceIn(child(s, "c:cat")), next, 2);
  next = Math.max(next, 2);
  for (const s of series) {
    const column = next;
    place(referenceIn(child(s, "c:val")), column, 2);
    const name = referenceIn(child(s, "c:tx"));
    if (name && read.get(name)!.count === 1) place(name, column, 1);
  }
  // Whatever else the chart reads from cells: its title, error bars and the like.
  for (const reference of [...read.keys()]) place(reference, next, 2);
  return fits ? { splices, book: workbookParts(cells, formats) } : null;
}

/** Extensions that point at cells (cell-read labels, filtered-out series): their cells are not in the new workbook, and
 * what they cache may be old figures. */
function extensionsWithReferences(element: Element, into: Element[] = []): Element[] {
  for (const c of element.children) {
    if (c.name === "c:ext" && ["c15:f", "c15:sqref", "c:f"].some((name) => all(c, name).length)) into.push(c);
    else extensionsWithReferences(c, into);
  }
  return into;
}

/** A part name no entry of the file has yet. */
function freeName(parts: Parts): string {
  const taken = new Set([...parts.keys()].map((n) => n.toLowerCase()));
  let n = 1;
  while (taken.has(`ppt/embeddings/ziffrchart${n}.xlsx`)) n++;
  return `ppt/embeddings/ziffrChart${n}.xlsx`;
}

/** The chart's relationships to an outside workbook. */
function linksOf(source: string): Element[] {
  return all(parseXml(source), "rel:Relationship").filter((r) => r.attrs.TargetMode === "External" && /\/(package|oleObject)$/.test(r.attrs.Type ?? ""));
}

/** Puts the new workbook in place of the link: in the chart's relationships and the content types. */
function relink(parts: Parts, chart: string, id: string, name: string): void {
  const rels = relationsName(chart);
  const source = readPart(parts, rels)!;
  const links = linksOf(source);
  const own = links.find((r) => r.attrs.Id === id)!;
  const target = chart.startsWith("ppt/charts/") ? `../embeddings/${name.split("/").pop()}` : `/${name}`;
  const replacement = `<${own.tag} Id="${escapeXml(id)}" Type="${REL}/package" Target="${target}"/>`;
  writePart(parts, rels, splice(source, links.map((r) => (r === own ? { ...remove(r), with: replacement } : remove(r)))));
  const types = readPart(parts, "[Content_Types].xml")!;
  const root = parseXml(types);
  if (all(root, "types:Default").some((d) => d.attrs.Extension?.toLowerCase() === "xlsx")) return;
  const prefix = root.tag.slice(0, root.tag.indexOf(":") + 1);
  writePart(parts, "[Content_Types].xml", splice(types, [{ start: root.inner, end: root.inner, with: `<${prefix}Default Extension="xlsx" ContentType="${XLSX}"/>` }]));
}

/** The chart with a workbook of its own, or null when one cannot be made for it. */
export function localise(parts: Parts, chart: string, original: string): Localised | null {
  // Cell-read labels first become automatic ones: their cells do not come along.
  const labels = all(parseXml(original), "c:ser").map((s) => fixLabels(original, s));
  const source = splice(original, labels.flatMap((l) => l.splices));
  const root = parseXml(source);
  const id = child(root, "c:externalData")?.attrs["r:id"];
  const rels = readPart(parts, relationsName(chart));
  if (!id || !rels || !linksOf(rels).some((r) => r.attrs.Id === id)) return null;
  // Removed before the layout, so that what stands in them is not laid out.
  const stripped = splice(source, extensionsWithReferences(root).map(remove));
  const tree = parseXml(stripped);
  const made = layout(tree);
  if (!made) return null;
  const update = path(tree, "c:externalData", "c:autoUpdate");
  const splices = update ? [...made.splices, setAttribute(stripped, update, "val", "0")] : made.splices;
  return {
    source: splice(stripped, splices),
    book: made.book,
    replacedLabels: labels.some((l) => l.replaced),
    commit: () => {
      const name = freeName(parts);
      relink(parts, chart, id, name);
      // Filled in when the file is packed; taken now, so the next linked chart gets another name.
      parts.set(name, new Uint8Array());
      return name;
    },
  };
}
