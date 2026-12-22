// The Filled Copy of an Own PowerPoint (spec 0118, ticket 6; GLOSSARY: Filled Copy, Fill Spot, Period Rule): the file made
// from the stored upload with the figures the signed-in person may see at that moment, read by the same loading as a Deck
// download. A figure that is missing, held, not approved, not final or not visible reads "n/a" (a gap in a chart), with one
// wording for all of them: never the old figure, another period, or a hint which it was. Nothing is stored.
// A paid feature (Ziffr Business License, see ../../LICENSE).
import { getCanvasData } from "@ziffr/core/access";
import { type Actor, Refused } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { targetFor } from "@ziffr/core/compare";
import { assertFeature } from "@ziffr/core/feature-access";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { isPeriodStart, type Span, periodEnd, periodStart, shiftPeriod, type YearStart } from "@ziffr/core/periods";
import { fillPptxInWorker, listPptxInWorker } from "@ziffr/core/pptx/in-worker";
import type { ListedPlace, ListedSlide } from "@ziffr/core/pptx/list";
import { type ChartPlace, defaultFormat, type LeftReason, type Place, type TextValue, writeValue } from "@ziffr/core/pptx/places";
import { scanText } from "@ziffr/core/pptx/scan";
import type { Metric, Period } from "@ziffr/core/types";
import { writePeriod } from "@ziffr/figures";
import { type FillSpot, type PeriodRule, readOwnFile, refKey, refusing } from "./fill-spots";
import { assertMay, OWN_POWERPOINT_LIMITS } from "./own-powerpoint";
import { inSlot } from "./slots";

/** The Period the person picked. */
export type ChosenPeriod = { span: Period; start: string };

/** One row of the check list. `new` is what stands there now; `noValue` says there is no value you can use; `stays` says in
 * plain words why a chosen place is left as typed. */
export type FilledLine = { slide: number; name: string; old: string; new: string; noValue: boolean; warnings: string[]; stays?: string };

/** Something that stays as typed because nothing was chosen for it or Ziffr cannot fill it, and why. */
export type KeptPlace = { slide: number; name: string; old: string; why: string };

/** What the check screen shows (spec 0118, ticket 8): every chosen place, what stays as typed (`keptMore` more than are
 * listed) and the slides with a chart that loses its link to an outside workbook, `unlinkedElsewhere` for one that no
 * slide holds itself (a layout, a master). All of it is from the uploader's own
 * file or figures they may see, and goes to their browser only. */
export type CopyCheck = { name: string; lines: FilledLine[]; kept: KeptPlace[]; keptMore: number; unlinked: number[]; unlinkedElsewhere: boolean };

const MAX_KEPT = 500;
const MAX_SHOWN = 300;
/** A chart's line names every series and period. */
const MAX_SHOWN_CHART = 2000;

const shown = (text: string, max = MAX_SHOWN) => (text.length > max ? `${text.slice(0, max)}…` : text);

const LEFT_WORDS: Record<LeftReason, string> = {
  "no-such-place": "This place is not in the file any more.",
  "text-changed": "The text here is not what it was when you chose.",
  "already-filled": "It was already filled through another place.",
  "automatic-field": "PowerPoint fills this field itself.",
  "line-break": "The number is split over two lines.",
  "fallback-copy": "This is a second copy of something drawn another way.",
  picture: "It is a picture.",
  smartart: "It is SmartArt, which Ziffr does not fill.",
  "embedded-object": "It is an object from another program.",
  "think-cell": "think-cell draws this chart from its own data.",
  "newer-chart": "Ziffr does not fill this kind of chart.",
  "chart-kind": "Ziffr does not fill this kind of chart.",
  "linked-workbook": "The chart reads from a workbook outside the file.",
  "no-workbook": "The chart has no workbook in the file.",
  "formula-workbook": "The chart's workbook works its figures out with formulas.",
  "grouped-categories": "The chart's names are grouped, which Ziffr does not fill.",
  "chart-shape": "The chart is built in a way Ziffr cannot fill.",
  "unreadable-chart": "Ziffr cannot read this chart.",
};

/** The places nothing was chosen for, and what the file holds that Ziffr does not fill. */
function keptPlaces(slides: ListedSlide[], chosen: Set<string>): KeptPlace[] {
  return slides.flatMap((s) => [
    ...s.places.filter((p) => !chosen.has(refKey(p.ref))).map((p): KeptPlace =>
      p.holds === "chart"
        ? { slide: s.slide, name: p.title ?? "Chart", old: "", why: "You chose no Metric for this chart." }
        : { slide: s.slide, name: p.name, old: p.ref.old, why: p.holds === "period" ? "You chose no Period Rule for it." : "You chose no Metric for it." }),
    ...s.left.map((l): KeptPlace => ({ slide: s.slide, name: l.name ?? "", old: l.old ?? "", why: l.words })),
  ]);
}

