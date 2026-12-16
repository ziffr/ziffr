// Hidden Metrics (GLOSSARY: Hidden Metric; spec 0119, ticket 1). The switch "Hide from lists" leaves a Metric out of every
// list and picker while it keeps taking values, keeps its Workflow and history and can be an input of a Derived Metric.
// It is a display setting, never a permission: it changes nothing about who sees the Metric (AGENTS.md rule 3), which is
// why it cannot be switched on while the Metric is shared, drawn on a dashboard or deck, or offered.
import { db } from "./db";
import { openOne } from "./sealed-columns";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { recordVersion } from "./versions";
import { visibleMetricIds } from "./access";
import { allRows, getMetrics, mustRead } from "./workspace-data";
import { allDeckMetricIds } from "./visibility";
import { widgetMetricIds } from "./widget-metrics";
import { refuseSeededOne } from "./demo-visitor-metrics";

/** Thrown when the switch cannot be turned on; its message names what is in the way, in words for people. */
export class HideRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HideRefused";
  }
}

/** Whether a Metric is hidden from lists: pure, so browser code may use it too. */
export const isHidden = (m: { hidden_from_lists?: boolean | null }): boolean => Boolean(m.hidden_from_lists);

/** The ONE filter every list of Metrics calls (main list, Search, `find`, pickers, API and MCP lists, Heads-ups, Offer
 * picker), so no surface forgets the switch. Lists that show hidden Metrics to the people who set it separate them first. */
export function listable<T extends { hidden_from_lists?: boolean | null }>(metrics: readonly T[]): T[] {
  return metrics.filter((m) => !isHidden(m));
}

/** What stands in the way of hiding this Metric, as plain phrases (empty when nothing does). Counts and kinds only: it
 * never names a dashboard, deck or person the actor may not see. */
async function inTheWay(ws: string, metricId: number): Promise<string[]> {
  // Widgets and decks are read whole (paged, strictly) and tested in code: a Metric can be named only in a widget's settings
  // (story panel, pinned analysis, free layout) or a deck's document, which a SQL filter on `metric_ids` would miss.
  const strict = "The Metric could not be checked. Try again in a moment.";
  const [shares, offers, widgets, decks] = await Promise.all([
    db().from("shares").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("object_type", "metric").eq("object_id", metricId),
    db().from("offers").select("id", { count: "exact", head: true }).eq("source_workspace_id", ws).eq("metric_id", metricId).is("withdrawn_at", null),
    allRows<{ metric_ids: number[]; settings: Parameters<typeof widgetMetricIds>[1] }>((from, to) => mustRead(db().from("widgets").select("metric_ids, settings").eq("workspace_id", ws).not("dashboard_id", "is", null).order("id").range(from, to), strict)),
    allRows<{ document: unknown; made: unknown }>((from, to) => mustRead(db().from("decks").select("document, made").eq("workspace_id", ws).order("id").range(from, to), strict)),
  ]);
  for (const r of [shares, offers]) if (r.error) throw new Error(strict);
  const onBoards = widgets.filter((w) => widgetMetricIds(w.metric_ids, w.settings).includes(metricId)).length;
  const onDecks = decks.filter((d) => allDeckMetricIds(d.document, d.made).includes(metricId)).length;
  const out: string[] = [];
  if (shares.count) out.push("it is shared with other people or Groups: stop sharing it first");
  if (onBoards) out.push("it is drawn on a dashboard: take it off the dashboards first");
  if (onDecks) out.push("it is on a deck: take it off the decks first");
  if (offers.count) out.push("it is offered to another Workspace: withdraw the offer first");
  return out;
}

/** Switches "Hide from lists" on or off for a Metric, atomic or Derived alike. Only the Metric Owner and the Workspace
 * Owners may, and only for a Metric they see; everyone else is refused like for a missing one. Switching on is refused
 * while the Metric is shared, drawn on a dashboard or deck, or offered (HideRefused names each); switching off always
 * works. Returns whether anything changed. `origin.accessKeyId` names the key a program did it with. */
export async function setMetricHidden(actor: Actor, metricId: number, on: boolean, origin: { accessKeyId?: number } = {}): Promise<{ changed: boolean }> {
  if (actor.key || !Number.isInteger(metricId) || typeof on !== "boolean") throw new Forbidden();
  const m = await openOne("metrics", actor.workspaceId, (await db().from("metrics").select("id, name, owner_id, hidden_from_lists").eq("id", metricId).eq("workspace_id", actor.workspaceId).maybeSingle()).data);
  if (!m || !(await visibleMetricIds(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId))).has(m.id)) throw new Forbidden();
  // The Metric Owner (never a Guest) and the Workspace Owners; an Admin or Member who does not own it is refused.
  if (!(actor.role === "owner" || (actor.role !== "guest" && m.owner_id === actor.personId))) throw new Forbidden("Only the Metric's owner and the Workspace Owners hide a Metric from lists.");
  await refuseSeededOne(actor, "metrics", m.id);
  if (Boolean(m.hidden_from_lists) === on) return { changed: false };
  if (on) {
    const why = await inTheWay(actor.workspaceId, m.id);
    if (why.length) throw new HideRefused(`This Metric cannot be hidden yet: ${why.join("; ")}.`);
  }
  // Only while the switch still has the other value, so two presses at once change (and record) it once.
  const { data, error } = await db().from("metrics").update({ hidden_from_lists: on })
    .eq("id", m.id).eq("workspace_id", actor.workspaceId).eq("hidden_from_lists", !on).select("id");
  if (error) throw new Error("The Metric could not be changed. Try again in a moment.");
  if (!data?.length) return { changed: false };
  await recordVersion("metric", m.id, actor.personId, { message: on ? "Hidden from lists" : "Shown in lists again", always: true });
  await audit(actor, { kind: on ? "metric.hidden" : "metric.unhidden", object: { type: "metric", id: m.id, name: m.name }, accessKeyId: Number.isInteger(origin.accessKeyId) ? origin.accessKeyId : null });
  return { changed: true };
}
