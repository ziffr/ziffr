// Putting a value into a stretch of slide text (spec 0118, ticket 1), also when PowerPoint split the number over several
// runs. Only the characters of the runs concerned change; their formatting, and everything else, stays.

import { wholeNumber } from "./missing";
import { left, writeValue, type CellPlace, type FillWarning, type Outcome, type TextPlace } from "./places";
import { paragraphsOf, type Shape } from "./slides";
import { child, escapeXml, path, setInner, type Element, type Splice } from "./xml";

/** A piece of a paragraph: a run, an automatic field or a line break, and where its characters begin. */
type Piece = { kind: string; at: number; text: string; run: Element };

/** The pieces of a paragraph in order; their texts joined are the paragraph's text. */
export function piecesOf(paragraph: Element): Piece[] {
  const pieces: Piece[] = [];
  let at = 0;
  for (const run of paragraph.children) {
    if (run.name !== "a:r" && run.name !== "a:fld" && run.name !== "a:br") continue;
    const text = run.name === "a:br" ? "\n" : (child(run, "a:t")?.text ?? "");
    pieces.push({ kind: run.name, at, text, run });
    at += text.length;
  }
  return pieces;
}

/** How much of the old and the new text is the same at both ends without a digit: a unit that stays in its own run. */
function sameEnds(old: string, next: string): { head: number; tail: number } {
  const same = (a: string | undefined, b: string | undefined) => a !== undefined && a === b && !/\d/.test(a);
  let head = 0;
  while (same(old[head], next[head])) head += 1;
  let tail = 0;
  while (tail < Math.min(old.length, next.length) - head && same(old[old.length - 1 - tail], next[next.length - 1 - tail])) tail += 1;
  return { head, tail };
}

const IGNORED_FORMATTING = new Set(["lang", "altLang", "dirty", "err", "smtClean", "noProof"]);

/** A run's formatting as text, to tell two apart; spelling marks and language do not count. */
function formatting(source: string, run: Element): string {
  const properties = child(run, "a:rPr");
  if (!properties) return "";
  const attrs = Object.entries(properties.attrs).filter(([name]) => !IGNORED_FORMATTING.has(name));
  return JSON.stringify(attrs.sort()) + source.slice(properties.inner, properties.close);
}

/** One change to one run's text: `from`..`to` of the characters it had become `insert`. */
export type RunEdit = { run: Element; from: number; to: number; insert: string };

/** The changes to the runs, for `from`..`to` of the paragraph becoming `next`. */
function rewrite(pieces: Piece[], from: number, to: number, next: string): (RunEdit & { kind: string })[] {
  const touched = pieces.filter((p) => p.at < to && p.at + p.text.length > from);
  // The whole value goes into the run that held the first digit; a change of nothing but added characters, into the run
  // at that spot.
  const home =
    touched.find((p) => /\d/.test(p.text.slice(Math.max(from - p.at, 0), to - p.at))) ??
    touched[0] ??
    pieces.find((p) => p.kind === "a:r" && p.at <= from && p.at + p.text.length >= from);
  return [...new Set([...touched, ...(home ? [home] : [])])].flatMap((piece) => {
    const start = Math.min(Math.max(from - piece.at, 0), piece.text.length);
    const end = Math.min(Math.max(to - piece.at, 0), piece.text.length);
    const insert = piece === home ? next : "";
    return piece.text.slice(start, end) === insert ? [] : [{ run: piece.run, kind: piece.kind, from: start, to: end, insert }];
  });
}

/** The splices for all the changes to a slide's runs; several places may change one run. */
export function runSplices(source: string, edits: RunEdit[]): Splice[] {
  const byRun = new Map<Element, RunEdit[]>();
  for (const edit of edits) byRun.set(edit.run, [...(byRun.get(edit.run) ?? []), edit]);
  return [...byRun].flatMap(([run, mine]) => {
    const t = child(run, "a:t");
    if (!t) return [];
    // From the end, so the positions of the earlier changes stay right.
    const text = mine.sort((a, b) => b.from - a.from || b.to - a.to).reduce((s, e) => s.slice(0, e.from) + e.insert + s.slice(e.to), t.text);
    return [setInner(source, t, escapeXml(text))];
  });
}

