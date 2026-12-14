// The words of the Cohort Grid (GLOSSARY: Cohort Grid; spec 0117, chart 6): the text alternative, the lines under the picture and the
// note of a grid that cannot be drawn, written once from `cohortFigures` so a widget, a Snapshot and a View Link say the same. Pure; it
// adds no figure. Lightness in the picture means only "higher"; every cell's value is written, so no colour carries a fact alone.
import { COHORT_RESTRICTIONS, type CohortFigures } from "./cohort-figures";
import type { Span } from "./periods";

const UNITS: Record<Span, string> = { day: "Days", week: "Weeks", month: "Months", quarter: "Quarters", half: "Half-years", year: "Years" };

/** "Needs: …" from the list the core keeps, the same text the widget's setup shows. */
export const cohortNeeds = (): string => `Needs: ${COHORT_RESTRICTIONS.map((r) => r.replace(/^Needs /, "").replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())).join("; ")}.`;

/** The heading over the columns: "Months since start". */
export const sinceStart = (span: Span): string => `${UNITS[span]} since start`;

/** What the chart writes besides the picture, or why there is no picture. */
export type CohortWords =
  | { ok: true; alt: string; notes: string[]; since: string; needs: string }
  | { ok: false; lines: string[]; needs: string };

/** The words of a grid; `write` writes a value, `label` a start period as a viewer reads it. */
export function cohortWords(f: CohortFigures, name: string, write: (x: number) => string, label: (start: string) => string): CohortWords {
  const needs = cohortNeeds();
  if (!f.ok) return { ok: false, lines: f.why, needs };
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const rowText = f.rows.map((r) => `${label(r.start)}: ${r.cells.map((c, k) => (c.value === null ? (c.notYet ? "" : `${k} blank`) : `${k} ${write(c.value)}${c.share !== null && k > 0 ? ` (${pct(c.share)})` : ""}${c.running ? " still running" : ""}`)).filter(Boolean).join(", ")}.`);
  const notes = [
    `Each row is a start period, each column the ${sinceStart(f.span).toLowerCase()}; 0 is the start period itself.${f.shares ? " Under each value after the first: its part of the row's first value." : ""}`,
    "Lighter and darker mean only lower and higher; every value is written.",
    ...(f.blank > 0 ? [`${f.blank} cell${f.blank === 1 ? " has" : "s have"} no value and ${f.blank === 1 ? "is" : "are"} left blank, not 0.`] : []),
    ...(f.running ? ["The latest period is still running; its cells will change."] : []),
    ...(f.earlierStarts > 0 ? [`${f.earlierStarts} earlier start${f.earlierStarts === 1 ? "" : "s"} not drawn.`] : []),
    ...(f.laterPeriods > 0 ? [`${f.laterPeriods} later period${f.laterPeriods === 1 ? "" : "s"} not drawn.`] : []),
  ];
  const alt = [`Cohort Grid of ${name}: ${f.rows.length} start periods by ${f.columns} periods since start.`, ...rowText, ...notes.filter((n) => !n.startsWith("Lighter") && !n.startsWith("Each row"))].join(" ");
  return { ok: true, alt, notes, since: sinceStart(f.span), needs };
}
