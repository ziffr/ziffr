// Fills a person's own PowerPoint (spec 0118, ticket 1): the file's bytes and a list of places with their new values go
// in, the filled file and what happened to each place come out. No storage, no permissions and no I/O: the caller reads
// the values as the signed-in person (ticket 6) and passes only what that person may see.
//
// The file is untrusted: it is opened only by `openPptx`, which applies the limits and refusals of ticket 2. Nothing in
// the app calls this yet. It works synchronously and a hostile file within the limits can still keep it busy for a long
// time: the caller (ticket 5) must run it in a worker with a time limit (and a memory limit), one call at a time per
// person, with a rate limit.

import { fillChart, type Books } from "./chart";
import { openPptx } from "./open";
import { closeZip, readPart, writePart, type Parts } from "./package";
import { left, type CellPlace, type ChartPlace, type Outcome, type Place, type TextPlace } from "./places";
import { relations, shapesOf, slideNames, type Relation, type Shape } from "./slides";
import { fillText, notText, runSplices, type RunEdit } from "./text";
import { unlinkWorkbook } from "./workbook";
import { all, parseXml, path, PptxRefused, remove, splice } from "./xml";

export { PptxRefused } from "./xml";
export type * from "./places";

const MAX_PLACES = 5000;
/** Charts looked at in one file. */
export const MAX_CHARTS = 200;

/** One slide while its places are filled. */
type Slide = { part: string; source: string; shapes: Map<string, Shape | null>; rels: Map<string, Relation>; edits: RunEdit[]; taken: { paragraph: string; from: number; to: number }[] };

/** What each tag part said, so a part that many shapes name is read once: a hostile file can point a million tags at one. */
const thinkCellTags = new WeakMap<Parts, Map<string, boolean>>();

