// The words of the control chart (GLOSSARY: Control chart, Usual range, Change point; spec 0117, chart 1): the text alternative, the lines
// under the picture and the label of each value outside the usual range, written once from the core's figures so a widget, a Snapshot
// and a View Link say the same. Pure. It adds no figure: every number it writes is one of `controlFigures`, written the way the caller
// writes values (`write`) and names periods (`label`).
import type { ControlFigures } from "./methods/control-chart";

/** What the chart writes besides the picture, or why there is no picture. */
export type ControlWords =
  | {
      ok: true;
      /** The whole picture in one sentence, for a screen reader. */
      alt: string;
      /** A value outside the usual range: its period, its value and which side, as written beside its ring. */
      outside: { period: string; label: string; text: string; side: "above" | "below"; line: string }[];
      /** The first and the latest period drawn, written under the line's ends. */
      ends: { first: string; last: string };
      /** "Usual range 3,200 € to 5,100 €, median 4,000 €." */
      range: string;
      /** The one line of a compact card: "Usual 45–52 €", with "since …" where a change was found. */
      short: string;
      /** The shaded stretch in words, or `null` where the Method finds no change (nothing is shaded then). */
      stretch: string | null;
      /** Where a stretch exists: "Values before 2026-02 are not marked: …"; `null` otherwise. */
      unmarked: string | null;
      /** How many earlier values are not drawn, or `null` when all are. */
      earlier: string | null;
      /** What the chart needs, in one line (the same list the widget's setup shows). */
      needs: string;
      /** Cautions from the suitability checks (a gap, a level shift set aside). */
      cautions: string[];
    }
  | { ok: false; lines: string[]; needs: string };

/** The one line of what the control chart needs, from the list the core keeps. */
export const needsLine = (restrictions: readonly string[]): string => `Needs: ${restrictions.map((r) => r.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())).join("; ")}.`;

/** "45 €" and "52 €" as "45–52 €": a unit both ends carry is written once. */
function between(low: string, high: string): string {
  const unit = /\s\D+$/.exec(high)?.[0];
  return `${unit && low.endsWith(unit) ? low.slice(0, -unit.length) : low}–${high}`;
}

/** The words of a control chart for its figures; `write` writes a value, `label` names a period, `round` writes a value for the short line. */
export function controlWords(name: string, by: string, f: ControlFigures, write: (x: number) => string, label: (period: string) => string, round: (x: number) => string = write): ControlWords {
  const needs = needsLine(f.restrictions);
  if (!f.ok) return { ok: false, lines: f.why.length > 0 ? f.why : ["There is nothing to draw yet."], needs };
  const outside = f.points
    .filter((p) => p.outside !== null)
    .map((p) => ({ period: p.period, label: label(p.period), text: write(p.value), side: p.outside as "above" | "below", line: `${label(p.period)}: ${write(p.value)}, ${p.outside} the usual range` }));
  const range = `Usual range ${write(f.range.low)} to ${write(f.range.high)}, median ${write(f.range.median)}.`;
  const stretch = f.stretch ? `Shaded: since ${label(f.stretch.from)}, where Ziffr finds the level or trend changed.` : null;
  const unmarked = f.unmarkedBefore ? `Values before ${label(f.unmarkedBefore)} are not marked: the usual range is worked out from the months since then.` : null;
  const earlier = f.earlier > 0 ? `${f.earlier} earlier ${f.earlier === 1 ? "value is" : "values are"} not drawn; the usual range uses them.` : null;
  const short = `Usual ${between(round(f.range.low), round(f.range.high))}${f.stretch ? ` · since ${label(f.stretch.from)}` : ""}`;
  const alt = [
    `Control chart of ${name} by ${by}: ${f.points.length} values, from ${label(f.points[0].period)} to ${label(f.points[f.points.length - 1].period)}.`,
    range,
    outside.length > 0 ? `Outside the usual range: ${outside.map((o) => o.line).join("; ")}.` : "No value is outside the usual range.",
    f.stretch ? stretch : "No change found, so nothing is shaded.",
  ].join(" ");
  return { ok: true, ends: { first: label(f.points[0].period), last: label(f.points[f.points.length - 1].period) }, alt, outside, range, short, stretch, unmarked, earlier, needs, cautions: f.cautions };
}
