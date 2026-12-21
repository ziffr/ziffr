// The two charts of a Metric's latest Breakdown (spec 0069; GLOSSARY: Breakdown, Metric, Slide): ranked bars, and the
// part of the whole that each row is. Only the rows at the top are read, so no row is counted twice. Visibility: it
// reads the data it is given, which `listedData` has cut to the slide's Metrics. Pure.
import { compactValue } from "../../format";
import { writePercent } from "../../formula-tree";
import type { ChartSlideOptions } from "@ziffr/pack/deck-description";
import type { CanvasData, Metric } from "../../types";
import { chartTitle } from "../chart";
import type { Box, Obj } from "../objects";
import type { Region } from "../slide-type";
import type { Role } from "../theme";
import { breakdownPeriod, nameOf, periodWords } from "./listed";
import { canBeChart } from "../chart-form";

/** The forms of a chart that draw a Breakdown. */
export type PartForm = "ranked" | "shares";

/** One row as it is drawn; `value` is never negative. */
type Part = { label: string; value: number; figure: string; share: string };

/** What the chart of a Breakdown draws: its rows, largest first. */
export type Parts = { form: PartForm; rows: Part[] };

const MOST_RANKED = 8;
const MOST_SHARES = 5;

/** An amount that adds up over its rows, so that each has a share of the whole. */
const isAmount = (m: Metric) => m.aggregation === "sum" && m.unit !== "%" && m.kind !== "rating";

/** The rows of the newest Breakdown of a Metric with the period they are of; null where there is none to draw. */
function latestRows(metric: Metric, data: CanvasData) {
  const period = breakdownPeriod(metric, data);
  const rows = period ? data.breakdowns[metric.id]![period]! : [];
  return period && rows.length && rows.every((r) => Number.isFinite(r.value) && r.value >= 0) ? { period, rows } : null;
}

/** Which of the two charts a Metric's newest Breakdown can be drawn as. */
export function partFormsOf(metric: Metric, data: CanvasData): PartForm[] {
  const found = latestRows(metric, data);
  if (!found) return [];
  return isAmount(metric) && found.rows.some((r) => r.value > 0) ? ["ranked", "shares"] : ["ranked"];
}

/** Which of the two charts a slide can be switched to: every Metric it charts has to fit, and a filled part, a
 * reference line, figure cards and a bridge are drawn over periods only. Visibility: the answer is read from the data
 * this person was sent, and says nothing but which forms to offer. */
export function partFormsFor(slide: { type: string; options: object; metrics: number[]; answers?: readonly unknown[] }, data: Pick<CanvasData, "metrics" | "breakdowns">): PartForm[] {
  const { part, reference, side, rest, bridge } = slide.options as ChartSlideOptions;
  if ((slide.type !== "chart" && slide.type !== "summary" && !canBeChart(slide)) || part || reference || side !== undefined || rest !== undefined || bridge) return [];
  // A summary charts its first Metric only.
  const charted = (slide.type === "summary" ? slide.metrics.slice(0, 1) : slide.metrics).map((id) => data.metrics.find((m) => m.id === id));
  if (!charted.length || charted.some((m) => !m)) return [];
  const each = charted.map((m) => partFormsOf(m!, data as CanvasData));
  return (["ranked", "shares"] as const).filter((form) => each.every((forms) => forms.includes(form)));
}

/** The rows of the newest Breakdown as one of the two charts draws them, and the period they are of. Rows beyond the
 * chart's room are added up as "Other" where the Metric adds up, else left out. Null where the form does not fit. */
export function partsOf(metric: Metric, data: CanvasData, form: PartForm): { parts: Parts; period: string } | null {
  if (!partFormsOf(metric, data).includes(form)) return null;
  const found = latestRows(metric, data)!;
  const sorted = [...found.rows].sort((a, b) => b.value - a.value);
  const most = form === "ranked" ? MOST_RANKED : MOST_SHARES;
  const rest = sorted.length > most ? sorted.slice(isAmount(metric) ? most - 1 : most) : [];
  const shown: { label: string; value: number }[] = sorted.slice(0, sorted.length - rest.length);
  if (rest.length && isAmount(metric)) shown.push({ label: `Other (${rest.length} rows)`, value: rest.reduce((sum, r) => sum + r.value, 0) });
  const all = shown.reduce((sum, r) => sum + r.value, 0);
  return {
    period: periodWords(metric, data, found.period),
    parts: {
      form,
      rows: shown.map((r) => ({
        // Labels are free text: one line of plain words.
        label: r.label.replace(/\s+/g, " ").trim(),
        value: r.value,
        figure: compactValue({ ...metric, unit: "" }, r.value, data.numberStyle),
        share: all > 0 ? (writePercent((r.value / all) * 100, data.numberStyle) ?? "") : "",
      })),
    },
  };
}

