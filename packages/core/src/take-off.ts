// Taking Metrics off dashboards and decks (GLOSSARY: Dashboard, Deck, Widget, Metric Owner, Version; #2949, #2958): the one
// trimming code behind a hand-over (`takeOffUnseen` in handover.ts) and behind "Take it off dashboards and decks I can't see",
// which the Metric's owner uses after they stopped sharing it. Counts only reach a person who may not see the dashboard or deck.
import { db } from "./db";
import { Forbidden, type Actor } from "./actor";
import { refuseInDemo } from "./demo";
import { visibleDashboards, visibleDecks } from "./access";
import { audit } from "./audit-log";
import { descriptionAfterDeletion } from "./deck-edits";
import { deckWithout, listWithout } from "./metric-delete-rules";
import { ensureBaseline, recordVersion } from "./versions";
import { deckMetricIds } from "./visibility";
import { allRows, mustRead } from "./workspace-data";
import { widgetMetricIds } from "./widget-metrics";

/** Takes `gone` off one dashboard or deck: a widget keeps its other Metrics when its list allows, else goes whole; a deck loses
 * what `deckWithout` takes, and slides that keep a Snapshot's numbers stay as they are. A Version before keeps what was there.
 * Any failed read or write throws `fail()`. */
export async function trimObject(ws: string, t: { type: "dashboard" | "deck"; id: number }, gone: ReadonlySet<number>, by: string, fail: () => Error): Promise<void> {
  await ensureBaseline(t.type, t.id, by);
  if (t.type === "dashboard") {
    const { data: widgets, error } = await db().from("widgets").select("id, template, metric_ids, settings").eq("workspace_id", ws).eq("dashboard_id", t.id);
    if (error) throw fail();
    for (const w of (widgets ?? []) as { id: number; template: Parameters<typeof listWithout>[0]["template"]; metric_ids: number[]; settings: Parameters<typeof widgetMetricIds>[1] }[]) {
      if (!widgetMetricIds(w.metric_ids ?? [], w.settings).some((m) => gone.has(m))) continue;
      const rest = listWithout({ template: w.template, metric_ids: w.metric_ids ?? [], settings: w.settings ?? {} } as Parameters<typeof listWithout>[0], gone);
      const res = rest ? await db().from("widgets").update({ metric_ids: rest }).eq("id", w.id).eq("workspace_id", ws) : await db().from("widgets").delete().eq("id", w.id).eq("workspace_id", ws);
      if (res.error) throw fail();
    }
    return;
  }
  const { data: d, error } = await db().from("decks").select("document, made").eq("id", t.id).eq("workspace_id", ws).maybeSingle();
  if (error || !d) throw fail();
  // A made deck is stored only as it passes the checks of every other write (descriptionAfterDeletion), as in deck-write.ts.
  const trimmed = deckWithout(d.document, gone, d.made, true).document;
  const { error: writeError } = await db().from("decks").update({ document: d.made ? descriptionAfterDeletion(trimmed) : trimmed }).eq("id", t.id).eq("workspace_id", ws);
  if (writeError) throw fail();
}

const STRICT = "Ziffr could not check where the Metric is shown. Try again.";

/** The dashboards and decks of the Workspace that show this Metric live and that the actor cannot see; ids stay inside the core. */
async function hiddenPlacements(actor: Actor, metricId: number): Promise<{ dashboards: number[]; decks: number[] }> {
  const ws = actor.workspaceId;
  const [mineDash, mineDecks, widgetRows, deckRows] = await Promise.all([
    visibleDashboards(ws, actor.personId, undefined, true), visibleDecks(ws, actor.personId, undefined, true),
    allRows<{ dashboard_id: number | null; metric_ids: number[]; settings: Parameters<typeof widgetMetricIds>[1] }>((from, to) => mustRead(db().from("widgets").select("dashboard_id, metric_ids, settings").eq("workspace_id", ws).not("dashboard_id", "is", null).order("id").range(from, to), STRICT)),
    allRows<{ id: number; document: unknown; made: unknown }>((from, to) => mustRead(db().from("decks").select("id, document, made").eq("workspace_id", ws).order("id").range(from, to), STRICT)),
  ]);
  const seenDash = new Set(mineDash.map((d) => d.id));
  const seenDeck = new Set(mineDecks.map((d) => d.id));
  const dashboards = [...new Set(widgetRows.filter((w) => w.dashboard_id !== null && widgetMetricIds(w.metric_ids, w.settings).includes(metricId)).map((w) => w.dashboard_id as number))].filter((id) => !seenDash.has(id));
  // Live use only: a slide that keeps a Snapshot's numbers opens no Metric (deckMetricIds).
  const decks = deckRows.filter((d) => deckMetricIds(d.document, d.made).includes(metricId) && !seenDeck.has(d.id)).map((d) => d.id);
  return { dashboards, decks };
}

/** Only the Metric's owner may look at or use this; a Metric of another Workspace or one that does not exist is the same refusal. */
async function ownMetric(actor: Actor, metricId: number): Promise<void> {
  if (!Number.isSafeInteger(metricId)) throw new Forbidden();
  const { data } = await db().from("metrics").select("owner_id").eq("workspace_id", actor.workspaceId).eq("id", metricId).maybeSingle();
  if (!data || data.owner_id !== actor.personId) throw new Forbidden("Only the owner of a Metric takes it off dashboards and decks.");
}

/** How many dashboards and decks that the owner cannot see still show their Metric: counts only, no names. For the Metric's owner. */
export async function countHiddenPlacements(actor: Actor, metricId: number): Promise<{ dashboards: number; decks: number }> {
  await ownMetric(actor, metricId);
  const h = await hiddenPlacements(actor, metricId);
  return { dashboards: h.dashboards.length, decks: h.decks.length };
}

/** "Take it off dashboards and decks I can't see": the Metric's owner takes their Metric off every dashboard and deck that shows
 * it and that they cannot see, so a person who lost sight of it (a removed Share) keeps it nowhere. Goes through the same
 * trimming as a hand-over; each object gets a Version saying how many Metrics were taken off, never which. Idempotent: a second
 * run finds nothing. Answers counts only. */
export async function takeMetricOffHidden(actor: Actor, metricId: number): Promise<{ dashboards: number; decks: number }> {
  refuseInDemo(actor);
  await ownMetric(actor, metricId);
  const h = await hiddenPlacements(actor, metricId);
  const gone = new Set([metricId]);
  const fail = () => new Error("Ziffr could not take it off everywhere. Try again: what is already off stays off.");
  const done = { dashboards: 0, decks: 0 };
  for (const t of [...h.dashboards.map((id) => ({ type: "dashboard" as const, id })), ...h.decks.map((id) => ({ type: "deck" as const, id }))]) {
    await trimObject(actor.workspaceId, t, gone, actor.personId, fail);
    await recordVersion(t.type, t.id, actor.personId, { message: "1 Metric taken off", always: true });
    done[t.type === "deck" ? "decks" : "dashboards"]++;
  }
  if (done.dashboards + done.decks) await audit(actor, { kind: "metric.taken_off_hidden", object: { type: "metric", id: metricId, name: "" }, details: { dashboards: done.dashboards, decks: done.decks } });
  return done;
}
