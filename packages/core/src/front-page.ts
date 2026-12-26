// What the Front page reading of one dashboard draws for one viewer and one period (GLOSSARY: Edition, Dashboard Design,
// Placement; spec 0074): the Edition written out in words, each value with what it carries on the Grid (Source,
// Submitter, Approval and Lock marks, target status, warnings), and the few series its charts need.
// Visibility (AGENTS.md rule 3): everything starts from dashboardEdition, which reads what the Grid reads, and is then
// cut down to what the page draws. No score, no series and no person goes out that the page does not show.
import { Refused, type Actor } from "./actor";
import { targetFor } from "./compare";
import { dashboardEdition, type DashboardEdition } from "./dashboard-edition";
import { changeOf, type AwaitedEntry, type Direction, type ScoredEntry, type UnscoredEntry } from "./edition";
import { FRONT_PAGE_RULES, type EditionRules } from "./edition-rules";
import { writeChange, writeEnglish } from "./edition-words";
import { formatValue, targetLabel, targetStatus, targetText } from "./format";
import { formulaInputs, inputsProblem, targetProblem } from "./formula";
import { observationDetails, type ObservationDetails } from "./observation-details";
import { periodLabel, shiftPeriod } from "./periods";
import { recordingOffers, type RecordingOffer } from "./record-own-value";
import type { CanvasData, Metric, Point, Widget } from "./types";
import { widgetMetricIds } from "./widget-metrics";
import { TEMPLATES } from "./widget-templates";

/** One Metric as the page names it, with what it carries whether or not it has a value. */
export type FrontMetric = {
  metric: number;
  slug: string;
  name: string;
  span: Metric["period"];
  archived: boolean;
  /** Open Actions on it, as the Grid's card counts them. */
  openActions: number;
  /** Why its inputs or its target cannot be worked out, in the Grid's words. */
  warning: string | null;
};

/** One value with what it carries on the Grid. */
export type FrontValue = {
  period: string;
  periodLabel: string;
  text: string;
  /** The target it is judged against, in words; null without one. */
  target: string | null;
  /** Good or bad by the side of the target, in words; null without a target. */
  standing: { good: boolean; word: string } | null;
  waiting: "unapproved" | "soFar" | null;
  locked: boolean;
  /** Who sent it, where the viewer may be told, and through which Source. */
  sender: string | null;
  source: string | null;
};

/** A Metric where the page puts it. */
export type FrontEntry = FrontMetric & {
  value: FrontValue | null;
  /** The headline of a lead, story or brief. */
  headline: string | null;
  sentences: string[];
  change: { direction: Direction; text: string } | null;
  /** The period before, where the Metric is scored. */
  before: { periodLabel: string; text: string } | null;
  /** The approved values up to the value's period, for its small chart. */
  points: Point[];
  /** Why a table row has no score, in words. */
  notScored: string | null;
};

/** A Metric still without a value for the page's period. */
export type FrontAwaited = FrontMetric & {
  /** Who is asked for it, by name, as far as the viewer may know. */
  asked: string[];
  calculated: boolean;
  /** Present where the viewer submits it: the usual way to record a value. */
  offer: RecordingOffer | null;
};

/** The whole page. */
export type FrontPage = {
  /** The page's period in words; null where no Metric has a value. */
  label: string | null;
  /** "Monthly, 12 numbers". */
  cadence: string;
  /** The periods the dateline steps to; a `period` of null is the newest. */
  older: { period: string; label: string } | null;
  newer: { period: string | null; label: string } | null;
  banner: boolean;
  lead: FrontEntry | null;
  stories: FrontEntry[];
  briefs: FrontEntry[];
  table: FrontEntry[];
  awaited: FrontAwaited[];
  /** A page without a lead: its headline, its sentences and a small chart for each scored Metric. */
  quiet: { headline: string; sentences: string[]; tiles: FrontEntry[] } | null;
  charts: { lead: EditionRules["lead"]["chart"]; tally: boolean; story: EditionRules["story"]["chart"]; window: number; columns: EditionRules["table"]["columns"] };
  /** What the lead's chart (and a story's bars) is drawn from: those Metrics and periods only. */
  chartData: CanvasData;
  /** Note Widgets, Findings, Slide Elements and widgets without a Metric the viewer sees, drawn as in Read. */
  also: { widgets: Widget[]; data: CanvasData } | null;
  /** Free layouts, which are shown in the Grid. */
  layouts: { id: number; title: string }[];
  /** The dashboard has no widgets. */
  empty: boolean;
};