/** The sentence where a slide asks for a Breakdown chart and the Metric cannot be drawn as one. */
export const noParts = (metric: Metric, form: PartForm) =>
  form === "shares" ? `${nameOf(metric)} has no Breakdown that splits a whole.` : `${nameOf(metric)} has no Breakdown to rank.`;

/** How a piece of the whole is filled, by its place. */
const FILLS: { fill: Role; stroke?: { color: Role; width: number } }[] = [
  { fill: "accent" },
  { fill: "accentmid" },
  { fill: "accentsoft" },
  { fill: "neutral2" },
  { fill: "surface", stroke: { color: "muted", width: 1 } },
];

/** Ranked bars: a row each, its name, its bar and its figure. */
function ranked(rows: Part[], { x, y, w, h }: Box, { pen, measure }: Region): Obj[] {
  const step = Math.min(44, h / rows.length);
  const names = Math.min(180, w * 0.34);
  const figures = 84;
  const room = w - names - figures - 24;
  const top = Math.max(...rows.map((r) => r.value));
  const size = step < 26 ? 12 : 14;
  const bars: Obj[] = [];
  const words: Obj[] = [];
  for (const [i, row] of rows.entries()) {
    const at = y + i * step;
    const wide = top > 0 ? (row.value / top) * room : 0;
    words.push(pen.text({ x, y: at + (step - 20) / 2, w: names, h: 20 }, [measure.fit(row.label, names, { size }, 1)], { size, line: 1.3, align: "right", wrap: false }));
    if (wide > 0) bars.push(pen.rect({ x: x + names + 12, y: at + step * 0.2, w: wide, h: step * 0.6 }, i === 0 ? "accent" : "accentmid", { alt: `${row.label}: ${row.figure}` }));
    words.push(pen.text({ x: x + names + 18 + wide, y: at + (step - 20) / 2, w: figures, h: 20 }, [row.figure], { size, line: 1.3, color: "muted", wrap: false }));
  }
  return [pen.group("Ranked bars", rows.map((r) => `${r.label} ${r.figure}`).join(", "), bars), ...words];
}

/** Part of the whole: one bar cut into the rows' shares, and under it a line for each with its share and figure. */
function shares(rows: Part[], { x, y, w, h }: Box, { pen, measure }: Region): Obj[] {
  const all = rows.reduce((sum, r) => sum + r.value, 0);
  const bar = Math.min(64, h * 0.3);
  const step = Math.min(34, (h - bar - 20) / rows.length);
  const size = step < 24 ? 12 : 14;
  const pieces: Obj[] = [];
  const words: Obj[] = [];
  let left = x;
  for (const [i, row] of rows.entries()) {
    const look = FILLS[i]!;
    const wide = (row.value / all) * w;
    if (wide > 0) pieces.push(pen.rect({ x: left, y, w: wide, h: bar }, look.fill, { stroke: look.stroke, alt: `${row.label}: ${row.share}` }));
    left += wide;
    const at = y + bar + 20 + i * step;
    words.push(pen.rect({ x, y: at + step / 2 - 6, w: 12, h: 12 }, look.fill, { stroke: look.stroke }));
    words.push(pen.text({ x: x + 20, y: at + (step - 20) / 2, w: w - 196, h: 20 }, [measure.fit(row.label, w - 196, { size }, 1)], { size, line: 1.3, wrap: false }));
    words.push(pen.text({ x: x + w - 168, y: at + (step - 20) / 2, w: 72, h: 20 }, [row.share], { size, line: 1.3, align: "right", bold: true, wrap: false }));
    words.push(pen.text({ x: x + w - 88, y: at + (step - 20) / 2, w: 88, h: 20 }, [row.figure], { size, line: 1.3, align: "right", color: "muted", wrap: false }));
  }
  return [pen.group("Part of the whole", rows.map((r) => `${r.label} ${r.share}`).join(", "), pieces), ...words];
}

/** The chart of a Breakdown under its title in a box. */
export function drawParts(parts: Parts, title: string, unit: string, box: Box, region: Region): Obj[] {
  const under = { x: box.x, y: box.y + 40, w: box.w, h: box.h - 40 };
  return [...chartTitle(region.pen, region.measure, box, title, unit), ...(parts.form === "ranked" ? ranked : shares)(parts.rows, under, region)];
}
