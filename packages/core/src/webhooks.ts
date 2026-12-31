// Webhooks (GLOSSARY: Webhook; spec 0034, ticket #399): an https address that a Workspace's Owner or Admin sets, with
// the events it gets. This module makes, lists, changes, switches and deletes them, Actor first; nothing is sent here
// (ticket 3). Security: only a signed-in Owner or Admin, never an Access Key, never the demo; a Trial Workspace within smaller limits
// and without private hosts (webhook-trial.ts; a trial that can make the server call any address would be an abuse path). The address is checked as the shared
// outbound request checks it (outbound-request.ts; ZIFFR_WEBHOOK_PRIVATE_HOSTS is the operator's, never a Workspace's)
// and sealed with the Workspace Key with the secret (spec 0028); the secret is shown once and read back by nobody:
// every read here is masked. A Webhook of another Workspace is answered like one that is not there. Every change goes
// into the Audit Log and tells the other Owners.
import { randomBytes, randomUUID } from "node:crypto";
import { Forbidden, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { assertNotMadeUp } from "./made-up-person";
import { deliverNotice } from "./deliveries";
import { refuseInDemo } from "./demo";
import { mailHostResolver, privateAddress } from "./mail-hosts";
import { outboundUrlProblem } from "./outbound-request";
import { assertMayLeave } from "./practice";
import { openRows, sealRow } from "./sealed-columns";
import { webhookRules, type WebhookRules } from "./webhook-trial";
import { outboundRequest } from "./outbound-request";
import { WEBHOOK_NAME_MAX, WEBHOOK_SECRET_OVERLAP_HOURS, WEBHOOK_URL_MAX } from "./webhook-limits";
import { isIP } from "node:net";
import { WEBHOOK_EVENT_LIST, type WebhookEventName } from "./webhook-event-list";

/** The events a Webhook may choose (spec 0034, "Events").  `export.ready` and `export.failed` are sent to a Workspace Webhook only for a Scheduled Export that names it (spec 0132).  `alert.fired` is sent to a Workspace Webhook only for a Workflow's Tell step that names it, and to a Personal Webhook only for its person's own Alert that names it (spec 0037). */
export const WEBHOOK_EVENTS: readonly WebhookEventName[] = WEBHOOK_EVENT_LIST.map((e) => e.type);
/** One event a Webhook may choose. */
export type WebhookEvent = WebhookEventName;

/** A Webhook as an Owner or Admin reads it: the address masked, never the secret. */
export type WebhookInfo = {
  id: string;
  name: string;
  /** The host and the first characters of the path; the rest of an address may be a secret. */
  address: string;
  events: WebhookEvent[];
  /** The filter of a Workspace Webhook (spec 0148): both empty means every Workflow and Metric. */
  onlyWorkflowIds: number[];
  onlyMetricIds: number[];
  enabled: boolean;
  disabledReason: "owner" | "failing" | "gone" | null;
  disabledAt: string | null;
  /** Whether the previous secret still signs beside the new one (24 hours after a replacement). */
  replacingSecret: boolean;
  createdAt: string;
};

/** The same words for a Webhook that is not there and one of another Workspace. */
const NOT_FOUND = "That Webhook was not found.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The columns of a Webhook a page reads: never the secret. */
export const WEBHOOK_COLUMNS = "id, name, url, events, only_workflow_ids, only_metric_ids, disabled_at, disabled_reason, secret_previous_until, created_at";

/** Refuses anyone but a signed-in Owner or Admin, and the demo (read-only). */
export function assertManagesWebhooks(actor: Actor): void {
  if (actor.key) throw new Forbidden("A key cannot manage Webhooks.");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins manage Webhooks.");
  refuseInDemo(actor);
}

/** Whether the actor may manage Webhooks, and so name one in a Workflow's Tell step: a signed-in Owner or Admin, not an
 * Access Key, not in the demo. A trial may have some (spec 0037). */
export function mayManageWebhooks(actor: Actor): boolean {
  try { assertManagesWebhooks(actor); return true; } catch { return false; }
}

/** The host and the first characters of an address's path: enough to recognise it, not to use it. */
export function maskAddress(raw: string): string {
  try {
    const u = new URL(raw);
    const path = u.pathname === "/" ? "" : u.pathname;
    return `${u.protocol}//${u.host}${path.length > 9 ? `${path.slice(0, 9)}…` : path}${u.search ? "…" : ""}`;
  } catch {
    return "";
  }
}

/** Less than the page shows, for the Audit Log and for notices that leave as email: the last two labels of the host
 * and nothing else, since some tools make the whole host (a subdomain) or the start of the path the secret. */
export function maskedHost(raw: string): string {
  try {
    const host = new URL(raw).hostname;
    const labels = host.split(".");
    return isIP(host.replace(/^\[|\]$/g, "")) || labels.length <= 2 ? host : `*.${labels.slice(-2).join(".")}`;
  } catch {
    return "";
  }
}

/** A name for people: one line, trimmed, never empty. */
export function cleanName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new Error("Give the Webhook a name, such as the system it feeds.");
  if (name.length > WEBHOOK_NAME_MAX) throw new Error(`The name can have at most ${WEBHOOK_NAME_MAX} characters.`);
  return name;
}