const SPAN_WORD = { day: "Daily", week: "Weekly", month: "Monthly", quarter: "Quarterly", year: "Yearly" } as const;
/** How many values' Sources are asked for at a time. */
const AT_A_TIME = 8;

const pick = <T>(record: Record<number, T> | undefined, ids: ReadonlySet<number>): Record<number, T> =>
  Object.fromEntries(Object.entries(record ?? {}).filter(([id]) => ids.has(Number(id)))) as Record<number, T>;

// The page's data cut to some Metrics, with the series given. What is not listed here stays behind.
function cut(data: CanvasData, ids: ReadonlySet<number>, series: Record<string, Point[]>): CanvasData {
  const metrics = data.metrics.filter((m) => ids.has(m.id));
  // Visibility: only the people these Metrics already name, never the Workspace's whole list.
  const submitters = pick(data.submitters, ids);
  const named = new Set([...metrics.map((m) => m.owner_id), ...Object.values(submitters).flat()]);
  return {
    viewer: data.viewer,
    metrics,
    series,
    people: data.people.filter((p) => named.has(p.id)),
    openActions: pick(data.openActions, ids),
    submitters,
    targets: pick(data.targets, ids),
    projections: {},
    breakdowns: {},
    templates: [],
    themes: data.themes,
    ...(data.teamFontSet ? { teamFontSet: data.teamFontSet } : {}),
    canEditThemes: false,
    groups: [],
    pending: pick(data.pending, ids),
    locked: pick(data.locked, ids),
    soFar: pick(data.soFar, ids),
    yearStart: data.yearStart,
    numberStyle: data.numberStyle,
    attainmentMethod: data.attainmentMethod,
    today: data.today,
    ...(data.plan ? { plan: data.plan } : {}),
  };
}

/** Where a widget goes beside the Edition: drawn as in Read, left to the Grid, or nowhere because the Edition shows its
 * Metrics. `seen` are the Metrics the viewer sees. */
export function besideEdition(widget: Pick<Widget, "template" | "metric_ids" | "settings">, seen: ReadonlySet<number>): "read" | "grid" | null {
  const kind = Object.hasOwn(TEMPLATES, widget.template) ? TEMPLATES[widget.template].kind : "metric";
  // A Section groups the Grid's cards: the Edition is written in an order of its own and has no use for its heading.
  if (kind === "layout" || kind === "section") return "grid";
  if (kind === "note" || kind === "story" || kind === "slide") return "read";
  // A widget the Edition says nothing about must not disappear: its card says what it lacks.
  return widgetMetricIds(widget.metric_ids, widget.settings).some((id) => seen.has(id)) ? null : "read";
}

function alsoOf(data: CanvasData, widgets: Widget[]): FrontPage["also"] {
  if (!widgets.length) return null;
  const ids = new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)));
  // A calculated Metric's warning reads its inputs, so they come along where the viewer sees them.
  for (const m of data.metrics.filter((x) => ids.has(x.id) && x.formula)) {
    for (const slug of formulaInputs(m.formula!)) {
      const input = data.metrics.find((x) => x.slug === slug);
      if (input) ids.add(input.id);
    }
  }
  const slugs = new Set(data.metrics.filter((m) => ids.has(m.id)).map((m) => m.slug));
  const sent = cut(data, ids, Object.fromEntries(Object.entries(data.series).filter(([slug]) => slugs.has(slug))));
  return {
    widgets,
    data: { ...sent, projections: pick(data.projections, ids), breakdowns: pick(data.breakdowns, ids), condensed: pick(data.condensed, ids), totalLists: pick(data.totalLists, ids) },
  };
}

/** The page for a dashboard the actor sees (Forbidden otherwise). `period` comes from a browser: one the dateline does
 * not offer shows the newest. */
