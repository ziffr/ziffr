// Wiring an automation tool on the same server to an Installation with no step in the app (GLOSSARY: Installation, Feed, Feed Key,
// Webhook, Installation Admin). Whoever holds the server runs this inside the app container (automation-setup-cli.ts). There is
// no HTTP route and no permission check beyond that: holding the server already reads and changes everything. Everything that
// changes data goes through the core's own operations as the named person, so the Audit Log reads as if done in the app.
import type { Actor } from "./actor";
import { Refused } from "./actor";
import { actorForSecret } from "./access-keys";
import { db } from "./db";
import { createFeed, createFeedKey, listFeeds, revokeFeedKey, type FeedInfo } from "./feeds";
import { createMetric, deleteMetric } from "./metrics";
import { createWorkspace } from "./page-data";
import { personByAddress } from "./person-by-address";
import { openRows } from "./sealed-columns";
import { DEMO_WORKSPACE_ID } from "./team";
import { personBlocked, personBlockedIn } from "./user-block";
import { createWebhook, findWebhook, listWebhooks, replaceWebhookSecret, updateWebhook, type WebhookEvent, type WebhookInfo } from "./webhooks";

/** The events the Automation Templates that hear from Ziffr need (docs/automations/*-from-ziffr.json). */
export const TEMPLATE_EVENTS: WebhookEvent[] = ["action.created", "action.updated", "action.done", "alert.fired", "export.ready", "export.failed"];

/** What the command was asked to do. */
export type AutomationRequest = {
  admin: string;
  name: string;
  workspaceId?: string;
  workspaceName?: string;
  rotate?: boolean;
  webhookUrl?: string;
  events?: WebhookEvent[];
};

/** What the command prints. Secrets are in it only when they were made in this run. */
export type AutomationResult = {
  workspace?: { id: string; name: string; created: boolean };
  feed?: { id: string; name: string; created: boolean };
  feedKey?: string;
  feedKeyExists?: true;
  expiresOn?: string;
  webhook?: { id: string; secret?: string; exists?: true };
  check?: { ok: boolean; error?: string };
};

/** The person's own Workspaces they manage, oldest first: the same ones the app lists, without the demo, Practice, closed,
// still importing and blocked Organisations' ones. For the server operator's commands only: it checks no permission. */
export async function managedWorkspaces(personId: string): Promise<{ id: string; name: string; role: "owner" | "admin" }[]> {
  const { data, error } = await db().from("memberships").select("role, workspaces!inner(id, name, organisation_id, importing_at, closed_by_admin_at, practice_for)")
    .eq("user_id", personId).neq("workspace_id", DEMO_WORKSPACE_ID).is("workspaces.importing_at", null).is("workspaces.closed_by_admin_at", null).is("workspaces.practice_for", null).order("created_at");
  const { data: paused, error: pausedError } = await db().rpc("organisation_blocks_of", { p_person: personId });
  if (error || pausedError) throw new Error("The Workspaces could not be read.");
  const blocked = new Set(((paused ?? []) as { organisation_id: string }[]).map((o) => o.organisation_id));
  return (data ?? [])
    .map((m) => ({ role: m.role as string, ws: m.workspaces as unknown as { id: string; name: string; organisation_id: string } }))
    .filter((m) => (m.role === "owner" || m.role === "admin") && !blocked.has(m.ws.organisation_id))
    .map((m) => ({ id: m.ws.id, name: m.ws.name, role: m.role as "owner" | "admin" }));
}

/** The acting person for the command: the one with this address, in the Workspace named or their oldest managed one, made if they have none. */
async function setUpActor(req: AutomationRequest, out: AutomationResult): Promise<Actor> {
  // --rotate replaces what exists: it makes no person and no Workspace.
  const personId = await personByAddress(req.admin, !req.rotate);
  if (await personBlocked(personId)) throw new Refused("That person is blocked on this Installation.");
  const mine = await managedWorkspaces(personId);
  let found = req.workspaceId ? mine.find((w) => w.id === req.workspaceId) : mine[0];
  if (req.workspaceId && !found) throw new Refused("That person is not an Owner or Admin of that Workspace.");
  const created = !found;
  if (!found && req.rotate) throw new Refused("There is nothing to rotate: run without --rotate first.");
  if (!found) {
    const name = req.workspaceName?.trim() || "My Workspace";
    found = { id: await createWorkspace(personId, name), name, role: "owner" };
  }
  // The Organisation Block too: the command acts as this person in this Workspace.
  if (await personBlockedIn(personId, found.id)) throw new Refused("That person is blocked in this Organisation.");
  out.workspace = { id: found.id, name: found.name, created };
  return { personId, workspaceId: found.id, role: found.role };
}

const isLive = (k: FeedInfo["keys"][number]) => !k.revoked && k.expires_on >= new Date().toISOString().slice(0, 10);

// The Feed and Webhook this run is about, looked up and judged before anything in the Workspace changes.
async function existing(actor: Actor, req: AutomationRequest): Promise<{ feed?: FeedInfo; hook?: WebhookInfo }> {
  const feed = (await listFeeds(actor)).find((f) => f.name === req.name);
  if (req.rotate && !feed?.keys.length) throw new Refused(`There is no Feed Key of a Feed named ${req.name} to rotate: check --name.`);
  // Keys that were revoked or ran out are not quietly replaced: whoever stopped one says so with --rotate.
  if (!req.rotate && feed?.keys.length && !feed.keys.some(isLive)) {
    throw new Refused(`The Feed Key of the Feed named ${req.name} was revoked or has expired: add --rotate to make a new one.`);
  }
  if (!req.webhookUrl) return { feed };
  const hook = (await listWebhooks(actor)).find((w) => w.name === req.name);
  if (req.rotate && !hook) throw new Refused(`There is no Webhook named ${req.name} to rotate: run without --rotate first.`);
  if (hook) {
    // The stored address is compared, never printed: data must not keep going to an address the operator did not name now.
    const stored = String((await findWebhook(actor, hook.id)).row.url);
    if (stored !== new URL(req.webhookUrl.trim()).toString()) {
      throw new Refused(`The Webhook named ${req.name} sends to another address. Delete it in the app, or use another --name.`);
    }
  }
  return { feed, hook };
}