/** The events chosen, checked: only known ones, each once; none is allowed (a Webhook gets nothing until chosen). */
export function cleanEvents(raw: unknown): WebhookEvent[] {
  if (!Array.isArray(raw)) throw new Error("Choose the events as a list.");
  const out: WebhookEvent[] = [];
  for (const e of raw) {
    if (!WEBHOOK_EVENTS.includes(e as WebhookEvent)) throw new Error("That is not an event a Webhook can get.");
    if (!out.includes(e as WebhookEvent)) out.push(e as WebhookEvent);
  }
  return out;
}

/** How many Workflows, and how many Metrics, a Workspace Webhook can be narrowed to. */
export const WEBHOOK_FILTER_MAX = 100;

/** The Workflows or Metrics a Workspace Webhook is narrowed to, checked: whole numbers, each once, no more than the
 * limit, and every one of this Workspace (one that is not is refused in the same words as one that is not there). */
async function cleanOnly(ws: string, table: "workflows" | "metrics", raw: unknown): Promise<number[]> {
  const word = table === "workflows" ? "Workflows" : "Metrics";
  if (!Array.isArray(raw) || raw.length > WEBHOOK_FILTER_MAX) throw new Error(`Choose up to ${WEBHOOK_FILTER_MAX} ${word} from the list.`);
  if (!raw.every((id) => typeof id === "number" && Number.isSafeInteger(id) && id > 0)) throw new Error(`Choose ${word} from the list.`);
  const ids = [...new Set(raw as number[])];
  if (!ids.length) return [];
  const { data } = await db().from(table).select("id").eq("workspace_id", ws).in("id", ids).throwOnError();
  if ((data ?? []).length !== ids.length) throw new Forbidden(`One of those ${word} was not found.`);
  return ids;
}

/** What a Workspace Webhook is narrowed to, as the columns to write: only the parts that were given. */
async function filterColumns(ws: string, input: { onlyWorkflowIds?: unknown; onlyMetricIds?: unknown }): Promise<{ only_workflow_ids?: number[]; only_metric_ids?: number[] }> {
  return {
    ...(input.onlyWorkflowIds === undefined ? {} : { only_workflow_ids: await cleanOnly(ws, "workflows", input.onlyWorkflowIds) }),
    ...(input.onlyMetricIds === undefined ? {} : { only_metric_ids: await cleanOnly(ws, "metrics", input.onlyMetricIds) }),
  };
}

/** The address, checked as the shared outbound request judges it, in words for people: https only, no user or
 * password, no fragment, at most 2,000 characters, and a name that resolves only to public addresses unless the
 * operator named that exact host. Judged again at every send (ticket 3). */
export async function checkedAddress(raw: unknown, privateHosts: readonly string[]): Promise<string> {
  if (typeof raw !== "string") throw new Error("That is not an address.");
  const text = raw.trim();
  if (!text) throw new Error("Give the address to send to.");
  if (text.length > WEBHOOK_URL_MAX) throw new Error(`The address can have at most ${WEBHOOK_URL_MAX} characters.`);
  // Control characters and spaces are never part of an address; a URL parser would quietly drop some of them.
  if (/[\u0000- \u007f]/.test(text)) throw new Error("That is not an address.");
  const problem = outboundUrlProblem(text, { privateHosts });
  if (problem) throw new Error(problem);
  const url = new URL(text);
  if (url.hash || text.includes("#")) throw new Error("The address cannot hold a fragment (#).");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!isIP(host) && !privateHosts.includes(host.toLowerCase().replace(/\.$/, ""))) {
    let found: { address: string }[] = [];
    try { found = await mailHostResolver.lookup(host); } catch { /* the same words as an empty answer */ }
    if (!found.length) throw new Error("That address's name could not be found.");
    if (found.some((a) => privateAddress(a.address))) throw new Error("That address is inside this server's own network.");
  }
  return url.toString();
}

