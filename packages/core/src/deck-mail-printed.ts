// Which values a slide of a Deck Mail puts into the file (GLOSSARY: Deck Mail, Slide, Slide Type, Total). Two answers for
// each slide type, on purpose unequal: `shows` is a lower bound (values surely printed, which may vouch for a Total) and
// `mayPrint` an upper bound (periods a Total's value could be read from, which must all be vouched for). Visibility: a
// type that is not named here vouches for nothing and is read as printing every period. Pure.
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

/** The periods a chart of the Metric writes values for. */
function charted(m: Metric, slide: SlideSource, data: CanvasData): string[] {
  const has = new Set(known(m, data));
  return historyOf(m, data, periodCount(slide)).periods.filter((p) => has.has(p));
}

const listedIn = (slide: SlideSource, data: CanvasData) => slide.metrics.map((id) => data.metrics.find((m) => m.id === id));

/** The values this slide surely prints. A slide with a Metric that is not there prints nothing. */
export function shows(slide: SlideSource, data: CanvasData): Shows {
  const out: Shows = new Map();
  const found = listedIn(slide, data);
  if (!found.length || found.some((m) => !m)) return out;
  const metrics = found as Metric[];
  const add = (m: Metric | undefined, periods: string[]) => {
    if (!m || !periods.length) return;
    const set = out.get(m.id) ?? new Set<string>();
    for (const p of periods) set.add(p);
    out.set(m.id, set);
  };
  const first = metrics[0]!;
  const { options } = slide;
  switch (slide.type) {
    case "summary": {
      // Four at least; a dense design shows more, which is not counted on.
      for (const m of metrics.slice(0, 4)) add(m, newest(m, data));
      if (options.form !== "ranked" && options.form !== "shares") add(first, charted(first, slide, data));
      break;
    }
    case "table":
      for (const m of metrics) add(m, newest(m, data));
      break;
    case "review":
      if (options.figures === true) for (const m of metrics.slice(0, 2)) add(m, newest(m, data));
      break;
    case "chart": {
      const side = typeof options.side === "number" ? options.side : 0;
      if (side || typeof options.rest === "string") {
        // The trailing `reads` Metrics are read for a change and not printed.
        const reads = typeof options.reads === "number" ? options.reads : 0;
        const beside = metrics.slice(0, metrics.length - reads);
        const lead = beside.slice(0, beside.length - side);
        if (!(lead.length === 1 || (lead.length === 2 && options.part === true)) || chartRoles(slide, lead).why) break;
        const [main, part] = lead;
        const own = options.lead === true ? [main!] : [];
        const others = beside.slice(beside.length - side);
        for (const m of (options.leadLast === true ? [...others, ...own] : [...own, ...others]).slice(0, 2)) add(m, newest(m, data));
        add(main, charted(main!, slide, data));
        add(part, part ? newest(part, data).slice(-1) : []);
      } else if (options.bridge === true && metrics.length > 2) {
        for (const m of metrics) add(m, newest(m, data));
        add(first, charted(first, slide, data));
      } else {
        const roles = chartRoles(slide, metrics);
        // A chart of a Breakdown prints its rows, not the Metric's own values.
        if (roles.why || options.form === "ranked" || options.form === "shares") break;
        for (const m of roles.charted) add(m, charted(m, slide, data));
        for (const m of [roles.part, roles.reference]) add(m, m ? newest(m, data).slice(-1) : []);
      }
      break;
    }
    case "gap-table": {
      const list = data.totalLists?.[first.id];
      if (options.total !== true || !first.total || !list || list.parts.some((p) => !slide.metrics.includes(p.part))) break;
      const at = newest(first, data).at(-1);
      if (at) for (const m of metrics.slice(1)) add(m, known(m, data).includes(at) ? [at] : []);
      break;
    }
    // The first Metric's two ends; the parts of a bridge and of a driver tree are not counted on.
    case "bridge":
    case "driver-tree":
      add(first, newest(first, data));
      break;
  }
  return out;
}

/** The periods of a Metric this slide's words or marks could give away: an empty list where it prints none, every period
 * with a value or a target where the type is not known. */
export function mayPrint(slide: SlideSource, m: Metric, data: CanvasData): string[] {
  const every = () => [...new Set([...(data.series[m.slug] ?? []).map((p) => p.period), ...(data.targets[m.id] ?? []).map((t) => t.period), ...(data.projections[m.id] ?? []).map((t) => t.period)])];
  const some = (periods: string[]) => (periods.length ? periods : every());
  const at = slide.metrics.indexOf(m.id);
  switch (slide.type) {
    case "cover":
    case "about":
    case "definitions":
    case "questions":
      return [];
    case "review":
      return slide.options.figures === true && at >= 0 && at < 2 ? some(newest(m, data)) : [];
    case "summary":
      if (at === 0) return some([...charted(m, slide, data), ...newest(m, data)]);
      return at < 7 ? some(newest(m, data)) : [];
    case "chart":
    case "table":
      return some([...charted(m, slide, data), ...newest(m, data)]);
    case "gap-table":
    case "bridge":
    case "driver-tree":
    case "mosaic":
      return some(newest(m, data));
    default:
      return every();
  }
}