type Data = Awaited<ReturnType<typeof getCanvasData>>;

const SPANS: readonly Period[] = ["day", "week", "month", "quarter", "year"];

function chosenPeriod(input: unknown, yearStart: YearStart): ChosenPeriod {
  const { span, start } = (input ?? {}) as Record<string, unknown>;
  if (!SPANS.includes(span as Period) || !isPeriodStart(start, span as Period, yearStart) || start < "1900" || start > "2200") throw new Refused("Choose a period.");
  return { span: span as Period, start };
}

/** The same span a year before. */
function yearBefore(start: string, span: Span): string {
  if (span === "week") return shiftPeriod(start, "week", -52);
  if (span === "day") return `${Number(start.slice(0, 4)) - 1}${start.slice(4) === "-02-29" ? "-02-28" : start.slice(4)}`;
  return shiftPeriod(start, span, span === "month" ? -12 : span === "quarter" ? -4 : span === "half" ? -2 : -1);
}

/** The last period of a Metric that has ended by the end of the chosen one. */
function ownPeriod(chosen: ChosenPeriod, span: Period, yearStart: YearStart): string {
  const end = periodEnd(chosen.start, chosen.span);
  const start = periodStart(end, span, yearStart);
  return periodEnd(start, span) > end ? shiftPeriod(start, span, -1) : start;
}

/** Each Metric's usable values by period, built once: a chart asks for thousands of periods. */
const byPeriod = new WeakMap<Data, Map<number, Map<string, number | null>>>();

/** A Metric's value for one period as this person may use it: null where there is none, or it is not approved or final. */
function valueOf(data: Data, metric: Metric | undefined, period: string): number | null {
  if (!metric) return null;
  const metrics = byPeriod.get(data) ?? new Map<number, Map<string, number | null>>();
  byPeriod.set(data, metrics);
  let values = metrics.get(metric.id);
  if (!values) {
    values = new Map();
    for (const p of data.series[metric.slug] ?? []) if (!values.has(p.period)) values.set(p.period, p.value);
    for (const held of data.pending[metric.id] ?? []) values.delete(held);
    metrics.set(metric.id, values);
  }
  return values.get(period) ?? null;
}

function figure(data: Data, spot: Extract<FillSpot, { holds: "number" }>, chosen: ChosenPeriod): number | null {
  const metric = data.metrics.find((m) => m.id === spot.metric);
  if (!metric) return null;
  const period = ownPeriod(chosen, metric.period, data.yearStart);
  if (spot.rule === "target") return targetFor(metric, period, data.targets[metric.id]).value ?? null;
  if (spot.rule === "chosen") return valueOf(data, metric, period);
  const before = shiftPeriod(period, metric.period, -1);
  const year = yearBefore(period, metric.period);
  if (spot.rule === "before") return valueOf(data, metric, before);
  if (spot.rule === "year-before") return valueOf(data, metric, year);
  const now = valueOf(data, metric, period);
  const then = valueOf(data, metric, spot.rule === "change-before" ? before : year);
  if (now === null || then === null) return null;
  if (spot.change !== "percent") return now - then;
  return then === 0 ? null : ((now - then) / Math.abs(then)) * 100;
}

const changeOf = (spot: Extract<FillSpot, { holds: "number" }>) => (spot.rule.startsWith("change-") ? spot.change : undefined);

const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** New point names for a chart whose old ones name periods; undefined where they name something else. */
function labels(names: { kind: "text" | "date"; names: string[] } | null, periods: string[], span: Period, yearStart: YearStart): ChartPlace["categories"] {
  if (!names) return undefined;
  if (names.kind === "date") return periods.map((start) => ({ period: { start, span, yearStart } }));
  const all = names.names.map((n) => n.trim());
  const words = all.map((n) => scanText(n));
  if (words.every((f, i) => f.length === 1 && f[0].holds === "period" && f[0].old === all[i] && f[0].period.span === span)) {
    const short = words[0][0].holds === "period" && words[0][0].period.short;
    return periods.map((start) => ({ period: { start, span, yearStart, short } }));
  }
  // Bare "Jan" or "Q1".
  if (span === "month" && all.every((n) => MONTH_NAMES.some((m) => m === n.toLowerCase() || m.slice(0, 3) === n.toLowerCase()))) {
    const long = all.some((n) => n.length > 3 && n.toLowerCase() !== "may");
    return periods.map((start) => writePeriod(start, span, yearStart, !long).split(" ")[0]);
  }
  if (span === "quarter" && all.every((n) => /^Q[1-4]$/.test(n))) return periods.map((start) => writePeriod(start, span, yearStart).split(" ")[0]);
  return undefined;
}