/** How `assertAnswersAsN8n` asks; a test hands in its own. */
export type AskAddress = typeof outboundRequest;

/** How long a Workspace waits between two checks of an n8n address. */
const ADDRESS_CHECK_WAIT_MS = 10_000;

/**
 * Lets one address check through, or refuses it: at most one per Workspace in `ADDRESS_CHECK_WAIT_MS`, and each takes one of
 * the day's Webhook sends, since it makes this server call an address a person typed. A refused check for the wait takes none.
 */
async function takeAddressCheck(workspaceId: string, sendsPerDay: number): Promise<void> {
  const wait = "An address was checked a moment ago. Wait a few seconds before trying again.";
  const since = new Date(Date.now() - ADDRESS_CHECK_WAIT_MS).toISOString();
  const day = new Date().toISOString().slice(0, 10);
  const recent = await db().from("webhook_send_days").select("day").eq("workspace_id", workspaceId).gte("checked_at", since).limit(1).throwOnError();
  if (recent.data?.length) throw new Error(wait);
  const slot = await db().rpc("take_webhook_send_slot", { p_workspace: workspaceId, p_cap: sendsPerDay }).throwOnError();
  if (slot.data !== true) throw new Error("This Workspace has reached today\u2019s limit of Webhook sends. Try again tomorrow.");
  // One statement, so of two checks at the same moment only one goes on.
  const claim = await db().from("webhook_send_days").update({ checked_at: new Date().toISOString() }).eq("workspace_id", workspaceId).eq("day", day).lt("checked_at", since).select("day").throwOnError();
  if (!claim.data?.length) throw new Error(wait);
}

/**
 * Refuses an address where no n8n answers, before a Webhook is made for it (Owners and Admins, with the checks of
 * `createWebhook`, so only an address a Webhook could send to is ever asked). One GET for a webhook path that cannot exist:
 * n8n says it is "not registered". Nothing of the Workspace goes along and nothing of the answer is shown. A Workspace that
 * already has its most Webhooks asks nothing, and checks are limited (`takeAddressCheck`).
 */
export async function assertAnswersAsN8n(actor: Actor, base: string, ask: AskAddress = outboundRequest): Promise<void> {
  assertManagesWebhooks(actor);
  await assertNotMadeUp(actor, "make a Webhook");
  await assertMayLeave(actor.workspaceId, "webhook");
  const rules = await webhookRules(actor.workspaceId);
  if (!rules.allowed) throw new Forbidden(rules.why ?? "Webhooks are not possible here.");
  // Counted as `create_webhook` counts (a trial's Personal Webhooks too), which still decides under its lock.
  const held = db().from("webhooks").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId);
  const { count } = await (rules.trial ? held : held.is("owner_id", null)).throwOnError();
  if ((count ?? 0) >= rules.maxWebhooks) throw new Error(tooMany(rules));
  const url = await checkedAddress(`${base}/webhook/ziffr-check-${randomUUID()}`, rules.privateHosts);
  await takeAddressCheck(actor.workspaceId, rules.sendsPerDay);
  const answer = await ask(new URL(url), { method: "GET", maxBytes: 4_000, deadlineMs: 6_000, privateHosts: rules.privateHosts }).catch(() => null);
  if (!answer) throw new Error("Ziffr could not reach that address, so no Webhook was made. Check your n8n\u2019s address and try again.");
  if (answer.status !== 404 || !answer.body.includes("not registered")) throw new Error("Something answers at that address, but it does not look like n8n, so no Webhook was made. Give your n8n\u2019s address alone, with nothing after it.");
}

/** The refusal when a Workspace holds its most Webhooks. */
const tooMany = (rules: WebhookRules) => `This ${rules.trial ? "trial" : "Workspace"} already has ${rules.maxWebhooks} Webhooks, the most it may. Delete one to add another.`;

/** A new secret: `whsec_` and 32 random bytes. */
export const newSecret = () => `whsec_${randomBytes(32).toString("base64url")}`;

/** Tells the other Owners that a Webhook changed, since it changes where the Workspace's data goes. Best effort: the
 * change has happened, so a failed notice never undoes it. The address is masked as everywhere else. */
