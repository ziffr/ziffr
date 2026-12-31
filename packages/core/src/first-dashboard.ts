// The last chapter of First Steps (spec 0151; GLOSSARY: First Steps, Dashboard, Widget): a first Dashboard of one's own,
// with the person's numbers drawn the way they pick. Only Metrics they own or send, and see, are ever on it. A few past
// values can be added here first, so the Widgets have a history to draw.
import { visibleToActor } from "./access";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { recordPastedValues } from "./paste-values";
import { recordingOffer } from "./record-own-value";
import { setGuidePerson } from "./setup-guide";
import { getMetrics } from "./workspace-data";
import { DEMO_WORKSPACE_ID } from "./team";

/** The ways of showing a number that are offered first; each is a Widget type of its own. */
export const FIRST_LOOKS = ["big-number", "line", "bars"] as const;
/** One of the offered looks. */
export type FirstLook = (typeof FIRST_LOOKS)[number];

const MOST = 6;

/** The person's own numbers, those they own or send and may see, oldest first and at most six. */
export async function firstDashboardMetrics(actor: Actor): Promise<number[]> {
  if (actor.key) throw new Forbidden();
  const [owned, sent] = await Promise.all([
    db().from("metrics").select("id").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).is("archived_at", null).is("hierarchy_item_id", null),
    db().from("tokens").select("metric_id, metrics!inner(archived_at)").eq("workspace_id", actor.workspaceId).eq("submitter_id", actor.personId).is("stands_in_for", null).is("metrics.archived_at", null),
  ]);
  if (owned.error || sent.error) throw new Error("Your numbers could not be read.");
  const ids = [...new Set([...owned.data.map((m) => Number(m.id)), ...sent.data.map((t) => Number(t.metric_id))])].sort((a, b) => a - b);
  const seen = await visibleToActor(actor, (await getMetrics(actor.workspaceId)).filter((m) => ids.includes(m.id)));
  return ids.filter((id) => seen.has(id)).slice(0, MOST);
}

/** Makes the first Dashboard with the person's numbers drawn as `look`, and notes that First Steps are done. Gives the
 * Dashboard's id. Refused for those who may not create, in the demo, through a key, and where there is no number yet. */
export async function createFirstDashboard(actor: Actor, look: unknown): Promise<number> {
  if (actor.key || actor.workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden();
  assertCan(actor, "create");
  const template = FIRST_LOOKS.find((l) => l === look);
  if (!template) throw new Forbidden("Pick how the number is shown.");
  const metrics = await firstDashboardMetrics(actor);
  if (!metrics.length) throw new Error("Add a number first.");
  const ws = await db().from("workspaces").select("name").eq("id", actor.workspaceId).single();
  if (ws.error) throw new Error("The Dashboard could not be made.");
  const dashboard = await createDashboard(actor, String(ws.data.name));
  for (const id of metrics) await placeWidget(actor, dashboard, { type: "spec", template, metricIds: [id] });
  if (actor.role === "owner") {
    const { error } = await db().from("setup_guides").update({ first_dashboard_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).is("first_dashboard_at", null);
    if (error) throw new Error("First Steps could not be saved.");
  } else {
    // Someone who joined has now had their short start.
    await setGuidePerson(actor, { first_seen_at: new Date().toISOString() });
  }
  return dashboard;
}

/** The most past values one press adds. */
export const MOST_EARLIER = 12;

/** What became of earlier values: how many are in, and why each other one is not. */
export type EarlierResult = { recorded: number; refused: { period: string; detail: string }[] };

/** Adds past values for a Metric the actor submits, as a paste with "Record as history" does (GLOSSARY: Import), with
 * the same checks. Only periods before the running one that the Record a value form offers; where the person may not
 * record history, the values are checked like any other. The browser's text is read by the paste reader only. */
export async function addEarlierValues(actor: Actor, metricId: number, entries: unknown): Promise<EarlierResult> {
  if (actor.key || actor.workspaceId === DEMO_WORKSPACE_ID || !Number.isSafeInteger(metricId)) throw new Forbidden();
  const offer = await recordingOffer(actor, metricId);
  if (!offer) throw new Forbidden("You do not submit this Metric, so you cannot record a value for it here.");
  const past = new Map(offer.periods.filter((p) => p.start < offer.current).map((p) => [p.start, p.label]));
  if (!Array.isArray(entries) || entries.length > MOST_EARLIER) throw new Refused("Those values could not be read. Type them again.");
  const lines = new Map<string, string>();
  for (const e of entries as { period?: unknown; value?: unknown }[]) {
    if (!e || typeof e.period !== "string" || !past.has(e.period) || typeof e.value !== "string") throw new Refused("Those values could not be read. Type them again.");
    // A tab, a line break or a quote would change what the paste reader takes for a cell.
    const value = e.value.replace(/[\t\r\n"]/g, " ").trim().slice(0, 40);
    if (value) lines.set(e.period, value);
  }
  if (!lines.size) throw new Refused("Type at least one value.");
  const text = [...lines].map(([period, value]) => `${period}\t${value}`).join("\n");
  const r = await recordPastedValues(actor, { text, metricId, layout: "one_metric", asHistory: [metricId], workspaceId: actor.workspaceId });
  if (!r.ok) throw new Refused(r.detail);
  const done = ["recorded", "history", "replaces", "adds_up", "kept_beside", "unchanged"];
  const refused = r.rows.filter((row) => !done.includes(row.outcome) || row.approval);
  return {
    recorded: r.rows.length - refused.length,
    refused: refused.map((row) => ({ period: row.periodLabel ?? (row.period ? past.get(row.period) : undefined) ?? "", detail: row.detail })),
  };
}