/** A date axis' day of the 1900 calendar as its period's words; as it stands where it is no day. */
function dayName(day: string, span: Period, yearStart: YearStart): string {
  const n = Number(day);
  if (!(n >= 1 && n < 100_000)) return day;
  const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86_400_000).toISOString().slice(0, 10);
  return writePeriod(periodStart(date, span, yearStart), span, yearStart);
}

/** A chart's figures in words: each series by name, each figure by the name under it. */
function chartWords(series: { name: string; values: (number | null)[] }[], names: string[]): string {
  return series
    .map((s, i) => {
      const figures = s.values.map((v, at) => `${names[at] ? `${names[at]}: ` : ""}${v === null ? "n/a" : String(v)}`);
      return `${s.name || `Series ${i + 1}`} (${figures.join(", ")})`;
    })
    .join("; ");
}

/** The place to fill for one spot, and its line of the check list before filling. */
function placeOf(data: Data, spot: FillSpot, listed: ListedPlace, chosen: ChosenPeriod): { place: Place; line: Omit<FilledLine, "slide" | "name"> } {
  const yearStart = data.yearStart;
  if (spot.holds === "chart" && listed.holds === "chart") {
    const metrics = spot.series.map((s) => data.metrics.find((m) => m.id === s.metric));
    const span = metrics.find((m) => m)?.period;
    const count = listed.series[0]?.values.length ?? 0;
    const end = span ? ownPeriod(chosen, span, yearStart) : null;
    const periods = end && span ? Array.from({ length: count }, (_, i) => shiftPeriod(end, span, i + 1 - count)) : [];
    const series = spot.series.map((s, i) => {
      const metric = metrics[i]?.period === span ? metrics[i] : undefined;
      return { index: s.index, values: Array.from({ length: count }, (_, at) => (periods.length ? valueOf(data, metric, periods[at]) : null)) };
    });
    const categories = span ? labels(listed.categories, periods, span, yearStart) : undefined;
    const held = listed.categories;
    const oldNames = !held ? [] : held.kind === "date" && span ? held.names.map((n) => dayName(n, span, yearStart)) : held.names;
    // What will stand under the chart: the new names, or the old ones where they stay.
    const newNames = categories ? categories.map((c) => (typeof c === "string" ? c : writeValue(c))) : oldNames;
    const filled = listed.series.map((s) => ({ name: s.name, values: series.find((x) => x.index === s.index)?.values ?? s.values }));
    return {
      place: { ...spot.ref, series, ...(categories ? { categories } : {}) },
      line: {
        old: chartWords(listed.series, oldNames),
        new: chartWords(filled, newNames),
        noValue: series.some((s) => s.values.includes(null)),
        warnings: listed.categories && !categories ? ["names-kept"] : [],
      },
    };
  }
  if (spot.holds === "chart" || listed.holds === "chart") throw new Refused("These choices do not fit this file. Open it again.");
  let value: TextValue;
  if (spot.holds === "period" && listed.holds === "period") {
    const { span, short } = listed.period;
    let start = periodStart(periodEnd(chosen.start, chosen.span), span, yearStart);
    if (spot.rule === "before") start = shiftPeriod(start, span, -1);
    if (spot.rule === "year-before") start = yearBefore(start, span);
    value = { period: { start, span, yearStart, short } };
  } else if (spot.holds === "number" && listed.holds === "number") {
    value = { number: figure(data, spot, chosen), format: spot.format ?? defaultFormat(listed.format, changeOf(spot)) };
  } else throw new Refused("These choices do not fit this file. Open it again.");
  return { place: { ...spot.ref, value }, line: { old: spot.ref.old, new: writeValue(value), noValue: "number" in value && value.number === null, warnings: [] } };
}

/** The figures of one Metric as a Fill Spot would take them, at its latest period with a value; for the mapping screen's
 * "How it is written". A null is a figure there is none of. */
export type FigurePreview = Partial<Record<Exclude<PeriodRule, `change-${string}`> | `${Extract<PeriodRule, `change-${string}`>}:${"difference" | "percent"}`, number | null>>;

const PREVIEWS = [
  ["chosen"], ["before"], ["year-before"], ["target"],
  ["change-before", "difference"], ["change-before", "percent"], ["change-year-before", "difference"], ["change-year-before", "percent"],
] as const;
const MAX_PREVIEWS = 100;

/** Previews for the Metrics asked for. The ids come from a browser: only Metrics this person may see are answered, and
 * only values they may use, read as for the Filled Copy. */
