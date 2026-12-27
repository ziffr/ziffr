// Taking Metrics off dashboards and decks (GLOSSARY: Dashboard, Deck, Widget, Metric Owner, Version; #2949, #2958): the one
// trimming code behind a hand-over (`takeOffUnseen` in handover.ts) and behind "Take it off dashboards and decks I can't see",
// which the Metric's owner uses after they stopped sharing it. Counts only reach a person who may not see the dashboard or deck.
import { db } from "./db";
import { markKitRemoval } from "./kit-lock";
import { Forbidden, type Actor } from "./actor";
import { refuseInDemo } from "./demo";
import { visibilityOfMany } from "./access";
import type { RevealTarget } from "./reveal-consent";
import { audit } from "./audit-log";
import { descriptionAfterDeletion } from "./deck-edits";
import { deckWithout, listWithout } from "./metric-delete-rules";
import { ensureBaseline, recordVersion } from "./versions";
import { deckMetricIds } from "./visibility";
import { allRows, getMetrics, mustRead } from "./workspace-data";
import { widgetMetricIds } from "./widget-metrics";

/** Takes `gone` off one dashboard or deck: a widget keeps its other Metrics when its list allows, else goes whole; a deck loses
 * what `deckWithout` takes, and slides that keep a Snapshot's numbers stay as they are. A Version before keeps what was there.
 * Any failed read or write throws `fail()`. */
export async function trimObject(ws: string, t: { type: "dashboard" | "deck"; id: number }, gone: ReadonlySet<number>, by: string | null, fail: () => Error): Promise<void> {
  await ensureBaseline(t.type, t.id, by);
  // Taking Metrics off for a removal works on a locked Starter Kit too.
  await markKitRemoval(ws, t.type, t.id);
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

/** The dashboards and decks of the Workspace that show this Metric live and whose own owner cannot see it any other way: no Share,
 * Group, Token or Stand-in of theirs, and no other dashboard or deck of theirs. Whether the Metric's owner can see the object is
 * irrelevant. Judged to a fixpoint with every candidate board blanked (`visibilityOfMany`, `blank`), so no board justifies itself
 * or another candidate, and a person who still holds a Share keeps their dashboard. Ids stay inside the core. */
async function hiddenPlacements(actor: Actor, metricId: number): Promise<{ dashboards: number[]; decks: number[] }> {
  const ws = actor.workspaceId;
  const [widgetRows, deckRows] = await Promise.all([
    allRows<{ dashboard_id: number | null; metric_ids: number[]; settings: Parameters<typeof widgetMetricIds>[1] }>((from, to) => mustRead(db().from("widgets").select("dashboard_id, metric_ids, settings").eq("workspace_id", ws).not("dashboard_id", "is", null).order("id").range(from, to), STRICT)),
    allRows<{ id: number; document: unknown; made: unknown }>((from, to) => mustRead(db().from("decks").select("id, document, made").eq("workspace_id", ws).order("id").range(from, to), STRICT)),
  ]);
  const dashIds = [...new Set(widgetRows.filter((w) => w.dashboard_id !== null && widgetMetricIds(w.metric_ids, w.settings).includes(metricId)).map((w) => w.dashboard_id as number))];
  // Live use only: a slide that keeps a Snapshot's numbers opens no Metric (deckMetricIds).
  const deckIds = deckRows.filter((d) => deckMetricIds(d.document, d.made).includes(metricId)).map((d) => d.id);
  const owners = new Map<string, RevealTarget[]>();
  const ownersOf = async (table: "dashboards" | "decks", type: RevealTarget["type"], ids: number[]) => {
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await db().from(table).select("id, owner_id").eq("workspace_id", ws).in("id", ids.slice(i, i + 200));
      if (error) throw new Error(STRICT);
      for (const r of (data ?? []) as { id: number; owner_id: string | null }[]) if (r.owner_id) owners.set(r.owner_id, [...(owners.get(r.owner_id) ?? []), { type, id: r.id }]);
    }
  };
  await ownersOf("dashboards", "dashboard", dashIds);
  await ownersOf("decks", "deck", deckIds);
  // To a fixpoint: judged as if every candidate board had already lost the Metric (`blankBoards`), so boards cannot keep each other
  // alive (two people viewing each other's boards, or a chain). A candidate whose owner still sees it by a route that does not
  // depend on a candidate (own Metric, a Share on it, a board that is not a candidate) stays and is no longer a candidate; because
  // it now counts as showing the Metric for its viewers, the rest is judged again. Each round only shrinks the set: bounded.
  // The Workspace's visibility data is read once per round, not once per owner: `visibilityOfMany` answers for every person. The
  // Metric is on each candidate board by construction, so "unseen" is only whether the board's owner lacks sight of it.
  const metrics = await getMetrics(ws);
  const metricExists = metrics.some((m) => m.id === metricId);
  const cand = new Set<string>([...dashIds.map((id) => `dashboard:${id}`), ...deckIds.map((id) => `deck:${id}`)]);
  for (let round = 0; round <= dashIds.length + deckIds.length + 1; round++) {
    const blank = { dashboards: new Set(dashIds.filter((id) => cand.has(`dashboard:${id}`))), decks: new Set(deckIds.filter((id) => cand.has(`deck:${id}`))) };
    const kept: string[] = [];
    const sight = await visibilityOfMany(ws, metrics, undefined, undefined, blank);
    for (const [owner, objects] of owners) {
      const mine = objects.filter((o) => cand.has(`${o.type}:${o.id}`));
      if (!mine.length) continue;
      const unseen = metricExists && !sight(owner).metrics.has(metricId);
      if (!unseen) for (const o of mine) kept.push(`${o.type}:${o.id}`);
    }
    if (!kept.length) break;
    for (const k of kept) cand.delete(k);
  }
  const hidden = { dashboards: dashIds.filter((id) => cand.has(`dashboard:${id}`)), decks: deckIds.filter((id) => cand.has(`deck:${id}`)) };
  return hidden;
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
 * it and whose own owner can see it no other way (a removed Share), so it stays nowhere it is only seen by its own placement. Goes
 * through the same trimming as a hand-over; each object gets a Version that names no one, never which Metric. Idempotent: a second
 * run finds nothing. Answers counts only. */
export async function takeMetricOffHidden(actor: Actor, metricId: number): Promise<{ dashboards: number; decks: number }> {
  refuseInDemo(actor);
  await ownMetric(actor, metricId);
  const h = await hiddenPlacements(actor, metricId);
  const gone = new Set([metricId]);
  const fail = () => new Error("Ziffr could not take it off everywhere. Try again: what is already off stays off.");
  const done = { dashboards: 0, decks: 0 };
  for (const t of [...h.dashboards.map((id) => ({ type: "dashboard" as const, id })), ...h.decks.map((id) => ({ type: "deck" as const, id }))]) {
    // No author on these Versions: the owner of the object would learn who owns a Metric on their board (like a person who left).
    await trimObject(actor.workspaceId, t, gone, null, fail);
    await recordVersion(t.type, t.id, null, { message: "A Metric was taken off by its owner", always: true });
    done[t.type === "deck" ? "decks" : "dashboards"]++;
  }
  if (done.dashboards + done.decks) await audit(actor, { kind: "metric.taken_off_hidden", object: { type: "metric", id: metricId, name: "" }, details: { dashboards: done.dashboards, decks: done.decks } });
  return done;
}