export async function frontPage(actor: Actor, dashboardId: number, opts: { period?: unknown; rules?: EditionRules } = {}): Promise<FrontPage> {
  const rules = opts.rules ?? FRONT_PAGE_RULES;
  const asked = typeof opts.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(opts.period) ? opts.period : undefined;
  const worked: DashboardEdition = await dashboardEdition(actor, dashboardId, { period: asked, rules }).catch((e) => {
    if (asked && e instanceof Refused) return dashboardEdition(actor, dashboardId, { rules });
    throw e;
  });
  const { edition, data, widgets, unapproved } = worked;
  const byId = new Map(data.metrics.map((m) => [m.id, m]));
  const scored = [edition.lead, ...edition.stories, ...edition.briefs, ...edition.table].filter((e): e is ScoredEntry | UnscoredEntry => e !== null);

  // Source and Submitter of every value the page shows, asked as the Grid's popup asks: the core names only whom this
  // viewer may be told.
  const details = new Map<number, ObservationDetails | null>();
  for (let i = 0; i < scored.length; i += AT_A_TIME) {
    await Promise.all(scored.slice(i, i + AT_A_TIME).map(async (e) => {
      if (e.period) details.set(e.metric, await observationDetails(actor, byId.get(e.metric)!.slug, e.period));
    }));
  }

  const named = (id: number): FrontMetric => {
    const m = byId.get(id)!;
    return {
      metric: id,
      slug: m.slug,
      name: m.name,
      span: m.period,
      archived: Boolean(m.archived_at),
      openActions: data.openActions[id] ?? 0,
      warning: inputsProblem(m, data.metrics) ?? (data.series[m.slug]?.length ? null : targetProblem(m, data.metrics, data.targets)),
    };
  };
  const label = (period: string, m: Metric) => periodLabel(period, m.period, data.yearStart);
  // The approved values of a Metric from `history` periods before `period` up to it: what its charts draw.
  const upTo = (m: Metric, period: string): Point[] => {
    const from = shiftPeriod(period, m.period, -rules.history);
    const waiting = new Set(unapproved[m.id]);
    return (data.series[m.slug] ?? []).filter((p) => p.period >= from && p.period <= period && !waiting.has(p.period)).map((p) => ({ period: p.period, value: p.value }));
  };
  const valueOf = (m: Metric, period: string, held: boolean): FrontValue | null => {
    const point = data.series[m.slug]?.find((p) => p.period === period);
    if (!point) return null;
    const range = targetFor(m, period, data.targets[m.id]);
    const bounds = { target_min: range.min === null ? null : Number(range.min), target_max: range.max === null ? null : Number(range.max) };
    const status = targetStatus(bounds, point.value);
    const waits = held || Boolean(data.pending[m.id]?.includes(period));
    const from = details.get(m.id);
    return {
      period,
      periodLabel: label(period, m),
      text: formatValue(m, point.value, data.numberStyle),
      target: status ? targetText({ ...m, ...bounds, total: undefined }, data.numberStyle) : null,
      standing: status ? { good: status === "on", word: targetLabel(m.polarity, status) } : null,
      waiting: !waits ? null : data.soFar?.[m.id]?.includes(period) ? "soFar" : "unapproved",
      locked: !waits && Boolean(data.locked[m.id]?.includes(period)),
      sender: from?.submitter ?? null,
      source: from?.source ?? null,
    };
  };
  const say = (s: Parameters<typeof writeEnglish>[0]) => writeEnglish(s, data);
  const entry = (e: ScoredEntry | UnscoredEntry): FrontEntry => {
    const m = byId.get(e.metric)!;
    const held = e.score === null && e.notScored.reason === "notApproved";
    const base = { ...named(e.metric), value: e.period ? valueOf(m, e.period, held) : null, points: e.period ? upTo(m, e.period) : [] };
    if (e.score === null) {
      const why = e.notScored;
      const words = why.reason === "otherPeriod" ? SPAN_WORD[why.period].toLowerCase()
        : { notApproved: "not approved yet", tooLittleHistory: "too little history", noPreviousValue: "no value for the period before", archived: "archived" }[why.reason];
      return { ...base, headline: null, sentences: [], change: null, before: null, notScored: `Not scored: ${words}` };
    }
    const { value, previous } = e.score;
    const direction: Direction = value > previous ? "rose" : value < previous ? "fell" : "held";
    return {
      ...base,
      headline: e.headline ? say(e.headline) : null,
      sentences: e.sentences.map(say),
      change: { direction, text: direction === "held" ? "No change" : writeChange(m, changeOf(m, value, previous, rules.change), data) },
      before: { periodLabel: label(shiftPeriod(e.period, m.period, -1), m), text: formatValue(m, previous, data.numberStyle) },
      notScored: null,
    };
  };

  const lead = edition.lead ? entry(edition.lead) : null;
  const stories = edition.stories.map(entry);
  const briefs = edition.briefs.map(entry);
  const table = edition.table.map(entry);

  // Visibility: the core offers only what this viewer submits themselves.
  const offers = await recordingOffers(actor, edition.awaited.map((a) => a.metric));
  const people = new Map(data.people.map((p) => [p.id, p.name]));
  const awaited = edition.awaited.map((a: AwaitedEntry): FrontAwaited => ({
    ...named(a.metric),
    // Someone whose name the viewer is not given is left out rather than guessed at.
    asked: [...new Set(a.asked)].flatMap((id) => people.get(id) ?? []),
    calculated: Boolean(byId.get(a.metric)!.formula),
    offer: offers[a.metric] ?? null,
  }));

  // A quiet page shows every scored Metric small, in the dashboard's reading order.
  const order = widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings));
  const [first, ...rest] = edition.quiet;
  const quiet: FrontPage["quiet"] = edition.lead || !first ? null : {
    headline: say(first),
    sentences: rest.map(say),
    tiles: rules.quiet === "all-charts" ? [...stories, ...briefs, ...table].filter((e) => e.before).sort((a, b) => order.indexOf(a.metric) - order.indexOf(b.metric)) : [],
  };

  const charted = [...(lead ? [lead] : []), ...(rules.story.chart === "bars" ? stories : [])];
  const chartData = cut(data, new Set(charted.map((e) => e.metric)), Object.fromEntries(charted.map((e) => [e.slug, e.points])));
  const drawn = new Map(charted.map((e) => [e.metric, new Set(e.points.map((p) => p.period))]));
  chartData.targets = Object.fromEntries(Object.entries(chartData.targets).map(([id, points]) => [id, points.filter((p) => drawn.get(Number(id))?.has(p.period))]));
  chartData.locked = Object.fromEntries(Object.entries(chartData.locked ?? {}).map(([id, locks]) => [id, locks.filter((p) => drawn.get(Number(id))?.has(p))]));
  // Every value in these charts is approved.
  chartData.pending = {};
  chartData.soFar = {};

  const { period, span, periods } = edition;
  const at = period ? periods.indexOf(period) : -1;
  const step = (p: string) => ({ period: p, label: periodLabel(p, span!, data.yearStart) });
  const count = scored.length + awaited.length;
  const seen = new Set(byId.keys());

  // Visibility: a row goes out with its history only where the page draws it; a quiet page's tiles keep their own.
  const sent = (list: FrontEntry[], isDrawn: boolean) => (isDrawn ? list : list.map((e) => ({ ...e, points: [] })));

  return {
    label: period ? periodLabel(period, span!, data.yearStart) : null,
    cadence: `${span ? `${SPAN_WORD[span]}, ` : ""}${count} ${count === 1 ? "number" : "numbers"}`,
    older: at >= 0 && periods[at + 1] ? step(periods[at + 1]) : null,
    newer: at > 0 ? { label: step(periods[at - 1]).label, period: at === 1 ? null : periods[at - 1] } : null,
    banner: edition.banner,
    lead,
    stories: sent(stories, rules.story.chart !== "none"),
    briefs: sent(briefs, false),
    table: sent(table, rules.table.columns.includes("sparkline")),
    awaited,
    quiet,
    charts: { lead: rules.lead.chart, tally: rules.lead.tally, story: rules.story.chart, window: rules.history + 1, columns: rules.table.columns },
    chartData,
    also: alsoOf(data, widgets.filter((w) => besideEdition(w, seen) === "read")),
    layouts: widgets.filter((w) => besideEdition(w, seen) === "grid").map((w) => ({ id: w.id, title: w.title || "Free layout" })),
    empty: widgets.length === 0,
  };
}