export async function previewFigures(actor: Actor, input: unknown): Promise<Record<number, FigurePreview>> {
  assertMay(actor);
  await assertFeature(actor, "own_powerpoint");
  if (!Array.isArray(input) || input.length > MAX_PREVIEWS || !input.every((i) => Number.isInteger(i))) throw new Refused("Open the file again.");
  const wanted = new Set(input as number[]);
  const data = await getCanvasData(actor.workspaceId, actor.personId, { cells: [...wanted], seriesOf: (visible) => visible.filter((m) => wanted.has(m.id)).map((m) => m.id) });
  return Object.fromEntries(data.metrics.filter((m) => wanted.has(m.id)).map((metric) => {
    const latest = (data.series[metric.slug] ?? []).reduce<string | null>((last, p) => (valueOf(data, metric, p.period) !== null && (!last || p.period > last) ? p.period : last), null);
    const figures = latest
      ? Object.fromEntries(PREVIEWS.map(([rule, change]) => [change ? `${rule}:${change}` : rule, figure(data, { holds: "number", metric: metric.id, rule, change } as Extract<FillSpot, { holds: "number" }>, { span: metric.period, start: latest })]))
      : {};
    return [metric.id, figures];
  }));
}

async function build(actor: Actor, id: unknown, period: unknown) {
  assertMay(actor);
  await assertFeature(actor, "own_powerpoint");
  // Before anything is read or listed: a period that cannot be is refused at once.
  const chosen = chosenPeriod(period, await yearStartOf(actor.workspaceId));
  return inSlot(actor.personId, "read", OWN_POWERPOINT_LIMITS, async () => {
    const file = await readOwnFile(actor, id);
    return refusing(async () => {
      const slides = await listPptxInWorker(file.bytes);
      const listed = new Map(slides.flatMap((s) => s.places.map((p) => [refKey(p.ref), p] as const)));
      const wanted = new Set(file.spots.flatMap((s) => (s.holds === "number" ? [s.metric] : s.holds === "chart" ? s.series.map((x) => x.metric) : [])));
      // The same loading as a Deck download: only what this person sees, and no held value.
      const data = await getCanvasData(actor.workspaceId, actor.personId, { cells: [...wanted].filter((id): id is number => id !== null), seriesOf: (visible) => visible.filter((m) => wanted.has(m.id)).map((m) => m.id) });
      const made = file.spots.flatMap((spot) => {
        const place = listed.get(refKey(spot.ref));
        return place ? [{ ...placeOf(data, spot, place, chosen), name: place.holds === "chart" && place.title ? `${place.name}: ${place.title}` : place.name }] : [];
      });
      const { file: filled, outcomes, unlinked, unlinkedElsewhere } = await fillPptxInWorker(file.bytes, made.map((m) => m.place));
      const lines = made.map((m, i): FilledLine => {
        const outcome = outcomes[i];
        const max = m.place.kind === "chart" ? MAX_SHOWN_CHART : MAX_SHOWN;
        const old = shown(m.line.old, max);
        const line = { slide: m.place.slide, name: m.name, old, new: shown(m.line.new, max), noValue: m.line.noValue };
        return outcome.filled
          ? { ...line, warnings: [...m.line.warnings, ...outcome.warnings] }
          : { ...line, new: old, noValue: false, warnings: [outcome.reason], stays: LEFT_WORDS[outcome.reason] };
      });
      const kept = keptPlaces(slides, new Set(file.spots.map((s) => refKey(s.ref))));
      const check: CopyCheck = { name: file.name, lines, kept: kept.slice(0, MAX_KEPT), keptMore: Math.max(0, kept.length - MAX_KEPT), unlinked, unlinkedElsewhere };
      return { file: filled, check };
    });
  });
}

/** Checks now running, so that a screen asked for twice at once gets one answer instead of "still being read". */
const checking = new Map<string, Promise<CopyCheck>>();

/** The check list for a period: old and new at every Fill Spot, with warnings, and what stays as typed. Nothing is handed
 * out as a file. */
export function checkFilledCopy(actor: Actor, id: unknown, period: unknown): Promise<CopyCheck> {
  // Before joining a running check: only the same person in the same Workspace, and only one who may ask at all.
  assertMay(actor);
  const key = JSON.stringify([actor.workspaceId, actor.personId, id, period]);
  let running = checking.get(key);
  if (!running) {
    running = build(actor, id, period).then((b) => b.check).finally(() => checking.delete(key));
    checking.set(key, running);
  }
  return running;
}

/** The Filled Copy for a period, made now from the stored upload for the uploader only, and its check list. */
export async function downloadFilledCopy(actor: Actor, id: unknown, period: unknown): Promise<{ name: string; file: Uint8Array; lines: FilledLine[] }> {
  const { file, check } = await build(actor, id, period);
  // No file name, Metric or value in the Audit Log.
  await audit(actor, { kind: "own_powerpoint.downloaded" });
  return { name: check.name, file, lines: check.lines };
}
