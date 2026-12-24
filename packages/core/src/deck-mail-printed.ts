// Which values a slide of a Deck Mail puts into the file (GLOSSARY: Deck Mail, Slide, Slide Type, Total). Two answers for
// each slide type, on purpose unequal: `shows` is a lower bound (values surely printed, which may vouch for a Total) and
// `mayPrint` an upper bound (periods a Total's value could be read from, which must all be vouched for). Visibility: a
// claim is made only where the renderer certainly prints it; a type that is hard to say this of vouches for nothing and is
// read as printing every period. Pure.
import { chartRoles } from "./deck-drawing/slides/chart-slide";
import { historyOf, periodCount } from "./deck-drawing/slides/figures";
import type { SlideSource } from "./deck-drawing/slide-type";
import { shiftPeriod } from "./periods";
import type { CanvasData, Metric } from "./types";

/** The values one slide prints for sure, as periods by Metric id. */
export type Shows = Map<number, Set<string>>;

/** The periods that have a value, oldest first. */
const known = (m: Metric, data: CanvasData) => historyOf(m, data, 53).periods.filter((p) => (data.series[m.slug] ?? []).some((v) => v.period === p && Number.isFinite(v.value)));

/** The newest period with a value and the one before, where they have one: a figure with its change. */
function newest(m: Metric, data: CanvasData): string[] {
  const all = known(m, data);
  const last = all.at(-1);
  if (!last) return [];
  const before = shiftPeriod(last, m.period, -1);
  return all.includes(before) ? [before, last] : [last];
}

/** The periods of the Metric that a chart led by `lead` draws: the lead's periods, not the Metric's own newest ones. */
function drawnOver(lead: Metric, m: Metric, slide: SlideSource, data: CanvasData): string[] {
  const has = new Set(known(m, data));
  return historyOf(lead, data, periodCount(slide)).periods.filter((p) => has.has(p));
}

/** The periods a headline Ziffr words may speak of: where the newest period still runs, it says the change between the two
 * before. None under a person's own headline. */
const told = (slide: SlideSource, m: Metric, data: CanvasData) => (slide.headline ? [] : known(m, data).slice(-3));

/** Whether the form draws the rows of a Breakdown, whose period need not be the newest with a value. */
const ofParts = (slide: SlideSource) => slide.options.form === "ranked" || slide.options.form === "shares";

const listedIn = (slide: SlideSource, data: CanvasData) => slide.metrics.map((id) => data.metrics.find((m) => m.id === id));

/** The values this slide surely prints. A slide with a Metric that is not there prints nothing. Only a summary, a table of
 * rows and a plain chart are counted on. */
export function shows(slide: SlideSource, data: CanvasData): Shows {
  const out: Shows = new Map();
  const found = listedIn(slide, data);
  if (!found.length || found.some((m) => !m)) return out;
  const metrics = found as Metric[];
  const add = (m: Metric, periods: string[]) => {
    if (!periods.length) return;
    const set = out.get(m.id) ?? new Set<string>();
    for (const p of periods) set.add(p);
    out.set(m.id, set);
  };
  const first = metrics[0]!;
  const { options } = slide;
  switch (slide.type) {
    case "summary":
      // Four at least; a dense design shows more, which is not counted on.
      for (const m of metrics.slice(0, 4)) add(m, newest(m, data));
      if (!ofParts(slide)) add(first, drawnOver(first, first, slide, data));
      break;
    case "table":
      // Cards beside the rows are not counted on.
      if (!options.cards) for (const m of metrics) add(m, newest(m, data));
      break;
    case "chart": {
      // A chart beside figure cards and a bridge are not counted on.
      if (options.side || typeof options.rest === "string" || (options.bridge === true && metrics.length > 2)) break;
      const roles = chartRoles(slide, metrics);
      // A chart of a Breakdown prints its rows, not the Metric's own values.
      if (roles.why || ofParts(slide)) break;
      for (const m of roles.charted) add(m, drawnOver(m, m, slide, data));
      for (const m of [roles.part, roles.reference]) if (m) add(m, drawnOver(roles.charted[0]!, m, slide, data));
      break;
    }
  }
  return out;
}

/** Whether a template's worded headline writes the value or the change of the Metric at this place in the list. */
const worded = (slide: SlideSource, at: number) => [...(slide.says ?? "").matchAll(/\{(?:value|change):(\d{1,2})\}/g)].some((found) => Number(found[1]) === at);

/** The periods of a Metric this slide's words or marks could give away: an empty list where it prints none, every period
 * with a value or a target where the type is hard to say. */
export function mayPrint(slide: SlideSource, m: Metric, data: CanvasData): string[] {
  const every = () => [...new Set([...(data.series[m.slug] ?? []).map((p) => p.period), ...(data.targets[m.id] ?? []).map((t) => t.period), ...(data.projections[m.id] ?? []).map((t) => t.period)])];
  const some = (periods: string[]) => (periods.length ? [...new Set(periods)] : every());
  const at = slide.metrics.indexOf(m.id);
  const said = worded(slide, at) ? newest(m, data) : [];
  switch (slide.type) {
    case "cover":
    case "about":
    case "definitions":
    case "questions":
      return worded(slide, at) ? some(said) : [];
    case "review":
      return worded(slide, at) || (slide.options.figures === true && at >= 0 && at < 2) ? some(newest(m, data)) : [];
    case "summary":
    case "table":
    case "chart": {
      if (ofParts(slide)) return every();
      const lead = data.metrics.find((x) => x.id === slide.metrics[0]);
      const overLead = slide.type === "chart" && lead ? drawnOver(lead, m, slide, data) : [];
      return some([...drawnOver(m, m, slide, data), ...overLead, ...newest(m, data), ...told(slide, m, data)]);
    }
    default:
      return every();
  }
}
