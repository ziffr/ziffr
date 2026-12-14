// What a person's own PowerPoint holds (spec 0118, ticket 3): for every slide the places that can be filled, each with
// the reference `fillPptx` accepts and the shape of its number, and what is left as it was, with the reason in plain
// words. Pure: bytes in, a list out, no storage and no I/O. The file is opened only by `openPptx` (its limits and
// refusals), and everything returned is untrusted text from the file: it is for its uploader's own eyes and is shown as
// text, never as markup. Like filling, this can be slow on a hostile file: the caller runs it in a worker with limits.

import { createHash } from "node:crypto";
import { readChart, type Books, type ChartData } from "./chart";
import { isThinkCell, MAX_CHARTS } from "./fill";
import { openPptx } from "./open";
import { readPart, type Parts } from "./package";
import type { CellPlace, LeftReason, NumberFormat, TextPlace } from "./places";
import { decimalMark, scanText, type Found, type PeriodShape } from "./scan";
import { relations, slideNames, walkShapes, type Relation } from "./slides";
import { notText, piecesOf } from "./text";
import { all, child, children, parseXml, path, PptxRefused, type Element } from "./xml";

/** A place without its value: add `value` (or a chart's `series`) and it is a `Place` for `fillPptx`. It holds as long
 * as the slides are not reordered and the old text is unchanged. */
export type PlaceRef = Omit<TextPlace, "value"> | Omit<CellPlace, "value"> | { kind: "chart"; slide: number; shape: string };

/** One fillable place. `name` says in plain words where it stands, such as "Text box 2" or "Table, row 2, column 3"
 * (never the file's own shape names); `context` is the text around it, with the place itself starting at `at`. */
export type ListedPlace = { name: string } & (
  | { ref: Exclude<PlaceRef, { kind: "chart" }>; holds: "number"; value: number; format: NumberFormat; context: string; at: number }
  | { ref: Exclude<PlaceRef, { kind: "chart" }>; holds: "period"; period: PeriodShape; context: string; at: number }
  | ({ ref: Extract<PlaceRef, { kind: "chart" }>; holds: "chart" } & ChartData)
);

/** Why something is listed as left. */
export type ListedReason = LeftReason | "speaker-notes" | "layout-text" | "not-a-figure" | "shared-id";

/** One thing left as it was; `old` is the text concerned, when it is one stretch of text. */
export type ListedLeft = { reason: ListedReason; words: string; name?: string; old?: string };

/** One slide, counted from 1 in the order shown, with the text of its title where it has one. */
export type ListedSlide = { slide: number; title?: string; places: ListedPlace[]; left: ListedLeft[]; texts?: SlideText[] };

/** One paragraph of a slide, as a new version of a file is compared by: where it stands, digests of its words as they
 * stand (`exact`) and with what may change from period to period blanked (`alike`), whether it has a word at all, and where
 * its numbers and dates start. Digests, so that a listing stays small whatever a paragraph holds. */
export type SlideText = { shape: string; row?: number; column?: number; paragraph: number; exact: string; alike: string; worded: boolean; starts: number[] };

const digest = (text: string) => createHash("sha256").update(text).digest("base64url");

/** A paragraph as a new version is compared by. A number can be part of a name ("Store 12", a column headed "Plant 2"),
 * so it is blanked only where nothing but figures stands, and never in a table's first row or column. Date words are
 * blanked outside those, and what PowerPoint writes itself (a slide number) everywhere. */