/** Whether think-cell draws this chart from data of its own, which would overwrite the chart's. */
export function isThinkCell(parts: Parts, slide: { rels: Map<string, Relation> }, shape: Shape): boolean {
  const known = thinkCellTags.get(parts) ?? new Map<string, boolean>();
  thinkCellTags.set(parts, known);
  return all(shape.element, "p:tags").some((tags) => {
    const target = slide.rels.get(tags.attrs["r:id"])?.target;
    if (target === undefined) return false;
    let said = known.get(target);
    if (said === undefined) known.set(target, (said = /name="THINKCELL/.test(readPart(parts, target) ?? "")));
    return said;
  });
}

/** A chart place: finds the chart's part behind the shape. */
function chartOutcome(parts: Parts, books: Books, slide: Slide, shape: Shape, place: ChartPlace, done: Set<string>): Outcome {
  if (shape.fallback) return left("fallback-copy");
  const reference = path(shape.element, "a:graphic", "a:graphicData", "c:chart");
  if (!reference) {
    const reason = notText(shape.element);
    return left(reason === "no-such-place" ? "chart-kind" : reason);
  }
  if (isThinkCell(parts, slide, shape)) return left("think-cell");
  const chart = slide.rels.get(reference.attrs["r:id"])?.target;
  if (!chart) return left("no-such-place");
  if (done.has(chart)) return left("already-filled");
  if (done.size >= MAX_CHARTS) throw new PptxRefused("too-large");
  // Once per chart, filled or not: each try reads the chart and its workbook again.
  done.add(chart);
  return fillChart(parts, books, chart, place);
}

/** A text or cell place; a stretch already filled is not filled twice. */
function textOutcome(slide: Slide, shape: Shape, place: TextPlace | CellPlace): Outcome {
  const cell = place.kind === "cell" ? `${place.row}.${place.column}` : "";
  const paragraph = `${place.shape}/${cell}/${place.paragraph}`;
  const [from, to] = [place.start, place.start + place.old.length];
  const taken = slide.taken.filter((t) => t.paragraph === paragraph);
  if (taken.some((t) => from < t.to && to > t.from)) return left("already-filled");
  const { edits, span, outcome } = fillText(slide.source, shape, place, taken);
  slide.edits.push(...edits);
  if (span) slide.taken.push({ paragraph, ...span });
  return outcome;
}

function openSlide(parts: Parts, part: string): Slide | null {
  const source = part ? readPart(parts, part) : null;
  if (!source) return null;
  return { part, source, shapes: shapesOf(parseXml(source)), rels: relations(parts, part), edits: [], taken: [] };
}

/** Takes the link to an outside workbook out of every chart that still has one, filled or not: the file that goes out
 * points at no workbook of the person's. Returns those charts' parts. */
function unlinkCharts(parts: Parts): Set<string> {
  const unlinked = new Set<string>();
  for (const name of [...parts.keys()]) {
    const slash = name.lastIndexOf("/");
    const folder = name.slice(0, slash + 1);
    if (!folder.endsWith("_rels/") || !name.endsWith(".rels")) continue;
    const rels = readPart(parts, name);
    if (!rels) continue;
    const outside = all(parseXml(rels), "rel:Relationship").filter((r) => r.attrs.TargetMode === "External" && /\/(package|oleObject)$/.test(r.attrs.Type ?? ""));
    if (!outside.length) continue;
    const part = folder.slice(0, -"_rels/".length) + name.slice(slash + 1, -".rels".length);
    const source = readPart(parts, part);
    if (!source) continue;
    const root = parseXml(source);
    // Charts only, of either kind: a slide's linked object would break without its link.
    if (!/(^|:)chartSpace$/.test(root.tag)) continue;
    const ids = new Set(outside.map((r) => r.attrs.Id));
    const data = root.children.flatMap((c) => [c, ...c.children]).filter((e) => /(^|:)externalData$/.test(e.tag) && ids.has(e.attrs["r:id"]));
    if (data.length) writePart(parts, part, splice(source, data.map(remove)));
    writePart(parts, name, splice(rels, outside.map(remove)));
    unlinked.add(part);
  }
  return unlinked;
}

/** Breaks the links to other workbooks inside the chart workbooks, of charts left as they are too. Returns the charts
 * whose workbook had one. */
function unlinkWorkbooks(parts: Parts, books: Books): Set<string> {
  const charts = new Set<string>();
  const seen = new Map<string, boolean>();
  for (const name of [...parts.keys()]) {
    const found = /^(.*\/)_rels\/([^/]+)\.rels$/.exec(name);
    if (!found) continue;
    const part = found[1] + found[2];
    const inside = [...relations(parts, part).values()].filter((r) => r.type.endsWith("/package") && books.opened.has(r.target));
    // Charts only: an embedded spreadsheet on a slide stays as it is.
    if (!inside.length || !/<([\w.-]+:)?chartSpace[\s>]/.test(readPart(parts, part) ?? "")) continue;
    for (const { target } of inside) {
      let had = seen.get(target);
      if (had === undefined) {
        try {
          had = unlinkWorkbook(books.opened.get(target)!);
        } catch (error) {
          // A damaged workbook no chart could be filled from stays as it was.
          if (!(error instanceof PptxRefused && error.code === "broken")) throw error;
          had = false;
        }
        seen.set(target, had);
        if (had) books.written.add(target);
      }
      if (had) charts.add(part);
    }
  }
  return charts;
}

/** Takes out the preview picture, which shows the old first slide, and PowerPoint's leftover `[trash]` entries. */
function cleanUp(parts: Parts): void {
  const gone = new Set<string>();
  const drop = (name: string) => {
    parts.delete(name);
    gone.add(name.toLowerCase());
  };
  for (const name of [...parts.keys()]) if (/^(\[trash\]\/|docProps\/thumbnail\.)/i.test(name)) drop(name);
  // A preview picture under another name is the one the file itself calls its thumbnail.
  const root = readPart(parts, "_rels/.rels");
  for (const r of root ? all(parseXml(root), "rel:Relationship") : []) if (/\/thumbnail$/.test(r.attrs.Type ?? "")) drop((r.attrs.Target ?? "").replace(/^\//, ""));
  for (const [part, tag] of [["_rels/.rels", "rel:Relationship"], ["[Content_Types].xml", "types:Override"]]) {
    const source = readPart(parts, part);
    if (!source) continue;
    const named = all(parseXml(source), tag).filter(
      (e) => /\/thumbnail$/.test(e.attrs.Type ?? "") || /(^|\/)(docProps\/thumbnail\.|\[trash\]\/)/i.test(e.attrs.Target ?? e.attrs.PartName ?? "") || gone.has((e.attrs.PartName ?? "").replace(/^\//, "").toLowerCase()),
    );
    if (named.length) writePart(parts, part, splice(source, named.map(remove)));
  }
}

/** The filled file and what happened to it. `unlinked` are the slides with a chart that lost a link to an outside
 * workbook, filled or not; `unlinkedElsewhere` says one did that no slide holds itself, such as a layout's or master's. */
export type Filled = { file: Uint8Array; outcomes: Outcome[]; unlinked: number[]; unlinkedElsewhere: boolean };

/** Fills the places; the outcomes are in the order asked. Throws PptxRefused for a file it will not handle. */
export function fillPptx(bytes: Uint8Array, places: Place[], maxUnpacked?: number): Filled {
  if (places.length > MAX_PLACES) throw new PptxRefused("too-large");
  const books: Books = { opened: new Map(), written: new Set() };
  const parts = openPptx(bytes, books.opened, maxUnpacked);
  const names = slideNames(parts);
  const charts = new Set<string>();
  // Slide by slide, so that only one slide's tree is held at a time.
  const bySlide = new Map<string, number[]>();
  places.forEach((place, i) => {
    const part = names[place.slide - 1] ?? "";
    const list = bySlide.get(part);
    if (list) list.push(i);
    else bySlide.set(part, [i]);
  });
  const outcomes: Outcome[] = new Array(places.length);
  for (const [part, indexes] of bySlide) {
    const slide = openSlide(parts, part);
    for (const i of indexes) {
      const place = places[i];
      const shape = slide?.shapes.get(place.shape);
      if (!slide || !shape) outcomes[i] = left("no-such-place");
      else outcomes[i] = place.kind === "chart" ? chartOutcome(parts, books, slide, shape, place, charts) : textOutcome(slide, shape, place);
    }
    if (slide?.edits.length) writePart(parts, slide.part, splice(slide.source, runSplices(slide.source, slide.edits)));
  }
  const charted = new Set([...unlinkCharts(parts), ...unlinkWorkbooks(parts, books)]);
  for (const name of books.written) parts.set(name, closeZip(books.opened.get(name)!));
  const onSlides = new Set<string>();
  const unlinked = charted.size
    ? names.flatMap((part, i) => {
        const held = part ? [...relations(parts, part).values()].filter((r) => charted.has(r.target)) : [];
        for (const r of held) onSlides.add(r.target);
        return held.length ? [i + 1] : [];
      })
    : [];
  cleanUp(parts);
  return { file: closeZip(parts), outcomes, unlinked, unlinkedElsewhere: [...charted].some((c) => !onSlides.has(c)) };
}
