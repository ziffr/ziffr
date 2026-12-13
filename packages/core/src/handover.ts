// Handover when someone leaves (GLOSSARY: Workspace Role, Access Key, Stand-in, Version): an Owner or Admin removes a
// member and picks who takes over what they own. Nothing others built on is deleted; their Tokens, stand-in roles,
// Shares, Group memberships and Access Keys end at once; the handover shows in each object's version history.
import { db } from "./db";
import { assertCan, Forbidden, type Actor } from "./actor";
import { unseenOnObjects } from "./reveal-consent";
import { deckWithout, listWithout } from "./metric-delete-rules";
import { descriptionAfterDeletion } from "./deck-edits";
import { lastOwnerWords } from "./invitations";
import { ensureBaseline } from "./versions";
import { recordVersion, type VersionType } from "./versions";
import { audit } from "./audit-log";
import { getMetrics } from "./workspace-data";
import { widgetMetricIds } from "./widget-metrics";
import { queueWebhookEvent } from "./webhook-events";
import { recordPersonalWebhookEnds } from "./personal-webhooks";

/** What a leaving member owns in the workspace, by kind, for the handover dialog and the version history. */
export async function ownedBy(actor: Actor, personId: string) {
  assertCan(actor, "manage-members");
  const ws = actor.workspaceId;
  const count = async (table: string) => (await db().from(table).select("id").eq("workspace_id", ws).eq("owner_id", personId)).data?.map((r) => r.id as number) ?? [];
  const [metric, dashboard, deck, template, theme, workflow] = await Promise.all(["metrics", "dashboards", "decks", "team_templates", "themes", "workflows"].map(count));
  // A Snapshot has no owner of its own: it goes with its dashboard.
  return { metric, dashboard, deck, template, theme, workflow } satisfies Record<Exclude<VersionType, "widget" | "snapshot">, number[]>;
}

type StepRow = { type?: string; assignee?: string | null; standIn?: string; people?: string[]; standIns?: Record<string, string> };

/** Takes a leaver out of the Workflow steps that name them (spec 0045): a Checklist Item's Assignee becomes nobody (the
 * item pauses until the owner picks someone) and its Stand-in goes, and they leave the people an item for information or a
 * Send Snapshot step sends to, so someone invited again later is not told by these steps until the owner names them
 * again. Only those fields change, in the stored config, so the sealed words stay at their places (`steps.<i>.text`).
 * Approvers are taken out by `hand_over` in the database; here goes every Approver's Stand-in that is them or was for them. */