async function tellOwners(actor: Actor, what: string, name: string, address: string): Promise<void> {
  try {
    const { data } = await db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId).eq("role", "owner");
    for (const o of data ?? []) {
      if (o.user_id === actor.personId) continue;
      await deliverNotice(actor.workspaceId, { recipientId: String(o.user_id), senderId: actor.personId, subject: `Webhook ${what}: ${name}`, text: `The Webhook "${name}" (${address}) was ${what}.`, link: "/connectors/going-out/webhooks" });
    }
  } catch (e) {
    console.error("Webhooks: could not tell the Owners:", (e as Error).message);
  }
}

/** One Webhook of the Workspace (a Workspace Webhook, or the Personal one of `owner`), its address opened and masked, or the refusal that does not say whether it exists. */
export async function findWebhook(actor: Actor, id: unknown, owner: string | null = null): Promise<{ row: Record<string, unknown>; address: string }> {
  if (typeof id !== "string" || !UUID.test(id)) throw new Forbidden(NOT_FOUND);
  const q = db().from("webhooks").select(WEBHOOK_COLUMNS).eq("id", id.toLowerCase()).eq("workspace_id", actor.workspaceId);
  const { data } = await (owner === null ? q.is("owner_id", null) : q.eq("owner_id", owner)).maybeSingle();
  if (!data) throw new Forbidden(NOT_FOUND);
  const [row] = await openRows("webhooks", actor.workspaceId, [data as Record<string, unknown>]);
  return { row, address: maskedHost(String(row.url ?? "")) };
}

/** Makes a Webhook (Owners and Admins; not in the demo; in a trial within its limits) and returns its id and its secret, which
 * is shown this once and never read back. The limit is checked in the database under a lock. */
export async function createWebhook(actor: Actor, input: { name: string; url: string; events?: string[]; onlyWorkflowIds?: number[]; onlyMetricIds?: number[] }): Promise<{ id: string; secret: string }> {
  assertManagesWebhooks(actor);
  await assertNotMadeUp(actor, "make a Webhook");
  if (typeof input !== "object" || input === null) throw new Error("That is not a Webhook.");
  // A Showcase Workspace makes none (a Practice Workspace's own person may, as the database also allows).
  await assertMayLeave(actor.workspaceId, "webhook");
  // A trial has smaller limits and no private hosts, and none at all where the operator switched them off (spec 0037).
  const rules = await webhookRules(actor.workspaceId);
  if (!rules.allowed) throw new Forbidden(rules.why ?? "Webhooks are not possible here.");
  const name = cleanName(input.name);
  const events = cleanEvents(input.events ?? []);
  const only = await filterColumns(actor.workspaceId, input);
  const url = await checkedAddress(input.url, rules.privateHosts);
  const id = randomUUID();
  const secret = newSecret();
  const sealed = await sealRow("webhooks", actor.workspaceId, { id, url, secret });
  const most = rules.maxWebhooks;
  const { data, error } = await db().rpc("create_webhook", { p_id: id, p_ws: actor.workspaceId, p_name: name, p_url: sealed.url, p_secret: sealed.secret, p_events: events, p_by: actor.personId, p_max: most, p_workflows: only.only_workflow_ids ?? [], p_metrics: only.only_metric_ids ?? [] });
  if (error || typeof data !== "string") {
    console.error("create_webhook failed:", error?.message ?? "no answer");
    throw new Error("The Webhook could not be saved. Try again in a moment.");
  }
  if (data === "limit") throw new Error(tooMany(rules));
  const address = maskedHost(url);
  await audit(actor, { kind: "webhook.created", object: { type: "webhook", id, name }, details: { address, events, ...filterDetails(only) } });
  await tellOwners(actor, "added", name, address);
  return { id, secret };
}

/** How many of the day's (UTC) Webhook sends the Workspace has used, for the Webhooks page: a count only (Owners and
 * Admins). In a trial it includes what deleted Workspaces of the trial sent, as the limit does. */
export async function webhookSendsToday(actor: Actor): Promise<number> {
  assertManagesWebhooks(actor);
  const day = new Date().toISOString().slice(0, 10);
  const [{ data }, { data: spent }] = await Promise.all([
    db().from("webhook_send_days").select("n").eq("workspace_id", actor.workspaceId).eq("day", day).maybeSingle().throwOnError(),
    db().rpc("trial_spent_since", { p_workspace: actor.workspaceId, p_kind: "webhook", p_since: `${day}T00:00:00Z` }).throwOnError(),
  ]);
  return Number(data?.n ?? 0) + Number(spent ?? 0);
}

