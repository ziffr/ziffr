// The settings of Held Sending (GLOSSARY: Held Sending, Tester, Made-up Value; spec 0136, ticket #3662): an Owner switches
// it, picks the testers, sees what turning it off would send, and removes made-up values. Filling them in is the paid
// part (ee/promotion); removing them and turning the hold off never need a plan.
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { assertFeature } from "./feature-access";
import { assertNotMadeUp } from "./made-up-person";
import { seenMetrics } from "./pack-export";
import { isPracticeWorkspace } from "./practice";
import { holdOf } from "./held-sending";
import { settingsChanged } from "./workspace-row";
import { workspaceStage } from "./workspace-settings";

/** How many testers a Workspace can have. */
export const TESTERS_MAX = 100;

/** Refuses anyone but an Owner signed in as a person. */
export async function assertHoldOwner(actor: Actor): Promise<void> {
  if (actor.key || actor.role !== "owner") throw new Forbidden("Only an Owner sets what a workspace sends.");
  await assertNotMadeUp(actor, "change what the Workspace sends");
}

/** The Members of the actor's Workspace with their names, to pick testers from. */
async function members(actor: Actor): Promise<{ id: string; name: string }[]> {
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The Members could not be read.");
  const ids = (data ?? []).map((r) => r.user_id as string);
  const people = await db().from("profiles").select("id, name").in("id", ids);
  if (people.error) throw new Error("The Members could not be read.");
  return (people.data ?? []).map((p) => ({ id: p.id as string, name: p.name as string })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The Metrics of the Workspace that have made-up values, with how many each has. */
async function madeUpCounts(workspaceId: string): Promise<Map<number, number>> {
  const { data, error } = await db().from("observations").select("metric_id").eq("workspace_id", workspaceId).eq("made_up", true).limit(10_000);
  if (error) throw new Error("The made-up values could not be read.");
  const counts = new Map<number, number>();
  for (const r of data ?? []) counts.set(r.metric_id as number, (counts.get(r.metric_id as number) ?? 0) + 1);
  return counts;
}

/** Whether a Metric the person sees has made-up values, for the mark on its page. */
export async function hasMadeUpValues(actor: Actor, metricId: number): Promise<boolean> {
  if (!Number.isSafeInteger(metricId) || !(await seenMetrics(actor)).has(metricId)) return false;
  const { count, error } = await db().from("observations").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("metric_id", metricId).eq("made_up", true);
  if (error) throw new Error("The made-up values could not be read.");
  return (count ?? 0) > 0;
}

/** The hold as an Owner's settings screen shows it. */
export type HoldSettings = {
  on: boolean;
  /** The Stage says this Workspace is for building or testing, so turning the hold on is suggested. */
  suggested: boolean;
  testers: string[];
  members: { id: string; name: string }[];
  /** How many made-up values each Metric the Owner sees has. */
  madeUp: { metricId: number; name: string; values: number }[];
  /** How many made-up values are in Metrics the Owner does not see: nothing else about those leaves the server. */
  madeUpUnseen: number;
};

/** Everything an Owner needs to set the hold. */
export async function holdSettings(actor: Actor): Promise<HoldSettings> {
  await assertHoldOwner(actor);
  const [hold, stage, everyone, made] = await Promise.all([holdOf(actor.workspaceId), workspaceStage(actor), members(actor), madeUpCounts(actor.workspaceId)]);
  const ids = new Set(everyone.map((m) => m.id));
  // Names only of Metrics the Owner may see; asked only when there is something to name.
  const seen = made.size ? await seenMetrics(actor) : null;
  const madeUp = [...made].flatMap(([metricId, values]) => (seen?.has(metricId) ? [{ metricId, name: seen.get(metricId)!.name, values }] : []));
  const madeUpUnseen = [...made].reduce((n, [metricId, values]) => n + (seen?.has(metricId) ? 0 : values), 0);
  return { on: hold.set, suggested: stage === "build" || stage === "test", testers: hold.testers.filter((t) => ids.has(t)), members: everyone, madeUp, madeUpUnseen };
}

/** Picks the testers: Members who still receive messages while the Workspace holds what goes out. */
export async function setTesters(actor: Actor, testers: unknown): Promise<string[]> {
  await assertHoldOwner(actor);
  if (!Array.isArray(testers) || testers.length > TESTERS_MAX || testers.some((t) => typeof t !== "string" || t.length > 100)) throw new Error(`Choose up to ${TESTERS_MAX} testers.`);
  const ids = new Set((await members(actor)).map((m) => m.id));
  const picked = [...new Set(testers as string[])].filter((t) => ids.has(t));
  if (picked.length !== new Set(testers).size) throw new Error("A tester is a Member of this Workspace.");
  if (actor.checkOnly) return picked;
  const { error } = await db().from("workspaces").update({ hold_testers: picked }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The testers could not be saved.");
  await audit(actor, { kind: "workspace.testers_changed", object: { type: "workspace", id: actor.workspaceId }, details: { testers: picked.length } });
  return picked;
}

/** What would reach people and systems again if the hold were turned off now, as lines to show before confirming. */
export async function wouldBeSent(actor: Actor): Promise<string[]> {
  await assertHoldOwner(actor);
  const ws = actor.workspaceId;
  const today = new Date().toISOString().slice(0, 10);
  const count = async (table: string, narrow: (q: any) => any = (q) => q) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const { count: n, error } = await narrow(db().from(table).select("*", { count: "exact", head: true }).eq("workspace_id", ws));
    if (error) throw new Error("What would be sent could not be read.");
    return (n as number | null) ?? 0;
  };
  const liveOffers = async () => {
    const { count: n, error } = await db().from("offers").select("*", { count: "exact", head: true }).eq("source_workspace_id", ws).is("withdrawn_at", null);
    if (error) throw new Error("What would be sent could not be read.");
    return n ?? 0;
  };
  const [everyone, invitations, webhooks, exports, viewLinks, calendars, sheets, lists, made, offers] = await Promise.all([
    members(actor),
    count("invitations", (q) => q.is("revoked_at", null).is("accepted_at", null).is("held_at", null).gt("expires_at", new Date().toISOString())),
    count("webhooks", (q) => q.is("disabled_at", null)),
    count("export_destinations"),
    count("view_links", (q) => q.is("revoked_at", null).gte("expires_at", today)),
    count("calendar_links"),
    count("spreadsheet_links"),
    count("release_lists", (q) => q.is("ended_at", null)),
    madeUpCounts(ws),
    liveOffers(),
  ]);
  const made_ = [...made.values()].reduce((a, b) => a + b, 0);
  const of = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
  return [
    `New email and chat messages (requests, reminders, approvals, Alerts) to ${everyone.length === 1 ? "the one Member" : `all ${everyone.length} Members`} and to Contacts.`,
    ...of(invitations, "open invitation can be accepted again.", "open invitations can be accepted again."),
    ...of(webhooks, "Webhook sends again to another system.", "Webhooks send again to other systems."),
    ...of(exports, "scheduled export sends its files to storage again.", "scheduled exports send their files to storage again."),
    ...of(viewLinks, "View Link opens again for anyone who has it.", "View Links open again for anyone who has them."),
    ...of(calendars, "Calendar Link is served again.", "Calendar Links are served again."),
    ...of(sheets, "Spreadsheet Link is served again.", "Spreadsheet Links are served again."),
    ...of(offers, "Offer shows its Metric to another Workspace again.", "Offers show their Metrics to other Workspaces again."),
    ...of(lists, "Release List shows its Releases to Recipients again.", "Release Lists show their Releases to Recipients again."),
    ...of(made_, "made-up value stays in place and can be shared like any other. Remove it first if it should not be.", "made-up values stay in place and can be shared like any other. Remove them first if they should not be."),
  ];
}

/** Drops whatever still waits to be sent, so that nothing held is sent after the hold ends. */
export async function dropWaiting(workspaceId: string): Promise<void> {
  // Export runs first: cancelling one can queue an "export.ready" Webhook send, which must be dropped with the rest.
  const runs = await db().from("export_runs").update({ push_state: "cancelled", push_problem: null }).eq("workspace_id", workspaceId).eq("push_state", "waiting");
  const results = runs.error ? [runs] : await Promise.all([
    db().from("deliveries").update({ mail_state: "outbox" }).eq("workspace_id", workspaceId).eq("mail_state", "queued"),
    db().from("webhook_sends").update({ state: "dropped" }).eq("workspace_id", workspaceId).in("state", ["queued", "retrying"]),
  ]);
  if (results.some((r) => r.error)) throw new Error("The waiting messages could not be dropped, so nothing was changed.");
}

/** The calculated Metrics of other Workspaces that may use this Workspace's Offers are calculated again: they got nothing
 * while it held what goes out. */
export async function queueCalculationsOfTargets(workspaceId: string): Promise<void> {
  const offers = await db().from("offers").select("target_workspace_id").eq("source_workspace_id", workspaceId).is("withdrawn_at", null).eq("allow_calculations", true);
  if (offers.error) throw new Error("The calculations could not be queued.");
  const targets = [...new Set((offers.data ?? []).map((o) => o.target_workspace_id as string))];
  if (!targets.length) return;
  const { error } = await db().from("metrics").update({ calculation_queued_at: new Date().toISOString() }).in("workspace_id", targets).eq("uses_offered_inputs", true).is("calculation_stopped_at", null).is("archived_at", null);
  if (error) throw new Error("The calculations could not be queued.");
}

/** Turns Hold what goes out on or off. Turning it on needs the Feature Access key `promotion`; turning it off never does,
 * and needs `confirmed`: the Owner has seen `wouldBeSent`. */
export async function setHoldWhatGoesOut(actor: Actor, on: unknown, opts: { confirmed?: boolean } = {}): Promise<boolean> {
  await assertHoldOwner(actor);
  if (typeof on !== "boolean") throw new Error("Choose whether to hold what goes out.");
  if (await isPracticeWorkspace(actor.workspaceId)) throw new Error("A Nordwind Workspace already keeps what goes out.");
  const before = (await holdOf(actor.workspaceId)).set;
  if (before === on) return on;
  if (on) await assertFeature(actor, "promotion");
  else if (opts.confirmed !== true) throw new Error("Confirm what will be sent before turning this off.");
  if (actor.checkOnly) return on;
  // Before the switch, so that nothing is picked up between the two.
  await dropWaiting(actor.workspaceId);
  const { error } = await db().from("workspaces").update({ hold_sending: on }).eq("id", actor.workspaceId);
  settingsChanged();
  if (error) throw new Error("The setting could not be saved.");
  if (!on) await queueCalculationsOfTargets(actor.workspaceId);
  await audit(actor, { kind: on ? "workspace.hold_on" : "workspace.hold_off", object: { type: "workspace", id: actor.workspaceId } });
  return on;
}

/** Removes the made-up values of the chosen Metrics, or of every Metric. Needs no plan, so that nothing made up is ever
 * stuck. Returns how many were removed. */
export async function removeMadeUpValues(actor: Actor, metricIds?: unknown): Promise<number> {
  await assertHoldOwner(actor);
  if (metricIds !== undefined && (!Array.isArray(metricIds) || metricIds.length > 500 || metricIds.some((m) => !Number.isSafeInteger(m)))) throw new Error("Choose the Metrics again.");
  let q = db().from("observations").delete({ count: "exact" }).eq("workspace_id", actor.workspaceId).eq("made_up", true);
  if (metricIds !== undefined) q = q.in("metric_id", metricIds as number[]);
  const { count, error } = await q;
  if (error) throw new Error("The made-up values could not be removed.");
  if (count) await audit(actor, { kind: "workspace.made_up_removed", object: { type: "workspace", id: actor.workspaceId }, details: { values: count } });
  return count ?? 0;
}

/** Whether the actor's Workspace holds what goes out: every Member may know. */
export async function holdsWhatGoesOut(actor: Actor): Promise<boolean> {
  return (await holdOf(actor.workspaceId)).set;
}