async function dropFromWorkflowSteps(ws: string, personId: string): Promise<void> {
  const { data: flows, error } = await db().from("workflows").select("id").eq("workspace_id", ws);
  // The member is already removed: a failure here is logged, never undoes that. Messages still check membership when they leave.
  if (error) { console.error("Handover: the Workflows' steps could not be read:", error.message); return; }
  for (const { id } of flows ?? []) {
    // Written only over the config it was made from (updated_at), so an owner's save in between is never undone; tried again on that.
    let done = false;
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      const { data: f, error: readError } = await db().from("workflows").select("id, config, updated_at").eq("id", id).eq("workspace_id", ws).maybeSingle();
      if (readError) { console.error("Handover: a Workflow's steps could not be read:", readError.message); break; }
      if (!f) { done = true; break; }
      const steps = (f.config as { steps?: StepRow[] } | null)?.steps ?? [];
      let changed = false;
      const next = steps.map((s) => {
        if (s?.type === "approve") {
          const kept = Object.entries(s.standIns ?? {}).filter(([a, b]) => a !== personId && b !== personId);
          if (kept.length === Object.keys(s.standIns ?? {}).length) return s;
          changed = true;
          return { ...s, standIns: Object.fromEntries(kept) };
        }
        if (s?.type !== "checklist" && s?.type !== "send_snapshot") return s;
        const out: StepRow = { ...s };
        if (out.assignee === personId) { out.assignee = null; changed = true; }
        if (out.standIn === personId) { delete out.standIn; changed = true; }
        if (Array.isArray(out.people) && out.people.includes(personId)) { out.people = out.people.filter((p) => p !== personId); changed = true; }
        return out;
      });
      if (!changed) { done = true; break; }
      const { data: written, error: writeError } = await db().from("workflows").update({ config: { ...(f.config as object), steps: next }, updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", ws).eq("updated_at", f.updated_at as string).select("id");
      if (writeError) { console.error("Handover: a Workflow's steps could not be written:", writeError.message); break; }
      done = Boolean(written?.length);
    }
    if (!done) console.error(`Handover: Workflow ${id} still names a removed member in its steps.`);
  }
}

/** Takes the Metrics the successor could not see off the leaver's dashboards and decks, before the hand-over (#2949), so the removal
 * reveals nothing and never waits on anyone. The leaver's own Metrics go to the successor and count as seen. A widget keeps its other
 * Metrics when its list allows, else goes whole; a deck loses what `deckWithout` takes. Any failed write stops the removal before it began. */
async function takeOffUnseen(ws: string, successorId: string, owned: Awaited<ReturnType<typeof ownedBy>>, by: string, toName: string, afterHandover = false, onTaken?: (n: number) => void): Promise<{ total: number; objects: { type: "dashboard" | "deck"; id: number; n: number }[] }> {
  const targets = [...owned.dashboard.map((id) => ({ type: "dashboard" as const, id })), ...owned.deck.map((id) => ({ type: "deck" as const, id }))];
  // After the hand-over the successor owns the targets and would see all on them: their sight from the targets then comes only from Shares given to them, not from owning them.
  const unseen = await unseenOnObjects(ws, successorId, targets, new Set(owned.metric), afterHandover);
  const objects: { type: "dashboard" | "deck"; id: number; n: number }[] = [];
  const fail = () => new Error("The handover did not work; nothing was changed.");
  for (const t of targets) {
    const gone = unseen.get(`${t.type}:${t.id}`);
    if (!gone?.size) continue;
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
    } else {
      const { data: d, error } = await db().from("decks").select("document, made").eq("id", t.id).eq("workspace_id", ws).maybeSingle();
      if (error || !d) throw fail();
      // A made deck is stored only as it passes the checks of every other write (descriptionAfterDeletion), as in deck-write.ts.
      const trimmed = deckWithout(d.document, gone, d.made).document;
      const { error: writeError } = await db().from("decks").update({ document: d.made ? descriptionAfterDeletion(trimmed) : trimmed }).eq("id", t.id).eq("workspace_id", ws);
      if (writeError) throw fail();
    }
    objects.push({ type: t.type, id: t.id, n: gone.size });
    onTaken?.(gone.size);
    // Written right after the trim, so a hand-over that fails later still leaves a labelled Version behind.
    await recordVersion(t.type, t.id, by, { message: `${gone.size} ${gone.size === 1 ? "Metric" : "Metrics"} left off: ${toName} cannot see ${gone.size === 1 ? "it" : "them"}`, always: true });
  }
  return { total: objects.reduce((n, o) => n + o.n, 0), objects };
}

/** Removes a member and hands everything they own to a successor, in one step. Owners and Admins may; only Owners
 * remove Owners; the successor must be another member who can own things; the last Owner stays. */