async function setUpFeed(actor: Actor, req: AutomationRequest, feed: FeedInfo | undefined, out: AutomationResult): Promise<void> {
  const id = feed?.id ?? (await createFeed(actor, req.name)).id;
  out.feed = { id, name: req.name, created: !feed };
  const live = (feed?.keys ?? []).filter(isLive);
  if (live.length && !req.rotate) {
    out.feedKeyExists = true;
    out.expiresOn = live[0].expires_on;
    return;
  }
  // A year is the longest a key lives; --rotate makes the next one.
  const expiresOn = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
  out.feedKey = (await createFeedKey(actor, id, { name: req.name, expiresOn })).secret;
  out.expiresOn = expiresOn;
  // The old keys stop only once the new one exists.
  for (const k of live) await revokeFeedKey(actor, k.id);
}

async function setUpWebhook(actor: Actor, req: AutomationRequest, hook: WebhookInfo | undefined, out: AutomationResult): Promise<void> {
  if (!req.webhookUrl) return;
  if (!hook) {
    out.webhook = await createWebhook(actor, { name: req.name, url: req.webhookUrl, events: req.events ?? TEMPLATE_EVENTS });
    return;
  }
  // The events a person chose in the app stay unless --events names others.
  if (req.events) await updateWebhook(actor, hook.id, { events: req.events });
  out.webhook = req.rotate ? { id: hook.id, secret: (await replaceWebhookSecret(actor, hook.id)).secret } : { id: hook.id, exists: true };
}

/** Makes what is missing (Workspace, Feed, Feed Key, and a Webhook when a URL is given), filling `out` step by step so that a
 * secret already made is still printed when a later step fails. Returns the acting person. */
export async function setUpAutomation(request: AutomationRequest, out: AutomationResult): Promise<Actor> {
  // The name exactly as a Feed and a Webhook store it, so a later run finds them again.
  const req = { ...request, name: request.name.replace(/\s+/g, " ").trim().slice(0, 80).trim() };
  if (!req.name) throw new Refused("--name must not be empty.");
  if (req.webhookUrl && !/^https:\/\//i.test(req.webhookUrl)) throw new Refused("The Webhook address must start with https://.");
  const actor = await setUpActor(req, out);
  const { feed, hook } = await existing(actor, req);
  await setUpFeed(actor, req, feed, out);
  await setUpWebhook(actor, req, hook, out);
  return actor;
}

/** Sends one value with a Feed Key, as a program would; answers what Ziffr said of it. */
export type SendValue = (secret: string, item: { metric: string; value: number }) => Promise<{ status: string; message?: string }>;

const CHECK_NAME = "Ziffr set-up check";
const CHECK_DESCRIPTION = "Made and removed by the automation set-up check.";

// Test Metrics a stopped run left behind: only the acting person's own, with the check's name and description.
async function removeLeftovers(actor: Actor): Promise<void> {
  const { data, error } = await db().from("metrics").select("id, name, description").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId);
  if (error) throw new Error("The Metrics could not be read.");
  for (const m of await openRows("metrics", actor.workspaceId, data)) {
    if (String(m.name).startsWith(`${CHECK_NAME} `) && m.description === CHECK_DESCRIPTION) await deleteMetric(actor, m.id as number, String(m.name));
  }
}

/** Proves a value sent with this Feed Key arrives: a hidden test Metric the Feed submits to is made, sent one value and deleted
 * again with its value. The Audit Log keeps that it existed, and the intake log keeps a sealed entry of what arrived. A Metric a
 * stopped run left behind is removed first. */
export async function checkFeedKey(actor: Actor, feedId: string, secret: string, send: SendValue): Promise<{ ok: boolean; error?: string }> {
  const holder = await actorForSecret(secret);
  if (!holder || !("feed" in holder) || holder.workspaceId !== actor.workspaceId || holder.feedId !== feedId) {
    return { ok: false, error: "That is not a live Feed Key of this Feed." };
  }
  await removeLeftovers(actor);
  const name = `${CHECK_NAME} ${Date.now().toString(36)}`;
  const metric = await createMetric(actor, { name, description: CHECK_DESCRIPTION, period: "month", aggregation: "last", sources: ["api"], feeds: [feedId], submitters: [], hidden: true });
  let answer: { status: string; message?: string } | undefined;
  let failure: string | undefined;
  let values = 0;
  // Ctrl-C or a stopping container takes the test Metric with it; what this misses the next check removes.
  const stop = () => void deleteMetric(actor, metric.id, name).finally(() => process.exit(130));
  process.once("SIGINT", stop).once("SIGTERM", stop);
  try {
    answer = await send(secret, { metric: metric.slug, value: 1 });
  } catch (e) {
    failure = `The value could not be sent: ${(e as Error).message}`;
  } finally {
    values = (await deleteMetric(actor, metric.id, name)).values;
    process.off("SIGINT", stop).off("SIGTERM", stop);
  }
  if (failure) return { ok: false, error: failure };
  if (answer?.status !== "recorded" || values < 1) return { ok: false, error: `The value did not arrive (${answer?.message ?? answer?.status ?? "no answer"}).` };
  return { ok: true };
}
