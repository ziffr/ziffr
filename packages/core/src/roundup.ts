// The Round-up (GLOSSARY: Round-up, Ask Ziffr; spec 0119): what a chat app draws when a person asks "how are we doing?". It returns
// DATA, never text for one app: what moved, what is missing, what is unusual, Heads-ups, Takeaways and links, each cut to a fixed
// number with "and N more". It is made as the asker and from what they may see, and from nothing else: a Metric they may not see
// is not named, not counted and not the cause of any line, a Hidden Metric stays out as it does in every list, and nothing is run
// fresh (no analysis, no model), so it is fast and free.
import type { Actor } from "./actor";
import { allSeriesFor, visibleDashboards, visibleMetricIds } from "./access";
import { attainment, attainmentShown, targetFor } from "./compare";
import { db } from "./db";
import { latestOfEach } from "./display-periods";
import { changePct, difference } from "./exact";
import { yearStartOf } from "./fiscal-year";
import { listable } from "./hidden-filter";
import { myHeadsUps } from "./heads-up-state";
import type { NumberStyle } from "./number-style";
import { changesInPoints, formatChange, formatPoints, formatValue } from "./format";
import { periodStart, shiftPeriod, periodEnd, type YearStart } from "./periods";
import { readKept, recipeMetricIds, recipeName, readRecipe } from "./pinned-analysis";
import { openRows } from "./sealed-columns";
import type { Metric, WorkflowConfig } from "./types";
import { attainmentMethodOf, numberStyleOf } from "./workspace-settings";
import { workspaceToday } from "./workspace-clock";
import { openWorkflowRows } from "./workflow-rows";
import { unusualReasons } from "./workflow-rules";

/** How many of each part a Round-up holds; the rest is only counted ("and N more"). */
export const ROUNDUP_CUT = { moved: 5, missing: 3, unusual: 3, headsUps: 3, takeaways: 2 } as const;

/** The windows a person may narrow a Round-up to: values whose period ended in the last 7 or 31 days. */
export type RoundupWindow = "week" | "month";

/** A Metric as a Round-up names it: its name and the path of its page. */
export type RoundupMetric = { name: string; slug: string; path: string };

/** One Metric that moved: its latest value, the change against its own period before, Attainment and whether the move is the good way. */
export type RoundupMoved = RoundupMetric & {
  /** The latest period's first day. */
  period: string;
  value: number;
  /** The value written in the Workspace's Number Style with the Metric's unit. */
  valueText: string;
  /** The value of the period before the latest one, or null (then nothing moved can be said). */
  previous: number | null;
  /** The change in per cent against `previous`, exact on the values' text; null where there is none to say (from 0, or a
   * percentage, whose change is in points). `changeText` is the change as written, in per cent or in points. */
  changePct: number | null;
  changeText: string | null;
  direction: "up" | "down" | "same";
  /** By the Metric's Polarity: "good" and "wrong" for higher or lower is better, "neither" where it has a Target Range. */
  way: "good" | "wrong" | "neither";
  /** Attainment in per cent where the Metric has a Target and it has a percentage; null otherwise. */
  attainment: number | null;
};

/** One Metric whose latest period has no value yet; never who owes it. */
export type RoundupMissing = RoundupMetric & { period: string };

/** One value outside what is usual for its Metric, with the reasons in words. */
export type RoundupUnusual = RoundupMetric & { period: string; value: number; valueText: string; reasons: string[] };

/** A Heads-up the person is shown, in Ziffr's own sentence. */
export type RoundupHeadsUp = { kind: string; sentence: string | null; strengthText: string | null; footer: string | null; metrics: RoundupMetric[] };

/** A saved Takeaway the person may see: its sentence, strength word and footer line, and when it was saved. */
export type RoundupTakeaway = { question: string; on: string; sentence: string | null; strengthText: string | null; footer: string | null; metrics: RoundupMetric[] };

/** A part of a Round-up: the first few items and how many more the person may see. */
export type RoundupPart<T> = { items: T[]; more: number };

/** The Round-up as data. `workspace` names the Workspace only where the person has more than one. */
export type Roundup = {
  workspace: string | null;
  window: RoundupWindow | null;
  moved: RoundupPart<RoundupMoved>;
  /** `count` is every visible Metric still missing a value; `items` names at most three. */
  missing: RoundupPart<RoundupMissing> & { count: number };
  unusual: RoundupPart<RoundupUnusual>;
  headsUps: RoundupPart<RoundupHeadsUp>;
  takeaways: RoundupPart<RoundupTakeaway>;
  links: { front: string };
};

