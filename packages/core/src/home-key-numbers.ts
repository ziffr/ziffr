// Home's "Key numbers" (spec 0080, ticket #1673; GLOSSARY: Home, Metric Owner, Target Range, Share, Group): a few Metrics
// with their latest value, status against the target, change and trend line. They are the Metrics the person pinned
// (GLOSSARY: Pinned Metric); without a pin, the ones they are Metric Owner of, or, for someone who owns none, the most
// recently updated ones they may see. Security: every Metric comes
// out of `allSeriesFor` (Totals worked out for this reader) and is kept only when `visibleMetricIds` lets this person see
// it (Share, Group, Token, Stand-in, Guest rules as the Metrics list), so a Metric they may not see never shows by name,
// value, status or count; no count of Metrics is returned at all. Only what Home draws leaves here: no Metric id, owner id,
// description or setting beyond the unit and target fields the chip needs. Nothing comes from the browser.
import { allSeriesFor, visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { yearStartOf } from "./fiscal-year";
import { formatValue } from "./format";
import { isArchived } from "./metric-row";
import type { NumberStyle } from "./number-style";
import { periodLabel } from "./periods";
import { storedMetricPins } from "./pinned-metrics";
import { targetInEffect } from "./target-in-effect";
import { noValuesWords } from "./total-rules";
import type { Metric, Point } from "./types";
import { workspaceToday } from "./workspace-clock";
import { getSeriesValues } from "./workspace-data";
import { numberStyleOf } from "./workspace-settings";

/** The most Metrics Home shows. */
const KEY_NUMBERS_MOST = 6;
/** How many recent values a trend line draws. */
const TREND_POINTS = 12;
/** How many of the newest recorded values are looked at to tell which Metrics were updated last. */
const RECENT_WINDOW = 1000;

/** One row: only what the row draws. */
export type KeyNumber = {
  name: string;
  /** The Metric's address, which the row links to. */
  slug: string;
  decimals: Metric["decimals"];
  unit: Metric["unit"];
  unit_position: Metric["unit_position"];
  polarity: Metric["polarity"];
  /** The Target Range in effect for the latest value's period (the status chip reads these). */
  target_min: number | null;
  target_max: number | null;
  targetWords: string;
  /** The latest value, null before the first one. */
  value: number | null;
  /** The latest value written as the Workspace writes numbers, or a dash. */
  valueWords: string;
  /** The period of the latest value in a few words, or why there is none. */
  periodWords: string;
  /** The period before the latest, which the change is measured against; null when there is none. */
  previousWords: string | null;
  /** Relative change against the period before, null when there is none to compare. */
  change: number | null;
  /** The last values, oldest first. */
  trend: Point[];
};

/** Home's Key numbers: "pinned" are the person's pins, "mine" are Metrics the person owns, "recent" the most recently updated ones they may see. */
export type KeyNumbers = { heading: "pinned" | "mine" | "recent"; rows: KeyNumber[]; numberStyle: NumberStyle };

/** The Metrics ordered by when a value was last recorded, newest first; those not seen in the newest values come last, by name. */
async function byRecency(ws: string, metrics: Metric[]): Promise<Metric[]> {
  if (!metrics.length) return [];
  const { data } = await db().from("observations").select("metric_id, created_at").eq("workspace_id", ws).in("metric_id", metrics.map((m) => m.id)).order("created_at", { ascending: false }).limit(RECENT_WINDOW);
  const last = new Map<number, string>();
  for (const o of data ?? []) if (!last.has(o.metric_id as number)) last.set(o.metric_id as number, String(o.created_at));
  return [...metrics].sort((a, b) => (last.get(b.id) ?? "").localeCompare(last.get(a.id) ?? "") || a.name.localeCompare(b.name));
}

/** The person's Key numbers: their pinned Metrics in pin order; else up to six Metrics in use that they own and may see,
 * newest update first; else the six most recently updated Metrics they may see. A Feed Key is nobody and has none. */
export async function keyNumbers(actor: Actor): Promise<KeyNumbers> {
  if ((actor as { feed?: boolean }).feed || typeof actor.personId !== "string") throw new Forbidden();
  const ws = actor.workspaceId;
  const [{ metrics, series, targets: aimed }, yearStart, numberStyle, today] = await Promise.all([allSeriesFor(actor, { points: 30 }), yearStartOf(ws), numberStyleOf(ws), workspaceToday(ws)]);
  const seen = await visibleMetricIds(ws, actor.personId, metrics);
  // A Rating's Steps are no figure to draw as a number with a line, so a Rating is no key number.
  const usable = metrics.filter((m) => seen.has(m.id) && !isArchived(m) && m.kind !== "rating");
  // Pins are filtered through the same sight as everything else here, so a Metric no longer shared drops out. A Guest
  // or key without pins reads an empty list.
  const byId = new Map(usable.map((m) => [m.id, m]));
  const pins = actor.key ? [] : (await storedMetricPins(actor)).flatMap((id) => byId.get(id) ?? []);
  const mine = usable.filter((m) => m.owner_id === actor.personId);
  const chosen = pins.length ? pins.slice(0, KEY_NUMBERS_MOST) : (await byRecency(ws, mine.length ? mine : usable)).slice(0, KEY_NUMBERS_MOST);
  // Read only for the Metrics that are shown.
  const own = chosen.length ? (await getSeriesValues(ws, chosen.map((m) => m.id))).targets : {};
  const rows = chosen.map((m): KeyNumber => {
    const pts = series[m.slug] ?? [];
    const last = pts.at(-1);
    const prev = pts.at(-2);
    const target = targetInEffect(m, { latest: last?.period, today, yearStart }, (m.total?.targets === "parts" ? aimed : own)[m.id], numberStyle);
    return {
      name: m.name, slug: m.slug, decimals: m.decimals, unit: m.unit, unit_position: m.unit_position, polarity: m.polarity,
      target_min: target.min, target_max: target.max, targetWords: target.words,
      value: last ? last.value : null,
      valueWords: last ? formatValue(m, last.value, numberStyle) : "–",
      periodWords: last ? periodLabel(last.period, m.period, yearStart, true) : noValuesWords(m),
      previousWords: prev ? periodLabel(prev.period, m.period, yearStart, true) : null,
      change: last && prev && prev.value ? (last.value - prev.value) / Math.abs(prev.value) : null,
      trend: pts.slice(-TREND_POINTS),
    };
  });
  return { heading: pins.length ? "pinned" : mine.length ? "mine" : "recent", rows, numberStyle };
}
