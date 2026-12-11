// The page of an Offered Metric (GLOSSARY: Offered Metric, Offer, Accepts Offers; spec 0100 ticket 12, spec 0088 "a page, read-only"):
// what `/metrics/offered/<id>` shows a member of the Workspace the Metric was offered to, and nothing else.
//
// ONE function, the acting person first. It reads through `readOfferedMetrics` as audience `member` (live Offer to this Workspace, target
// accepting, source of the same Organisation, someone standing behind the Offer, final values only), so nothing here can read more than a
// Dashboard tile can. On top it refuses what is not a person for themselves: a Guest, an Access Key and a key's creator (`viaKey`).
// Every refusal, and every read error, is the same `null`: an unknown id, another Workspace's Metric, a withdrawn Offer and a switched-off
// feature cannot be told apart, so a member learns nothing about Offers that are not theirs. The Offer's end is shown on the Dashboard tiles
// ("No longer available"); the page itself is then simply "not available", as for a deleted Metric (spec 0100 decision 2).
//
// What leaves: words and how to write the numbers, the Target as carried, the Owner's name, the source's name, the final series cut to its
// latest OFFERED_PAGE_CAP values, and counts of THIS Workspace's own use. No Correction, Thread, Value Note, Finding, Workflow, Submitter,
// formula, input, slug or source Workspace id.
import type { Actor } from "./actor";
import { offersAreOn } from "./accepts-offers";
import { visibleDashboards, visibleDecks } from "./access";
import { db } from "./db";
import { describedDeck, describedMetricIds } from "./deck-form";
import { offeredOnMyCanvas } from "./offered-canvas";
import { readOfferedMetrics } from "./offered-metrics";
import type { Format, Metric, Period, Point, Polarity, UnitPosition } from "./types";
import { widgetMetricIds } from "./widget-metrics";

/** Most values of the series one page carries; when the history is longer the page says so. */
export const OFFERED_PAGE_CAP = 1000;

/** How many Dashboards and Decks of the reader's own Workspace use this Offered Metric, and whether it is on their Analyze canvas: counts of what the person may open, never names. */
export type OfferedUse = { dashboards: number; decks: number; onCanvas: boolean };

/** One Offered Metric as its page needs it. */
export type OfferedMetricPage = {
  /** The Metric's id in its source, the key every offered screen uses. */
  id: number;
  name: string;
  unit: string;
  unit_position: UnitPosition;
  format: Format;
  decimals: number;
  period: Period;
  polarity: Polarity;
  target_min: number | null;
  target_max: number | null;
  /** The source's Allowed range, read-only; only when it has one. */
  allowed_min?: number | null;
  allowed_max?: number | null;
  source_workspace_name: string;
  owner_name: string | null;
  /** Final values, oldest first, at most OFFERED_PAGE_CAP of the latest. */
  series: Point[];
  /** How many older values are not carried (0 when the whole history is). */
  cut: number;
  use: OfferedUse;
};

/** The Offered Metric of this id for its page, or null: one answer for every refusal and every failed read. Never throws for a bad id. */
export async function offeredMetricPage(actor: Actor, id: unknown): Promise<OfferedMetricPage | null> {
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) return null;
  // A person for themselves: not a key, not its creator, not a Guest (a Stand-in who is only a Guest reads nothing offered).
  if (actor.key !== undefined || actor.viaKey !== undefined || actor.role === "guest") return null;
  try {
    if (!(await offersAreOn())) return null;
    const read = (await readOfferedMetrics(actor, [id], "member"))[id];
    if (!read) return null;
    const cut = Math.max(0, read.series.length - OFFERED_PAGE_CAP);
    return {
      id: read.id, name: read.name, unit: read.unit, unit_position: read.unit_position, format: read.format, decimals: read.decimals, period: read.period,
      polarity: read.polarity, target_min: read.target_min, target_max: read.target_max, ...(read.allowed_min !== undefined ? { allowed_min: read.allowed_min, allowed_max: read.allowed_max ?? null } : {}), source_workspace_name: read.source_workspace_name, owner_name: read.owner_name,
      series: read.series.slice(cut), cut, use: await useOf(actor, id),
    };
  } catch {
    console.error("Offered Metric page: the read failed");
    return null;
  }
}

/** The page's Metric-shaped record for the shared chart and number writers: display fields only, no slug of any kind. */
export function pageMetric(p: OfferedMetricPage): Metric {
  return {
    id: p.id, slug: "", owner_id: "", formula: null, from_catalog_id: null, created_at: "",
    name: p.name, description: "", aggregation: "none", unit: p.unit, unit_position: p.unit_position, format: p.format, decimals: p.decimals,
    period: p.period, submission_rule: "overwrite", polarity: p.polarity, target_min: p.target_min, target_max: p.target_max, sources: [], attainment_method: null,
    ...(p.allowed_min !== undefined ? { allowed_min: p.allowed_min, allowed_max: p.allowed_max ?? null } : {}),
  };
}

/** Counts in the reader's own Workspace, over what they may open (a Dashboard or Deck they cannot see is not counted). A failed read of the lists gives 0 (an undercount of the person's own Workspace, never a leak). */
async function useOf(actor: Actor, id: number): Promise<OfferedUse> {
  const [boards, decks, canvas] = await Promise.all([visibleDashboards(actor.workspaceId, actor.personId), visibleDecks(actor.workspaceId, actor.personId), offeredOnMyCanvas(actor, [id])]);
  let dashboards = 0;
  if (boards.length) {
    const { data, error } = await db().from("widgets").select("dashboard_id, metric_ids, settings").eq("workspace_id", actor.workspaceId).in("dashboard_id", boards.map((b) => b.id));
    if (error) throw new Error("read failed");
    const on = new Set<number>();
    for (const w of data ?? []) if (widgetMetricIds((w.metric_ids ?? []) as number[], w.settings ?? undefined).includes(id)) on.add(w.dashboard_id as number);
    dashboards = on.size;
  }
  let made = 0;
  if (decks.length) {
    const { data, error } = await db().from("decks").select("document, made").eq("workspace_id", actor.workspaceId).eq("made", true).in("id", decks.map((d) => d.id));
    if (error) throw new Error("read failed");
    for (const d of data ?? []) {
      const description = describedDeck(d.document, d.made);
      if (description && describedMetricIds(description).includes(id)) made += 1;
    }
  }
  return { dashboards, decks: made, onCanvas: canvas.has(id) };
}
