// The bullet mark's numbers (GLOSSARY: Bullet chart, Target Range, Forecast): each Metric's latest value as a bar, its
// Target Range as a band behind it (a tick for a one-sided target) and the end of its forecast as a labelled tick, all on
// one scale that starts at 0. Every word is the core's: the value and how far along it is come from progressModel (so a
// bullet row and a progress row never say different things about the same Metric), the forecast from bestForecast.
// Pure: it reads the data it is given. It never invents a Target Range, a value or a forecast: where one is missing the
// row says so in words ("No Target Range", "No value yet", "No forecast: needs at least 4 values").
import { missingQuestion } from "./analyses-design";
import { targetFor } from "./compare";
import { latestOfEach } from "./display-periods";
import { formatValue } from "./format";
import { FORECAST_MIN_POINTS } from "./forecast";
import { bestForecast } from "./methods/forecast-choice";
import { periodLabel } from "./periods";
import { progressModel, type ProgressData, type ProgressRow } from "./progress-bars";
import { SEASON_LENGTH } from "./suitability";
import type { CanvasData, Metric } from "./types";
import { BULLET_ROWS } from "./view-design";

/** The forecast's end as a tick: where it sits on the scale, and the words that name it. */
export type BulletForecast = { at: number; label: string };

/** One bullet row: positions run from 0 (the start of the scale) to 1 (its end). */
export type BulletRow = Omit<ProgressRow, "tick"> & {
  /** A one-sided target as a tick; a two-sided one is the band. */
  targetTick: number | null;
  /** The forecast end, when there is one. */
  forecast: BulletForecast | null;
  /** In words under the bar: the forecast's end ("Forecast Dec 26: 130") or why there is none. */
  forecastWords: string;
};

/** What the mark draws: one row per Metric, in the order given, or why it draws nothing. */
export type BulletModel = { ok: true; rows: BulletRow[]; alt: string } | { ok: false; reason: string };

/** The part of a canvas's data the rows are made from. */
export type BulletData = ProgressData & Pick<CanvasData, "yearStart" | "plan">;

/** Where `x` sits on the scale from `lo` to `hi`, from 0 to 1. */
const place = (x: number, lo: number, hi: number): number => (x - lo) / (hi - lo);

/** One Metric's row: the progress words, a scale that also holds the forecast end. */
function row(m: Metric, data: BulletData): BulletRow {
  const said = progressModel([m], data);
  if (!said.ok) throw new Error(said.reason);
  const p = said.rows[0];
  const series = latestOfEach(data.series[m.slug] ?? []);
  const last = series.at(-1);
  const noRange = data.targets[m.id]?.length ? "No Target Range for this period" : "No Target Range";
  const empty = { ...p, band: null, targetTick: null, forecast: null, forecastWords: "" };
  if (!last) return { ...empty, forecastWords: "" };
  const value = Number(last.value);
  const t = targetFor(m, last.period, data.targets[m.id]);
  const min = t.min === null ? null : Number(t.min);
  const max = t.max === null ? null : Number(t.max);
  const bounds = [min, max].filter((x): x is number => x !== null && Number.isFinite(x));
  // The forecast starts from the Metric's own history, as the Forecast View does; a Metric with too few values has none.
  // The marker is the forecast question (spec 0116): without it in the plan the row says nothing about a forecast.
  const may = !missingQuestion(["forecast"], data.plan);
  const proj = may && series.length >= FORECAST_MIN_POINTS ? bestForecast(series, m.period, SEASON_LENGTH[m.period]) : null;
  const end = proj?.points.at(-1) ?? null;
  const endValue = end && Number.isFinite(end.value) ? end.value : null;
  const forecastWords = !may ? "" : endValue !== null && end ? `Forecast ${periodLabel(end.period, m.period, data.yearStart, true)}: ${formatValue(m, endValue, data.numberStyle)}` : series.length < FORECAST_MIN_POINTS ? `No forecast: needs at least ${FORECAST_MIN_POINTS} values, has ${series.length}` : "No forecast";
  // The scale starts at 0 (or lower) and ends a little past the highest of everything drawn, so nothing sits on the edge.
  const all = [value, ...bounds, ...(endValue === null ? [] : [endValue])];
  const lo = Math.min(0, ...all);
  const top = Math.max(...all);
  const hi = top > lo ? top + (top - lo) * 0.1 : lo + 1;
  return {
    ...p,
    words: bounds.length ? p.words : noRange,
    fill: place(value, lo, hi),
    band: min !== null && max !== null ? { from: place(min, lo, hi), to: place(max, lo, hi) } : null,
    targetTick: bounds.length === 1 ? place(bounds[0], lo, hi) : null,
    forecast: endValue === null ? null : { at: place(endValue, lo, hi), label: forecastWords },
    forecastWords,
  };
}

/** The rows for the Metrics a widget holds, as the person may see them: only these ever reach it. */
export function bulletModel(metrics: Metric[], data: BulletData): BulletModel {
  if (!metrics.length) return { ok: false, reason: "Drop at least one metric." };
  if (metrics.length > BULLET_ROWS.max) return { ok: false, reason: `Against the Target shows up to ${BULLET_ROWS.max} Metrics and this has ${metrics.length}. More cannot be read: pick fewer.` };
  const rows = metrics.map((m) => row(m, data));
  const said = (r: BulletRow) => `${r.name}: ${r.value ?? "no value"}${r.target ? `, target ${r.target}` : ""}, ${r.words}${r.forecastWords ? `, ${r.forecastWords}` : ""}`;
  const rule = `Each bar starts at 0 and has its own scale; the lighter band or the short line is the Target Range, ${missingQuestion(["forecast"], data.plan) ? "" : "the diamond is the end of the forecast, "}and green or red says only whether the value is on target.`;
  return { ok: true, rows, alt: `Latest value against the Target Range for ${rows.length} Metrics. ${rule} ${rows.map(said).join("; ")}.` };
}
