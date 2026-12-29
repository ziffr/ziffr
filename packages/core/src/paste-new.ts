// Numbers a paste names that Ziffr does not know yet (spec 0146; GLOSSARY: Metric, Observation): what each would be
// created as, read from its own cells. Pure, so the page and the server judge a paste the same way.
import { parseISO } from "date-fns";
import { readNewValueCell, readPeriodCell, type PasteContext, type PasteValue } from "./paste-reader";
import { periodStart } from "./periods";
import type { Format, Period } from "./types";

/** The longest name a Metric takes. */
const NAME_MAX = 120;

/** The periods a number may be created with. */
export const NEW_PERIODS: readonly Period[] = ["day", "week", "month", "quarter", "year"];

/** One value of a new number that can be sent: the cell's place, the period's first day and the value. */
export type NewValue = { place: string; period: string; value: number };

/** A name Ziffr does not know, with what creating it would take: how often it is collected (read from its periods),
 * its unit, the values that can be sent and the cells that cannot, each with why. */
export type NewNumber = { name: string; period: Period; unit: string; unitPosition: "before" | "after"; format: Format; values: NewValue[]; refused: { place: string; why: string }[] };

/** A name as it is compared, as findMetric compares it. */
export const nameKey = (s: string) => s.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

type Ctx = Pick<PasteContext, "style" | "today" | "yearStart" | "languages" | "monthFirst">;

/** How often a number is collected, from the periods its rows name: their length when they name no days; for days,
 * monthly unless two of them fall in one month (weekly) or one week (daily). */
function periodOf(cells: string[], ctx: Ctx): Period {
  const read = cells.map((c) => readPeriodCell(c, ctx)).filter((r) => r !== null && r.start !== null).map((r) => r!);
  const spans = read.filter((r) => r.span !== "day").map((r) => r.span);
  const span = spans.find((s): s is Period => (NEW_PERIODS as readonly string[]).includes(s));
  if (span) return span;
  const days = [...new Set(read.map((r) => r.start!))];
  const shared = (period: Period) => new Set(days.map((d) => periodStart(parseISO(d), period, ctx.yearStart))).size < days.length;
  return shared("week") ? "day" : shared("month") ? "week" : "month";
}

/** The values and refusals of one new number's cells when it is collected every `period`. */
export function newValuesOf(cells: PasteValue[], period: Period, ctx: Ctx): Pick<NewNumber, "values" | "refused" | "unit" | "unitPosition" | "format"> {
  const values: NewValue[] = [];
  const refused: NewNumber["refused"] = [];
  let unit: ReturnType<typeof readNewValueCell>["unit"] = null;
  const now = periodStart(parseISO(ctx.today), period, ctx.yearStart);
  for (const c of cells) {
    const v = readNewValueCell(c.text, ctx.style);
    if (v.problem?.reason === "spreadsheet_error") { refused.push({ place: c.place, why: `The cell shows the spreadsheet error ${v.problem.text}.` }); continue; }
    if (v.problem) { refused.push({ place: c.place, why: `“${c.text.slice(0, 60)}” is not a number.` }); continue; }
    if (v.value === null) continue;
    const when = readPeriodCell(c.periodText, ctx);
    if (!when || when.start === null) { refused.push({ place: c.place, why: `“${c.periodText.slice(0, 60)}” is not a period.` }); continue; }
    if (when.span !== "day" && when.span !== period) { refused.push({ place: c.place, why: `“${c.periodText.slice(0, 60)}” does not fit a number collected every ${period}.` }); continue; }
    if (when.orDay && (period === "day" || period === "week")) { refused.push({ place: c.place, why: `“${c.periodText.slice(0, 60)}” may be a month or a day. Write the full date.` }); continue; }
    const start = periodStart(parseISO(when.start), period, ctx.yearStart);
    if (start > now) { refused.push({ place: c.place, why: `“${c.periodText.slice(0, 60)}” is in the future.` }); continue; }
    if (v.unit && unit && v.unit.unit !== unit.unit) { refused.push({ place: c.place, why: "This cell has another unit than the ones before it." }); continue; }
    unit ??= v.unit;
    values.push({ place: c.place, period: start, value: v.value });
  }
  // Two values for one period: both refused, as for a Metric that exists.
  const twice = new Set(values.filter((v, i) => values.findIndex((o) => o.period === v.period) !== i).map((v) => v.period));
  for (const v of values) if (twice.has(v.period)) refused.push({ place: v.place, why: "There are two values for the same period." });
  return { values: values.filter((v) => !twice.has(v.period)), refused, unit: unit?.unit ?? "", unitPosition: unit?.unitPosition ?? "after", format: unit?.format ?? "number" };
}

/** The cells of a paste by the unknown name they carry, in the order they first appear. */
export function cellsByNewName(values: PasteValue[]): Map<string, PasteValue[]> {
  const out = new Map<string, PasteValue[]>();
  for (const v of values) {
    if (v.problem?.reason !== "not_visible" || v.problem.text.length > NAME_MAX) continue;
    const k = nameKey(v.problem.text);
    out.set(k, [...(out.get(k) ?? []), v]);
  }
  return out;
}

/** The numbers a paste names that are not known, each as it would be created. */
export function newNumbers(values: PasteValue[], ctx: Ctx): NewNumber[] {
  return [...cellsByNewName(values).values()].map((cells) => {
    const name = cells[0].problem!.reason === "not_visible" ? cells[0].problem!.text : "";
    const period = periodOf(cells.map((c) => c.periodText), ctx);
    return { name, period, ...newValuesOf(cells, period, ctx) };
  });
}
