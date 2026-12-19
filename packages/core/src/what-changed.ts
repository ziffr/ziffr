// What changed for Metrics, the read for a person (GLOSSARY: What changed (Metrics), Heads-up; spec 0126). It starts from the Metrics the actor sees (visibleMetricIds, the
// same read as every widget) and from nothing else, so a Metric they may not see leaves no name, no count and no gap. The final values are read by the Heads-up code
// (singleLooks: only periods that are over and not waiting for Approval), so a move is judged on the same values; the ranking itself is pure (what-changed-rank.ts). A move a
// Heads-up already told this person (an open row of heads_up_told) is not told again as news: it is only counted.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { budgetedRank } from "./heads-ups";
import { listable } from "./hidden-filter";
import { rankMoves, windowStart, WHAT_CHANGED_PICK_MAX, type WhatChangedFacts } from "./what-changed-rank";
import { workspaceToday } from "./workspace-clock";
import type { Point, WidgetSettings } from "./types";

/** What changed for this actor: `metricSource: "all"` reads every Metric they may see when it is called; otherwise `metricIds` are the Metrics chosen, and any the actor may not see is
 * dropped as if it did not exist. Ids and the window come from a browser: whole numbers, at most WHAT_CHANGED_PICK_MAX, a known window word and a real date. */
export async function whatChanged(actor: Actor, pick: { metricIds?: unknown; metricSource?: unknown; changeWindow?: unknown; changeSince?: unknown }, now?: Date): Promise<WhatChangedFacts> {
  const all = pick.metricSource === "all";
  const chosen = Array.isArray(pick.metricIds) ? pick.metricIds : [];
  if (chosen.length > WHAT_CHANGED_PICK_MAX || !chosen.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Forbidden(`Ask for at most ${WHAT_CHANGED_PICK_MAX} Metrics by id.`);
  const ws = actor.workspaceId;
  // Lazy imports, as the Goals readers do: access.ts imports the loaders, which import much.
  const [{ getMetrics }, { visibleMetricIds }] = await Promise.all([import("./workspace-data"), import("./access")]);
  const metrics = await getMetrics(ws);
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  const only = new Set<number>(chosen as number[]);
  const usable = metrics.filter((m) => visible.has(m.id) && !m.archived_at && !m.inputs_withheld && m.kind !== "rating" && (all || only.has(m.id)));
  // "All" leaves out Metrics hidden from lists, as the Goals widgets do; a chosen one does not.
  const seen = (all ? listable(usable) : usable).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.id - b.id);
  const today = await workspaceToday(ws, now);
  const from = windowStart({ changeWindow: ["week", "month", "since"].includes(pick.changeWindow as string) ? (pick.changeWindow as WidgetSettings["changeWindow"]) : "week", changeSince: typeof pick.changeSince === "string" ? pick.changeSince : undefined }, today); // windowStart ignores a day that is not real, before 2000 or after today
  const told = await toldNews(ws, actor.personId, seen.map((m) => m.id));
  // Only the small finished answer is kept by the budget, keyed on the window and on what was told; over the person's own budget with nothing kept, it is said plainly (busy), never a failure.
  const facts = seen.length
    ? await budgetedRank(actor, metrics, seen, visible, today, `${from}|${[...told].sort().join(",")}`, (looks) => rankMoves(seen, new Map<number, Point[]>(looks.map((l) => [l.metric.id, l.points])), { from, told }))
    : rankMoves([], new Map(), { from });
  return facts ?? { rows: [], more: 0, steady: 0, told: 0, young: 0, busy: true };
}

/** The Metrics of `ids` that a Heads-up about one value (unusual for the season, a change of direction) told this person and that still stands. */
async function toldNews(ws: string, person: string, ids: number[]): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const keys = ids.flatMap((id) => [`unusual-for-season:${id}`, `direction-change:${id}`]);
  const { data } = await db().from("heads_up_told").select("key").eq("workspace_id", ws).eq("person_id", person).is("ended_at", null).in("key", keys);
  return new Set((data ?? []).map((r: { key: string }) => Number(r.key.split(":")[1])));
}