function compared(at: { shape: string; row?: number; column?: number; paragraph: number }, pieces: ReturnType<typeof piecesOf>): SlideText {
  const text = pieces.map((p) => p.text).join("");
  const own = pieces.map((p) => (p.kind === "a:fld" ? "@" : p.text)).join("");
  const found = scanText(text);
  const settled = own === text ? found : scanText(own);
  let rest = "";
  let from = 0;
  for (const f of settled) {
    rest += own.slice(from, f.start);
    from = f.start + f.old.length;
  }
  const figuresOnly = !/\p{L}/u.test(rest + own.slice(from));
  let alike = own;
  if (at.row !== 0 && at.column !== 0) {
    alike = "";
    from = 0;
    for (const f of settled) {
      const blanked = f.holds !== "number" ? "@" : figuresOnly ? f.old.replace(/\d(?:[\d.,'’\s]*\d)?/g, "#") : f.old;
      alike += own.slice(from, f.start) + blanked;
      from = f.start + f.old.length;
    }
    alike += own.slice(from);
  }
  return { ...at, exact: digest(text), alike: digest(alike), worded: /\p{L}/u.test(alike), starts: found.map((f) => f.start) };
}

const WORDS: Record<ListedReason, string> = {
  "no-such-place": "Ziffr cannot tell this part of the slide apart, so it stays as it is.",
  "text-changed": "This text is not what it was.",
  "already-filled": "This chart is shown twice; it is filled once.",
  "automatic-field": "PowerPoint writes this itself, such as a date or a slide number.",
  "line-break": "This number runs over a line break.",
  "fallback-copy": "The file holds this twice, for newer and older PowerPoint, so it stays as it is.",
  picture: "A picture cannot be filled.",
  smartart: "SmartArt cannot be filled.",
  "embedded-object": "An embedded object, such as a spreadsheet or drawing, cannot be filled.",
  "think-cell": "A think-cell object cannot be filled.",
  "newer-chart": "Newer chart kinds, such as waterfall or funnel, cannot be filled.",
  "chart-kind": "This kind of chart, such as scatter or bubble, cannot be filled.",
  "linked-workbook": "This chart takes its data from a file outside the PowerPoint.",
  "no-workbook": "This chart holds no spreadsheet of its own.",
  "formula-workbook": "This chart's spreadsheet calculates its values with formulas.",
  "grouped-categories": "This chart's labels are grouped on several levels, so they stay as they are.",
  "chart-shape": "This chart is built in a way Ziffr cannot fill.",
  "unreadable-chart": "Ziffr cannot read this chart's data.",
  "speaker-notes": "Figures in the speaker notes stay as typed.",
  "layout-text": "Figures on the slide layout or master stay as typed.",
  "not-a-figure": "A date or time written in a way Ziffr does not write.",
  "shared-id": "Two things on this slide carry the same number in the file, so neither is filled.",
};

/** Everything listed for one file: places, what is left and the compared paragraphs together. */
const MAX_LISTED = 20000;
const CONTEXT = 60;
/** No string from the file is returned longer than this. */
const MAX_STRING = 200;
const MAX_HEADING = 40;
/** No paragraph on a real slide is this long; a file with one is refused, so that reading it stays cheap. */
const MAX_PARAGRAPH = 20000;

const short = (text: string) => text.slice(0, MAX_STRING);

const textOf = (paragraph: Element) => piecesOf(paragraph).map((p) => p.text).join("");

/** A cell's words as a heading; none where it holds no letter, as a figure names no row or column. */
function heading(cell: Element | undefined): string | undefined {
  const text = children(child(cell, "a:txBody"), "a:p").map((p) => all(p, "a:t").map((t) => t.text).join("")).join(" ")
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, " ").trim();
  if (!/\p{L}/u.test(text)) return undefined;
  return text.length > MAX_HEADING ? `${text.slice(0, MAX_HEADING)}…` : text;
}

/** The paragraphs of a shape and, for a table, the cell each stands in with the words of its row's first cell and its
 * column's first cell. Cells merged into another are not shown. */
function paragraphs(shape: Element): { paragraph: Element; index: number; row?: number; column?: number; rowHeading?: string; columnHeading?: string }[] {
  if (shape.name === "p:sp") return children(child(shape, "p:txBody"), "a:p").map((paragraph, index) => ({ paragraph, index }));
  const table = path(shape, "a:graphic", "a:graphicData", "a:tbl");
  const rows = children(table, "a:tr").map((tr) => children(tr, "a:tc"));
  const columns = (rows[0] ?? []).map(heading);
  return rows.flatMap((cells, row) => {
    const first = heading(cells[0]);
    return cells.flatMap((cell, column) => {
      if (/^(1|true)$/.test(cell.attrs.hMerge ?? cell.attrs.vMerge ?? "")) return [];
      const at = { row, column, rowHeading: column > 0 ? first : undefined, columnHeading: row > 0 ? columns[column] : undefined };
      return children(child(cell, "a:txBody"), "a:p").map((paragraph, index) => ({ paragraph, index, ...at }));
    });
  });
}

/** Whether these paragraphs hold a number typed by hand. */
function typedDigits(element: Element): boolean {
  return all(element, "a:r").some((r) => /\d/.test(child(r, "a:t")?.text ?? ""));
}

/** The slide being listed and what the file as a whole has used up. */
type Listing = { parts: Parts; books: Books; usual: "." | "," | undefined; charts: Set<string>; listed: number; seen: Map<string, boolean>; layouts: Map<string, boolean> };

function add<T>(listing: Listing, into: T[], item: T): void {
  if (++listing.listed > MAX_LISTED) throw new PptxRefused("too-large");
  into.push(item);
}

const leftOf = (reason: ListedReason, name?: string, old?: string): ListedLeft => ({ reason, words: WORDS[reason], ...(name ? { name: short(name) } : {}), ...(old ? { old: short(old) } : {}) });

/** Where a paragraph stands: its shape, and in a table its cell and that cell's headings. */
type Spot = { shape: string; name: string; row?: number; column?: number; rowHeading?: string; columnHeading?: string; index: number };

/** The numbers and date words of one paragraph, as places or as left. */
function listParagraph(listing: Listing, out: ListedSlide, at: Spot & { fallback: boolean }, paragraph: Element): void {
  const pieces = piecesOf(paragraph);
  const whole = pieces.map((p) => p.text).join("");
  if (whole.length > MAX_PARAGRAPH) throw new PptxRefused("too-large");
  const fixed = pieces.filter((p) => p.kind !== "a:r").map((p) => ({ from: p.at, to: p.at + p.text.length, kind: p.kind }));
  // Both run from left to right, so the pieces are walked once.
  let next = 0;
  for (const found of scanText(whole, listing.usual)) {
    const end = found.start + found.old.length;
    while (next < fixed.length && fixed[next].to <= found.start) next += 1;
    const inside = next < fixed.length && fixed[next].from < end ? fixed[next] : undefined;
    const reason = at.fallback ? "fallback-copy" : inside ? (inside.kind === "a:fld" ? "automatic-field" : "line-break") : found.holds === "other" || found.old.length > MAX_STRING ? "not-a-figure" : null;
    if (reason) add(listing, out.left, leftOf(reason, at.name, found.old));
    else add(listing, out.places, textPlace(out.slide, at, whole, found as Exclude<Found, { holds: "other" }>));
  }
}

function textPlace(slide: number, at: Spot, whole: string, found: Exclude<Found, { holds: "other" }>): ListedPlace {
  const stretch = { slide, shape: at.shape, paragraph: at.index, start: found.start, old: found.old };
  const ref = at.row === undefined ? { kind: "text" as const, ...stretch } : { kind: "cell" as const, ...stretch, row: at.row, column: at.column! };
  const from = Math.max(0, found.start - CONTEXT);
  const to = found.start + found.old.length + CONTEXT;
  // "…" says the text was cut there.
  const lead = from > 0 ? "…" : "";
  const context = short(lead + whole.slice(from, to) + (to < whole.length ? "…" : ""));
  const headed = (words?: string) => (words ? ` (${words})` : "");
  const name = at.row === undefined ? at.name : `${at.name}, row ${at.row + 1}${headed(at.rowHeading)}, column ${at.column! + 1}${headed(at.columnHeading)}`;
  const common = { ref, name, context, at: lead.length + found.start - from };
  return found.holds === "number" ? { ...common, holds: "number", value: found.value, format: found.format } : { ...common, holds: "period", period: found.period };
}

/** A shape that holds no text of its own: a chart, or something left. */
function listObject(listing: Listing, out: ListedSlide, rels: Map<string, Relation>, shape: { element: Element; fallback: boolean; id: string }, fileName: string, name: string): void {
  const reference = path(shape.element, "a:graphic", "a:graphicData", "c:chart");
  const no = (reason: ListedReason) => add(listing, out.left, leftOf(reason, name));
  if (/^think-cell/i.test(fileName)) return no("think-cell");
  if (!reference) {
    const reason = notText(shape.element);
    return no(reason === "no-such-place" ? "embedded-object" : reason);
  }
  if (shape.fallback) return no("fallback-copy");
  if (isThinkCell(listing.parts, { rels }, shape)) return no("think-cell");
  const chart = rels.get(reference.attrs["r:id"])?.target;
  if (!chart) return no("no-such-place");
  if (listing.charts.has(chart)) return no("already-filled");
  if (listing.charts.size >= MAX_CHARTS) throw new PptxRefused("too-large");
  listing.charts.add(chart);
  const data = readChart(listing.parts, listing.books, chart);
  if ("reason" in data) return no(data.reason);
  const { grouped, ...drawn } = data;
  add(listing, out.places, { ref: { kind: "chart", slide: out.slide, shape: shape.id }, name, holds: "chart", ...drawn });
  if (grouped) no("grouped-categories");
}

/** The kind of placeholder a shape is, where it is one. */
const placeholder = (element: Element) => path(element, "p:nvSpPr", "p:nvPr", "p:ph")?.attrs.type;
const isTitle = (element: Element) => /^(title|ctrTitle)$/.test(placeholder(element) ?? "");

/** The slide's title as one line. */
function titleOf(shapes: { element: Element; fallback: boolean }[]): string | undefined {
  const found = shapes.find((s) => !s.fallback && isTitle(s.element));
  if (!found) return undefined;
  return short(paragraphs(found.element).map((p) => textOf(p.paragraph)).join(" ").replace(/[\s\p{Cc}]+/gu, " ").trim()) || undefined;
}

/** What a person would call each shape of a slide, counted by kind in the order of the file: "Title", "Text box 2",
 * "Table", "Chart 2". Empty text boxes are not counted. */
function plainNames(shapes: { element: Element }[]): Map<Element, string> {
  const kinds = shapes.map(({ element }) => {
    if (path(element, "a:graphic", "a:graphicData", "a:tbl")) return "Table";
    if (path(element, "a:graphic", "a:graphicData", "c:chart")) return "Chart";
    if (element.name === "p:pic") return "Picture";
    if (element.name !== "p:sp") return "Object";
    if (isTitle(element)) return "Title";
    if (placeholder(element) === "subTitle") return "Subtitle";
    return paragraphs(element).some((p) => textOf(p.paragraph).trim()) ? "Text box" : "Shape";
  });
  const total = new Map<string, number>();
  for (const kind of kinds) total.set(kind, (total.get(kind) ?? 0) + 1);
  const seen = new Map<string, number>();
  return new Map(shapes.map(({ element }, i) => {
    const kind = kinds[i];
    const n = (seen.get(kind) ?? 0) + 1;
    seen.set(kind, n);
    // Text boxes are always numbered; other kinds only where a slide has more than one.
    return [element, kind === "Text box" || total.get(kind)! > 1 ? `${kind} ${n}` : kind];
  }));
}

/** The part a relationship of this kind points to. */
const related = (rels: Map<string, Relation>, kind: string) => [...rels.values()].find((r) => r.type.endsWith(`/${kind}`) && !r.external)?.target;

/** Whether a layout or master draws a typed number of its own; its placeholders' sample text is not drawn. */
function drawsDigits(slide: Element): boolean {
  return walkShapes(slide).some((s) => !s.element.children.some((c) => child(child(c, "p:nvPr"), "p:ph")) && typedDigits(s.element));
}

/** A question about a part, answered once however many slides ask it. */
function once(listing: Listing, kind: "notes" | "drawn", part: string, ask: (root: Element) => boolean): boolean {
  const key = `${kind}:${part}`;
  let found = listing.seen.get(key);
  if (found === undefined) {
    const source = readPart(listing.parts, part);
    listing.seen.set(key, (found = !!source && ask(parseXml(source))));
  }
  return found;
}

/** Notes, layout and master text that carry numbers: they stay as typed, and the person is told. */
function listAround(listing: Listing, out: ListedSlide, rels: Map<string, Relation>): void {
  const notes = related(rels, "notesSlide");
  if (notes && once(listing, "notes", notes, typedDigits)) add(listing, out.left, leftOf("speaker-notes"));
  const layout = related(rels, "slideLayout");
  if (!layout) return;
  let drawn = listing.layouts.get(layout);
  if (drawn === undefined) {
    const master = related(relations(listing.parts, layout), "slideMaster");
    drawn = once(listing, "drawn", layout, drawsDigits) || (!!master && once(listing, "drawn", master, drawsDigits));
    listing.layouts.set(layout, drawn);
  }
  if (drawn) add(listing, out.left, leftOf("layout-text"));
}

/** The decimal mark most numbers on the slides show beyond doubt, to settle "1.234". */
function usualMark(slides: (Element | null)[]): "." | "," | undefined {
  let commas = 0;
  for (const slide of slides) {
    if (!slide) continue;
    for (const paragraph of all(slide, "a:p")) {
      // A longer one is refused when it is listed.
      for (const m of textOf(paragraph).slice(0, MAX_PARAGRAPH).matchAll(/(?<![\p{L}\p{N}.,:/])\d+(?:[.,]\d+)+(?![\p{N}.,:/])/gu)) {
        const mark = decimalMark(m[0]);
        if (mark) commas += mark === "," ? 1 : -1;
      }
    }
  }
  return commas > 0 ? "," : commas < 0 ? "." : undefined;
}

/** Every fillable place and every left one of a .pptx, slide by slide. Throws PptxRefused for a file it will not
 * handle. */
export function listPptx(bytes: Uint8Array, maxUnpacked?: number): ListedSlide[] {
  const books = new Map<string, Parts>();
  const parts = openPptx(bytes, books, maxUnpacked);
  const names = slideNames(parts);
  // Each slide is parsed once, for the decimal mark and for the listing.
  const roots = names.map((part) => {
    const source = part ? readPart(parts, part) : null;
    return source ? parseXml(source) : null;
  });
  const listing: Listing = { parts, books: { opened: books, written: new Set() }, usual: usualMark(roots), charts: new Set(), listed: 0, seen: new Map(), layouts: new Map() };
  return names.map((part, i) => {
    const out: ListedSlide = { slide: i + 1, places: [], left: [] };
    const root = roots[i];
    if (!root) return out;
    const rels = relations(parts, part);
    const shapes = walkShapes(root);
    const uses = new Map<string, number>();
    for (const { id } of shapes) if (id !== undefined) uses.set(id, (uses.get(id) ?? 0) + 1);
    const names = plainNames(shapes);
    const title = titleOf(shapes);
    if (title) out.title = title;
    for (const { element, fallback, id } of shapes) {
      const name = names.get(element)!;
      // The file's own name for the shape is read only to know a think-cell object; it is never returned.
      const fileName = child(element.children.find((c) => child(c, "p:cNvPr")), "p:cNvPr")?.attrs.name ?? "";
      // A place holds the id as it stands, so one too long to return is not offered.
      const usable = id !== undefined && id.length <= MAX_STRING;
      const table = path(element, "a:graphic", "a:graphicData", "a:tbl");
      const hasText = table || (element.name === "p:sp" && child(element, "p:txBody"));
      // Lines and empty boxes are nothing to tell about.
      if (!hasText && (element.name === "p:sp" || element.name === "p:cxnSp")) continue;
      if (!usable || uses.get(id)! > 1) {
        if (!hasText || typedDigits(element)) add(listing, out.left, leftOf(usable ? "shared-id" : "no-such-place", name));
      } else if (hasText) {
        for (const { paragraph, ...at } of paragraphs(element)) {
          listParagraph(listing, out, { shape: id, name, fallback, ...at }, paragraph);
          const pieces = piecesOf(paragraph);
          if (!fallback && pieces.some((p) => p.text)) add(listing, (out.texts ??= []), compared({ shape: id, ...(at.row === undefined ? {} : { row: at.row, column: at.column }), paragraph: at.index }, pieces));
        }
      } else listObject(listing, out, rels, { element, fallback, id }, fileName, name);
    }
    listAround(listing, out, rels);
    return out;
  });
}