export async function removeMember(actor: Actor, personId: string, successorId: string): Promise<{ metricsLeftOff: number; recheckFailed: boolean }> {
  assertCan(actor, "manage-members");
  if (personId === actor.personId) throw new Forbidden("Ask another Owner or Admin to remove you.");
  const ws = actor.workspaceId;
  const { data: leaving } = await db().from("memberships").select("role, profiles(name)").eq("workspace_id", ws).eq("user_id", personId).maybeSingle();
  if (!leaving) throw new Forbidden();
  if (leaving.role === "owner" && actor.role !== "owner") throw new Forbidden("Only Owners remove an Owner.");
  const { data: successor } = await db().from("memberships").select("role, profiles(name)").eq("workspace_id", ws).eq("user_id", successorId).maybeSingle();
  if (!successor || successor.role === "guest" || successorId === personId) throw new Error("Pick another member, not a Guest, to take over.");
  const owned = await ownedBy(actor, personId);
  // The successor will own their dashboards and decks and so see every Metric on them (#2949): a removal never reveals, and never refuses
  // for it (offboarding and account deletion must always work). Metrics the successor cannot see, after the hand-over moves the
  // leaver's own to them, are taken off those dashboards and decks first; counts only, no names.
  const to = (successor.profiles as unknown as { name: string } | null)?.name ?? "a member";
  const from = (leaving.profiles as unknown as { name: string } | null)?.name ?? "a former member";
  const leftOff = await takeOffUnseen(ws, successorId, owned, actor.personId, to);
  // Counts only, and written now: a hand-over that fails below still leaves this line for what was already taken off.
  if (leftOff.total) await audit(actor, { kind: "member.metrics_left_off", object: { type: "person", id: personId, name: from }, details: { successor_id: successorId, successor_name: to, metrics_left_off: leftOff.total } });
  // The Actions waiting on them: noted before the handover moves them to the successor, who is then named in `action.updated`.
  const { data: waiting } = await db().from("actions").select("id, metric_id, period_start").eq("workspace_id", ws).eq("assignee_id", personId).in("status", ["open", "answered"]);
  // Their open Totals, which the hand-over closes.
  const { data: open } = await db().from("metrics").select("id").eq("workspace_id", ws).eq("owner_id", personId).not("total_opened_at", "is", null);
  // The acting role goes along: the database checks it in the same step, so a promotion in between changes nothing.
  const { error } = await db().rpc("hand_over", { ws, leaving: personId, successor: successorId, actor_role: actor.role, actor_id: actor.personId });
  if (error) {
    if (/only Owners remove an Owner/.test(error.message)) throw new Forbidden("Only Owners remove an Owner.");
    throw new Error(/at least one Owner/.test(error.message) ? await lastOwnerWords(actor, personId) : "The handover did not work; nothing was changed.");
  }
  // A Checklist Task handed on from them is no longer theirs to read.
  await db().from("actions").update({ previous_assignee_id: null }).eq("workspace_id", ws).eq("previous_assignee_id", personId);
  await dropFromWorkflowSteps(ws, personId);
  // The assignee changed (spec 0034: `action.updated`): each Webhook that chose it hears it once, so the external task follows to the successor.
  for (const a of waiting ?? []) await queueWebhookEvent(ws, "action.updated", { type: "system" }, { actionId: a.id as number, metricId: a.metric_id as number | null, period: a.period_start as string });
  // A Metric put on one of those dashboards or decks between the first check and the hand-over would reach the successor now:
  // checked again on the same objects, and what remains is taken off. The member is already removed, so a failure is logged, not thrown.
  // Retried, since the member is gone and a failed check is the only way left to say so; when it still fails, the Audit Log gets a count.
  let recheckFailed = false;
  // What a failed attempt already took off before it stopped is counted too.
  let partial = 0;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const more = await takeOffUnseen(ws, successorId, owned, actor.personId, to, true, (n) => { partial += n; });
      leftOff.total += more.total;
      leftOff.objects.push(...more.objects);
      partial = 0;
      recheckFailed = false;
      break;
    } catch (e) {
      recheckFailed = true;
      leftOff.total += partial;
      partial = 0;
      console.error(`Handover: the check after the hand-over failed (try ${attempt} of 3):`, e instanceof Error ? e.message : e);
    }
  }
  if (recheckFailed) await audit(actor, { kind: "member.metrics_left_off", object: { type: "person", id: personId, name: from }, details: { successor_id: successorId, successor_name: to, metrics_left_off: leftOff.total, check_after_failed: `${owned.dashboard.length + owned.deck.length} objects` } });
  if (open?.length) {
    const names = new Map((await getMetrics(ws)).map((m) => [m.id, m.name]));
    for (const { id } of open) await audit(actor, { kind: "metric.total_closed", object: { type: "metric", id: id as number, name: names.get(id as number) ?? "" }, details: { reason: "handed over" } });
  }
  // Automatic Snapshots are taken in the owner's name, with what they see (spec 0013): the successor chooses again.
  if (owned.dashboard.length) await db().from("dashboards").update({ snapshot_every: null }).eq("workspace_id", ws).in("id", owned.dashboard);
  // Taking someone's Metrics for oneself by one's role is a hand-over like any other: audited, so a round trip is seen.
  if (successorId === actor.personId && owned.metric.length) {
    const names = new Map((await getMetrics(ws)).map((m) => [m.id, m.name]));
    for (const id of owned.metric) await audit(actor, { kind: "metric.handed_over", object: { type: "metric", id, name: names.get(id) ?? "" }, details: { from_id: personId, from_name: from, to_id: successorId, to_name: to } });
  }
  for (const [type, ids] of Object.entries(owned) as [VersionType, number[]][]) {
    for (const id of ids) await recordVersion(type, id, actor.personId, { message: `Handed over from ${from} to ${to}`, always: true, handover: { from: personId, to: successorId } });
  }
  // Their Personal Webhooks ended with their place here (the database removed them); the Audit Log says so.
  await recordPersonalWebhookEnds({ workspaceId: ws, personId, by: actor.personId });
  await audit(actor, { kind: "member.removed", object: { type: "person", id: personId, name: from }, details: {
    role: leaving.role as string, successor_id: successorId, successor_name: to, handed_over: Object.values(owned).reduce((n, ids) => n + ids.length, 0), metrics_left_off: leftOff.total,
  } });
  return { metricsLeftOff: leftOff.total, recheckFailed };
}