/** The Workspace's Webhooks, newest first, the address masked and no secret (Owners and Admins). */
export async function listWebhooks(actor: Actor): Promise<WebhookInfo[]> {
  assertManagesWebhooks(actor);
  const { data } = await db().from("webhooks").select(WEBHOOK_COLUMNS).eq("workspace_id", actor.workspaceId).is("owner_id", null).order("created_at", { ascending: false });
  const rows = await openRows("webhooks", actor.workspaceId, (data ?? []) as Record<string, unknown>[]);
  const now = Date.now();
  return rows.map((r) => webhookInfo(r, now));
}

/** One stored Webhook as people read it: the address masked, never the secret. */
export function webhookInfo(r: Record<string, unknown>, now: number): WebhookInfo {
  return {
    id: String(r.id), name: String(r.name), address: maskAddress(String(r.url ?? "")), events: (r.events as WebhookEvent[]) ?? [],
    onlyWorkflowIds: ((r.only_workflow_ids as number[] | null) ?? []).map(Number), onlyMetricIds: ((r.only_metric_ids as number[] | null) ?? []).map(Number),
    enabled: !r.disabled_at, disabledReason: (r.disabled_reason as WebhookInfo["disabledReason"]) ?? null, disabledAt: (r.disabled_at as string | null) ?? null,
    replacingSecret: !!r.secret_previous_until && new Date(String(r.secret_previous_until)).getTime() > now,
    createdAt: String(r.created_at),
  };
}


// The filter as the Audit Log says it: ids only.
const filterDetails = (f: { only_workflow_ids?: number[]; only_metric_ids?: number[] }) => ({
  ...(f.only_workflow_ids ? { workflows: f.only_workflow_ids.map(String) } : {}), ...(f.only_metric_ids ? { metrics: f.only_metric_ids.map(String) } : {}),
});

/** Changes a Webhook's name, the events it gets or what it is narrowed to (Owners and Admins). */
export async function updateWebhook(actor: Actor, id: string, change: { name?: string; events?: string[]; onlyWorkflowIds?: number[]; onlyMetricIds?: number[] }): Promise<void> {
  assertManagesWebhooks(actor);
  if (typeof change !== "object" || change === null) throw new Error("That is not a change to a Webhook.");
  const { row, address } = await findWebhook(actor, id);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (change.name !== undefined) patch.name = cleanName(change.name);
  if (change.events !== undefined) patch.events = cleanEvents(change.events);
  const only = await filterColumns(actor.workspaceId, change);
  Object.assign(patch, only);
  const { data: changed, error } = await db().from("webhooks").update(patch).eq("id", String(row.id)).eq("workspace_id", actor.workspaceId).select("id");
  if (error) throw new Error("The Webhook could not be saved. Try again in a moment.");
  if (!changed?.length) throw new Forbidden(NOT_FOUND);
  const name = String(patch.name ?? row.name);
  await audit(actor, { kind: "webhook.changed", object: { type: "webhook", id: String(row.id), name }, details: { address, ...(patch.events ? { events: patch.events as string[] } : {}), ...(patch.name ? { from: String(row.name) } : {}), ...filterDetails(only) } });
  await tellOwners(actor, "changed", name, address);
}

/** Gives a Webhook a new secret (a Workspace Webhook, or the Personal one of `owner`) and returns it with the Webhook, shown this
 * once. For 24 hours the old one still signs beside it, so the receiver switches without a gap; replacing again within them
 * ends the older one at once, since only one previous secret is kept. */