const SAVED_TAKEAWAYS_FROM = 200;
const windowDays: Record<RoundupWindow, number> = { week: 7, month: 31 };
const part = <T>(all: T[], cut: number): RoundupPart<T> => ({ items: all.slice(0, cut), more: Math.max(0, all.length - cut) });
const named = (m: Pick<Metric, "name" | "slug">): RoundupMetric => ({ name: m.name, slug: m.slug, path: `/metrics/${m.slug}` });

/** The Round-up for this person: only Metrics they may see and that are not hidden, built from the same loaders the screens use. `window` narrows what counts as moved. */
export async function roundupFor(actor: Actor, window?: RoundupWindow): Promise<Roundup> {
  const ws = actor.workspaceId;
  const win = window === "week" || window === "month" ? window : null;
  const [{ metrics, series, targets }, yearStart, style, method, today, seenWs] = await Promise.all([
    allSeriesFor(actor, { points: 40 }),
    yearStartOf(ws),
    numberStyleOf(ws),
    attainmentMethodOf(ws),
    workspaceToday(ws),
    db().from("memberships").select("workspace_id").eq("user_id", actor.personId),
  ]);
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  // The one rule every list uses: only what the person sees, in use, and not hidden from lists.
  const own = listable(metrics.filter((m) => seen.has(m.id) && !m.archived_at));
  const ids = new Set(own.map((m) => m.id));

  const moved: RoundupMoved[] = [];
  // How big each move is, for the order: per cent, or points for a percentage; from 0 (no per cent) the largest.
  const size = new Map<RoundupMoved, number>();
  const unusualRows: { m: Metric; period: string; value: number; previous?: number; previousPeriod?: string }[] = [];
  const missing: RoundupMissing[] = [];
  // The last period that is over: a value for it should be in. The current one is still open.
  for (const m of own) {
    const points = latestOfEach(series[m.slug] ?? []);
    const last = points.at(-1);
    const due = shiftPeriod(periodStart(today, m.period, yearStart), m.period, -1);
    // A calculated Metric is asked of nobody, and one with no value at all has not started.
    if (last && last.period < due && !m.formula && !m.total) missing.push({ ...named(m), period: due });
    // A Rating's Steps are labels, not amounts: it has no change, Attainment or unusual value (spec 0122).
    if (!last || m.kind === "rating") continue;
    const before = points.find((p) => p.period === shiftPeriod(last.period, m.period, -1));
    const inWindow = !win || periodEnd(last.period, m.period) >= shiftPeriod(today, "day", -windowDays[win]);
    if (before) unusualRows.push({ m, period: last.period, value: last.value, previous: before.value, previousPeriod: before.period });
    else unusualRows.push({ m, period: last.period, value: last.value });
    if (!before || !inWindow) continue;
    const abs = difference(last.value, before.value);
    if (abs === 0) continue;
    const inPoints = changesInPoints(m);
    const pct = inPoints ? null : changePct(last.value, before.value);
    const aim = targetFor(m, last.period, targets[m.id]);
    const a = attainment(m, last.value, aim, method);
    // Higher or lower is better says which way is good; with a Target Range there is no better direction.
    const way = m.polarity === "target" ? "neither" : (abs > 0) === (m.polarity === "higher") ? "good" : "wrong";
    const row: RoundupMoved = {
      ...named(m), period: last.period, value: last.value, valueText: formatValue(m, last.value, style), previous: before.value, changePct: pct,
      changeText: inPoints ? formatPoints(abs, m.decimals, style) : pct === null ? null : formatChange(pct, style), direction: abs > 0 ? "up" : "down", way, attainment: a !== null && attainmentShown(a) ? a : null,
    };
    moved.push(row);
    size.set(row, inPoints ? Math.abs(abs) : pct === null ? Infinity : Math.abs(pct));
  }
  moved.sort((x, y) => size.get(y)! - size.get(x)! || x.name.localeCompare(y.name));
  missing.sort((x, y) => x.name.localeCompare(y.name));

  const unusual = await unusualOf(ws, unusualRows, { yearStart, style, targets });
  const [headsUps, takeaways, workspaceNamed] = await Promise.all([headsUpsOf(actor, ids, own), takeawaysOf(actor, ids, own), nameWhenMany(ws, (seenWs.data ?? []).length)]);
  return {
    workspace: workspaceNamed,
    window: win,
    moved: part(moved, ROUNDUP_CUT.moved),
    missing: { ...part(missing, ROUNDUP_CUT.missing), count: missing.length },
    unusual: part(unusual, ROUNDUP_CUT.unusual),
    headsUps: part(headsUps, ROUNDUP_CUT.headsUps),
    takeaways: part(takeaways, ROUNDUP_CUT.takeaways),
    links: { front: "/" },
  };
}