/** A stretch of a paragraph's text, `from` up to `to`. */
export type Span = { from: number; to: number };

/** The stretch a missing number takes: the place and what belongs to it, short of fields, line breaks and places
 * already filled. */
function missingSpan(pieces: Piece[], place: Span, taken: Span[], value: TextPlace["value"]): Span {
  if (!("number" in value)) return place;
  const fixed = [...pieces.filter((p) => p.kind !== "a:r").map((p) => ({ from: p.at, to: p.at + p.text.length })), ...taken];
  const low = Math.max(0, ...fixed.filter((s) => s.to <= place.from).map((s) => s.to));
  const high = Math.min(...fixed.filter((s) => s.from >= place.to).map((s) => s.from), Infinity);
  const [from, to] = wholeNumber(pieces.map((p) => p.text).join(""), place.from, place.to, low, high, value.format);
  return { from, to };
}

/** What a text or cell place becomes: the changes to the slide's runs, the stretch they replace, and what to report.
 * `taken` are the stretches of the same paragraph filled before. */
export function fillText(source: string, shape: Shape, place: TextPlace | CellPlace, taken: Span[]): { edits: RunEdit[]; span?: Span; outcome: Outcome } {
  const no = (outcome: Outcome) => ({ edits: [], outcome });
  if (shape.fallback) return no(left("fallback-copy"));
  if (place.kind === "text" && !child(shape.element, "p:txBody")) return no(left(notText(shape.element)));
  const paragraph = paragraphsOf(shape.element, place.kind === "cell" ? place : undefined)[place.paragraph];
  if (!paragraph) return no(left("no-such-place"));
  const pieces = piecesOf(paragraph);
  const whole = pieces.map((p) => p.text).join("");
  const end = place.start + place.old.length;
  if (place.start < 0 || !place.old || whole.slice(place.start, end) !== place.old) return no(left("text-changed"));
  const inside = pieces.filter((p) => p.at < end && p.at + p.text.length > place.start);
  if (inside.some((p) => p.kind === "a:fld")) return no(left("automatic-field"));
  if (inside.some((p) => p.kind === "a:br")) return no(left("line-break"));
  const next = writeValue(place.value).replace(/[\r\n]+/g, " ");
  const missing = "number" in place.value && next === "n/a";
  const asked = { from: place.start, to: end };
  const span = missing ? missingSpan(pieces, asked, taken, place.value) : asked;
  const { head, tail } = missing ? { head: 0, tail: 0 } : sameEnds(place.old, next);
  const edits = rewrite(pieces, span.from + head, span.to - tail, next.slice(head, next.length - tail));
  if (edits.some((e) => e.kind !== "a:r")) return no(left("automatic-field"));
  const warnings: FillWarning[] = [];
  // A character or two more rarely moves a line.
  if (next.length > place.old.length + 2) warnings.push("longer");
  const digits = inside.filter((p) => /\d/.test(p.text.slice(Math.max(place.start - p.at, 0), end - p.at)));
  if (new Set(digits.map((p) => formatting(source, p.run))).size > 1) warnings.push("mixed-format");
  return { edits, span, outcome: { filled: true, warnings } };
}

/** Why a shape without text of its own cannot take any: what it is instead. */
export function notText(shape: Element): "picture" | "smartart" | "embedded-object" | "newer-chart" | "no-such-place" {
  if (shape.name === "p:pic") return "picture";
  const uri = path(shape, "a:graphic", "a:graphicData")?.attrs.uri ?? "";
  if (uri.endsWith("/diagram")) return "smartart";
  if (uri.endsWith("/ole")) return "embedded-object";
  if (uri.includes("chartex")) return "newer-chart";
  return "no-such-place";
}