export async function rotateSecret(actor: Actor, id: string, owner: string | null): Promise<{ secret: string; row: Record<string, unknown>; address: string }> {
  const { row, address } = await findWebhook(actor, id, owner);
  const { data } = await db().from("webhooks").select("secret").eq("id", String(row.id)).eq("workspace_id", actor.workspaceId).maybeSingle();
  const [current] = await openRows("webhooks", actor.workspaceId, data ? [{ id: String(row.id), secret: data.secret as string }] : []);
  // A secret that does not open cannot go on signing: the new one stands alone.
  const old = typeof current?.secret === "string" && current.secret.startsWith("whsec_") ? current.secret : null;
  const secret = newSecret();
  const sealed = await sealRow("webhooks", actor.workspaceId, { id: String(row.id), secret, secret_previous: old });
  const until = new Date(Date.now() + WEBHOOK_SECRET_OVERLAP_HOURS * 3_600_000).toISOString();
  const q = db().from("webhooks").update({ secret: sealed.secret, secret_previous: old ? sealed.secret_previous : null, secret_previous_until: old ? until : null, updated_at: new Date().toISOString() }).eq("id", String(row.id)).eq("workspace_id", actor.workspaceId).eq("secret", String(data?.secret));
  const { data: updated, error } = await (owner === null ? q.is("owner_id", null) : q.eq("owner_id", owner)).select("id");
  if (error) throw new Error("The secret could not be replaced. Try again in a moment.");
  // Replaced at the same moment by someone else (or deleted): the secret shown here would never sign, so none is shown.
  if (!updated?.length) throw new Error("The Webhook changed at the same moment. Look at it again and replace the secret once more.");
  return { secret, row, address };
}

/** Replaces a Webhook's secret (Owners and Admins) and returns the new one, shown this once. */
export async function replaceWebhookSecret(actor: Actor, id: string): Promise<{ secret: string }> {
  assertManagesWebhooks(actor);
  const { secret, row, address } = await rotateSecret(actor, id, null);
  await audit(actor, { kind: "webhook.secret_replaced", object: { type: "webhook", id: String(row.id), name: String(row.name) }, details: { address } });
  await tellOwners(actor, "given a new secret", String(row.name), address);
  return { secret };
}

/** Switches a Webhook on or off (a Workspace Webhook, or the Personal one of `owner`); null when it was so already. Off drops what waits to be sent, so that switching on again resends nothing. */
export async function switchWebhook(actor: Actor, id: string, enabled: boolean, owner: string | null = null): Promise<{ row: Record<string, unknown>; address: string } | null> {
  if (typeof enabled !== "boolean") throw new Error("A Webhook is switched on or off.");
  const { row, address } = await findWebhook(actor, id, owner);
  if (enabled) await assertMayLeave(actor.workspaceId, "webhook");
  if (!!row.disabled_at === !enabled) return null;
  const patch = enabled ? { disabled_at: null, disabled_reason: null, failing_since: null, failure_count: 0 } : { disabled_at: new Date().toISOString(), disabled_reason: "owner" };
  const q = db().from("webhooks").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", String(row.id)).eq("workspace_id", actor.workspaceId);
  const { data: changed, error } = await (owner === null ? q.is("owner_id", null) : q.eq("owner_id", owner)).select("id");
  if (error) throw new Error("The Webhook could not be saved. Try again in a moment.");
  if (!changed?.length) throw new Forbidden(NOT_FOUND);
  if (!enabled) await db().from("webhook_sends").update({ state: "dropped", claimed_at: null }).eq("webhook_id", String(row.id)).eq("workspace_id", actor.workspaceId).in("state", ["queued", "retrying"]);
  return { row, address };
}

/** Switches a Webhook on or off (Owners and Admins). Off keeps it and stops what is sent; on again resends nothing. */
export async function setWebhookEnabled(actor: Actor, id: string, enabled: boolean): Promise<void> {
  assertManagesWebhooks(actor);
  const done = await switchWebhook(actor, id, enabled);
  if (!done) return;
  await audit(actor, { kind: enabled ? "webhook.switched_on" : "webhook.switched_off", object: { type: "webhook", id: String(done.row.id), name: String(done.row.name) }, details: { address: done.address } });
  await tellOwners(actor, enabled ? "switched on" : "switched off", String(done.row.name), done.address);
}

/** Deletes a Webhook (Owners and Admins): nothing more is sent to it. */
export async function deleteWebhook(actor: Actor, id: string): Promise<void> {
  assertManagesWebhooks(actor);
  const { row, address } = await findWebhook(actor, id);
  const { data, error } = await db().from("webhooks").delete().eq("id", String(row.id)).eq("workspace_id", actor.workspaceId).select("id");
  if (error) throw new Error("The Webhook could not be removed. Try again in a moment.");
  if (!data?.length) throw new Forbidden(NOT_FOUND);
  await audit(actor, { kind: "webhook.deleted", object: { type: "webhook", id: String(row.id), name: String(row.name) }, details: { address } });
  await tellOwners(actor, "deleted", String(row.name), address);
}
