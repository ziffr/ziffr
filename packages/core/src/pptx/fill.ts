// Fills a person's own PowerPoint (spec 0118, ticket 1): the file's bytes and a list of places with their new values go
// in, the filled file and what happened to each place come out. No storage, no permissions and no I/O: the caller reads
// the values as the signed-in person (ticket 6) and passes only what that person may see.
//
// The file is untrusted: it is opened only by `openPptx`, which applies the limits and refusals of ticket 2. Nothing in
// the app calls this yet; one call at a time, the time limit and the rate limit belong to the caller (ticket 5).

import { fillChart } from "./chart";
import { openPptx } from "./open";
import { closeZip, readPart, writePart, type Parts } from "./package";
import { left, type CellPlace, type ChartPlace, type Outcome, type Place, type TextPlace } from "./places";
import { relations, shapesOf, slideNames, type Relation, type Shape } from "./slides";
import { fillText, notText, runSplices, type RunEdit } from "./text";
import { all, parseXml, path, PptxRefused, remove, splice } from "./xml";

export { PptxRefused } from "./xml";
export type * from "./places";

const MAX_PLACES = 5000;
const MAX_CHARTS = 200;

/** One slide while its places are filled. */
type Slide = { part: string; source: string; shapes: Map<string, Shape | null>; rels: Map<string, Relation>; edits: RunEdit[]; taken: { paragraph: string; from: number; to: number }[] };

/** Whether think-cell draws this chart from data of its own, which would overwrite the chart's. */
function isThinkCell(parts: Parts, slide: Slide, shape: Shape): boolean {
  return all(shape.element, "p:tags").some((tags) => {
    const target = slide.rels.get(tags.attrs["r:id"])?.target;
    return target !== undefined && /name="THINKCELL/.test(readPart(parts, target) ?? "");
  });
}

/** A chart place: finds the chart's part behind the shape. */
function chartOutcome(parts: Parts, slide: Slide, shape: Shape, place: ChartPlace, done: Set<string>): Outcome {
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
  // Once per chart, filled or not: each try opens the chart's workbook again.
  done.add(chart);
  return fillChart(parts, chart, place);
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

/** Takes out the preview picture, which shows the old first slide, and PowerPoint's leftover `[trash]` entries. */
function cleanUp(parts: Parts): void {
  for (const name of [...parts.keys()]) if (/^(\[trash\]\/|docProps\/thumbnail\.)/i.test(name)) parts.delete(name);
  for (const [part, tag] of [["_rels/.rels", "rel:Relationship"], ["[Content_Types].xml", "types:Override"]]) {
    const source = readPart(parts, part);
    if (!source) continue;
    const gone = all(parseXml(source), tag).filter((e) => /(^|\/)(docProps\/thumbnail\.|\[trash\]\/)/i.test(e.attrs.Target ?? e.attrs.PartName ?? ""));
    if (gone.length) writePart(parts, part, splice(source, gone.map(remove)));
  }
}

/** The filled file and, in the order asked, what happened to each place. Throws PptxRefused for a file it will not
 * handle. */
export function fillPptx(bytes: Uint8Array, places: Place[]): { file: Uint8Array; outcomes: Outcome[] } {
  if (places.length > MAX_PLACES) throw new PptxRefused("too-large");
  const parts = openPptx(bytes);
  const names = slideNames(parts);
  const slides = new Map<number, Slide | null>();
  const charts = new Set<string>();
  const outcomes = places.map((place): Outcome => {
    if (!slides.has(place.slide)) slides.set(place.slide, openSlide(parts, names[place.slide - 1] ?? ""));
    const slide = slides.get(place.slide);
    const shape = slide?.shapes.get(place.shape);
    if (!slide || !shape) return left("no-such-place");
    return place.kind === "chart" ? chartOutcome(parts, slide, shape, place, charts) : textOutcome(slide, shape, place);
  });
  for (const slide of slides.values()) if (slide?.edits.length) writePart(parts, slide.part, splice(slide.source, runSplices(slide.source, slide.edits)));
  cleanUp(parts);
  return { file: closeZip(parts), outcomes };
}