// The Workspace's name when the person belongs to more than one.
async function nameWhenMany(ws: string, memberships: number): Promise<string | null> {
  if (memberships < 2) return null;
  const { data } = await db().from("workspaces").select("name").eq("id", ws).maybeSingle();
  return data?.name ? String(data.name) : null;
}

// The values the Metric's Workflow check calls unusual. A Metric with no Workflow, or one with no check step, has none; read for
// Metrics the person sees only, so the answer holds nothing else.
async function unusualOf(ws: string, rows: { m: Metric; period: string; value: number; previous?: number; previousPeriod?: string }[], ctx: { yearStart: YearStart; style: NumberStyle; targets: Record<number, { period: string; value: number }[]> }): Promise<RoundupUnusual[]> {
  if (!rows.length) return [];
  const { data: links } = await db().from("metrics").select("id, workflow_id").eq("workspace_id", ws).in("id", rows.map((r) => r.m.id));
  const wfOf = new Map((links ?? []).filter((l) => l.workflow_id !== null).map((l) => [Number(l.id), Number(l.workflow_id)]));
  const flowIds = [...new Set(wfOf.values())];
  if (!flowIds.length) return [];
  const { data: flows } = await db().from("workflows").select("id, config").eq("workspace_id", ws).in("id", flowIds);
  const configs = new Map((await openWorkflowRows(ws, flows ?? [])).map((f) => [Number(f.id), f.config as WorkflowConfig]));
  const out: RoundupUnusual[] = [];
  for (const r of rows) {
    const step = configs.get(wfOf.get(r.m.id) ?? -1)?.steps?.find((s) => s.type === "check");
    if (!step || step.type !== "check") continue;
    const aim = targetFor(r.m, r.period, ctx.targets[r.m.id] as never);
    const reasons = unusualReasons(r.m, r.value, r.previous, r.previousPeriod, step, ctx.yearStart, ctx.style, aim);
    if (reasons.length) out.push({ ...named(r.m), period: r.period, value: r.value, valueText: formatValue(r.m, r.value, ctx.style), reasons });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// The Heads-ups the person is shown, with every Metric of one in their listable set (a Hidden Metric is in no list).
async function headsUpsOf(actor: Actor, ids: ReadonlySet<number>, own: Metric[]): Promise<RoundupHeadsUp[]> {
  const shown = await myHeadsUps(actor);
  const by = new Map(own.map((m) => [m.id, m]));
  return shown.items
    .filter((h) => h.metrics.every((id) => ids.has(id)))
    .map((h) => ({ kind: h.kind, sentence: h.takeaway.sentence, strengthText: h.takeaway.strengthText, footer: h.takeaway.footer, metrics: h.metrics.map((id) => named(by.get(id)!)) }));
}

// The saved results the person themselves kept on a Pinned Analysis of a Dashboard they may open (spec 0116): never run again, and only
// where every Metric it names is still one they see. Nobody else's saved result is read.
async function takeawaysOf(actor: Actor, ids: ReadonlySet<number>, own: Metric[]): Promise<RoundupTakeaway[]> {
  const ws = actor.workspaceId;
  const boards = (await visibleDashboards(ws, actor.personId)).map((d) => d.id);
  if (!boards.length) return [];
  const { data } = await db().from("widgets").select("id, dashboard_id, metric_ids, settings").eq("workspace_id", ws).in("dashboard_id", boards).not("settings->analysis", "is", null).limit(SAVED_TAKEAWAYS_FROM);
  const by = new Map(own.map((m) => [m.id, m]));
  const out: RoundupTakeaway[] = [];
  for (const w of await openRows("widgets", ws, data)) {
    const raw = (w.settings as { analysis?: unknown } | null)?.analysis;
    const kept = readKept(raw);
    const recipe = readRecipe(raw);
    if (!kept || !recipe || kept.by !== actor.personId) continue;
    const need = recipeMetricIds(recipe);
    if (!need.length || !need.every((id) => ids.has(id))) continue;
    out.push({ question: recipeName(recipe), on: kept.on, sentence: kept.takeaway.sentence, strengthText: kept.takeaway.strengthText, footer: kept.takeaway.footer, metrics: need.map((id) => named(by.get(id)!)) });
  }
  return out.sort((a, b) => b.on.localeCompare(a.on) || a.question.localeCompare(b.question));
}
