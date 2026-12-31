// Run now on a Feed (GLOSSARY: Feed, Run now; spec 0149): Ziffr calls the Feed's automation once, signed the way Webhooks
// are, with `value.update_requested`. SECURITY: the address and the signing secret are the Workspace's own, sealed, and
// only Owners and Admins set or see the address; the call leaves only through `outboundRequest` (https, no private host);
// a Feed is run at most once in 10 minutes, the mark taken in the database before the call.
import { randomBytes } from "node:crypto";
import { Refused, type Actor, type FeedActor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { linkTo } from "./deliveries";
import { refuseInDemo } from "./demo";
import { DEMO_WORKSPACE_ID } from "./team";
import { recordAudit } from "./audit-log";
import { visibleMetricIds } from "./access";
import { getOrdinaryMetrics } from "./workspace-data";
import { openFeedRequest } from "./feed-run-request";
import { assertManagesFeeds, forgetFeedRunSecret, liveFeed } from "./feeds";
import { outboundRequest, outboundUrlProblem } from "./outbound-request";
import { periodStart } from "./periods";
import { openRows, sealRow } from "./sealed-columns";
import type { Period } from "./types";
import { announceJourney } from "./webhook-announce";
import { buildJourneyMessage } from "./webhook-messages";
import { signWebhookBody } from "./webhook-send";
import { webhookRules } from "./webhook-trial";
import { workspaceToday } from "./workspace-clock";
import { yearStartFor } from "./fiscal-year";

/** How long a Feed must rest between two runs started from Ziffr. */
export const FEED_RUN_REST_MS = 10 * 60_000;
/** After this long without the Feed's Access Key being used, "nothing arrived" is said. */
const ARRIVAL_MS = 5 * 60_000;

/** How the last Run now of a Feed stands. */
export type FeedRunState = "never" | "failed" | "asked" | "arrived" | "nothing";
/** What an Owner or Admin sees of a Feed's Run now. SECURITY: never the secret. */
export type FeedRunInfo = { url: string; state: FeedRunState; asked_at: string | null; failure: string | null; listened: boolean; /** An address the Feed Key suggested, waiting for an Owner or Admin; empty if none. */ suggested: string; /** Whether a download has made a signing secret; the secret itself never leaves this way. */ hasSecret: boolean };

type Row = { feed_id: string; workspace_id: string; url: string | null; secret: string | null; ask_path: string | null; suggested_url: string | null; asked_at: string | null; failure: string | null };

async function rowOf(ws: string, feedId: string): Promise<Row | null> {
  const { data, error } = await db().from("feed_runs").select("feed_id, workspace_id, url, secret, ask_path, suggested_url, asked_at, failure").eq("workspace_id", ws).eq("feed_id", feedId);
  if (error) throw new Error("The Feed could not be read.", { cause: error });
  const [row] = await openRows("feed_runs", ws, (data ?? []) as Row[]);
  return row ?? null;
}

async function ensureRow(ws: string, feedId: string): Promise<void> {
  const { error } = await db().from("feed_runs").upsert({ feed_id: feedId, workspace_id: ws }, { onConflict: "feed_id", ignoreDuplicates: true });
  if (error) throw new Error("The Feed could not be saved.", { cause: error });
}

async function write(ws: string, feedId: string, values: Record<string, unknown>): Promise<void> {
  const changes = await sealRow("feed_runs", ws, { feed_id: feedId, ...values });
  const { error } = await db().from("feed_runs").update({ ...changes, updated_at: new Date().toISOString() }).eq("workspace_id", ws).eq("feed_id", feedId);
  if (error) throw new Error("The Feed could not be saved.", { cause: error });
}

/** The Feed's signing secret, made on first need and kept, so that every download checks the same one. SECURITY: for the
 * downloaded file only, which only Owners and Admins get. */
export async function feedSigningSecret(actor: Actor, feedId: string): Promise<string> {
  assertManagesFeeds(actor);
  await liveFeed(actor.workspaceId, feedId);
  const ws = actor.workspaceId;
  await ensureRow(ws, feedId);
  const kept = (await rowOf(ws, feedId))?.secret;
  if (kept) return kept;
  // Only where none is there yet: two downloads at once end up with one secret.
  const row = await sealRow("feed_runs", ws, { feed_id: feedId, secret: randomBytes(32).toString("hex") });
  const { error } = await db().from("feed_runs").update({ secret: row.secret }).eq("workspace_id", ws).eq("feed_id", feedId).is("secret", null);
  if (error) throw new Error("The Feed could not be saved.", { cause: error });
  const secret = (await rowOf(ws, feedId))?.secret;
  if (!secret) throw new Error("The Feed could not be saved.");
  return secret;
}

/** "Replace the secret" (Owners and Admins): the old one stops counting at once; the automation is downloaded again. */
export async function replaceFeedRunSecret(actor: Actor, feedId: string): Promise<void> {
  // Owners and Admins in person: refuses keys (and so assistants) and the demo.
  assertManagesFeeds(actor);
  const feed = await liveFeed(actor.workspaceId, feedId);
  await forgetFeedRunSecret(actor.workspaceId, feed.person_id);
  await audit(actor, { kind: "feed.run_secret_replaced", object: { type: "feed", id: feed.person_id, name: feed.name } });
}

/** The path of the Feed's "Ziffr asks" webhook from its last download, or null. */
export async function feedAskPath(actor: Actor, feedId: string): Promise<string | null> {
  assertManagesFeeds(actor);
  return (await rowOf(actor.workspaceId, feedId))?.ask_path ?? null;
}

/** Keeps what a download says about "Ziffr asks": its path and, where Ziffr knows the automation server, the address.
 * An address a person pasted is never replaced. */
export async function keepFeedAskAddress(actor: Actor, feedId: string, path: string, url: string): Promise<void> {
  assertManagesFeeds(actor);
  const ws = actor.workspaceId;
  await ensureRow(ws, feedId);
  const row = await rowOf(ws, feedId);
  const fill = url && !row?.url && !outboundUrlProblem(url, { privateHosts: (await webhookRules(ws)).privateHosts });
  await write(ws, feedId, { ask_path: path, ...(fill ? { url: new URL(url).href } : {}) });
}

/** Sets or clears where the Feed's automation is called (Owners and Admins). */
export async function setFeedRunAddress(actor: Actor, feedId: string, address: string): Promise<void> {
  assertManagesFeeds(actor);
  const ws = actor.workspaceId;
  const feed = await liveFeed(ws, feedId);
  const url = await checkedAddress(ws, address);
  await ensureRow(ws, feed.person_id);
  const same = url && (await rowOf(ws, feed.person_id))?.suggested_url === url;
  await write(ws, feed.person_id, { url: url || null, failure: null, ...(same ? { suggested_url: null } : {}) });
  await audit(actor, { kind: "feed.run_address", object: { type: "feed", id: feed.person_id, name: feed.name } });
}

/**
 * The Stack Helper's part (spec 0149): the Feed's own Feed Key suggests where its automation is called. SECURITY: a
 * suggestion is never called; only a signed-in Owner or Admin makes it the address (acceptFeedRunAddress). The answer
 * is the same whether an address is set or not, so a leaked key learns nothing.
 */
export async function suggestFeedRunAddress(feed: FeedActor, address: string): Promise<{ suggested: true }> {
  const ws = feed.workspaceId;
  // SECURITY: characters nobody can see (control, bidi, zero-width) would let a suggestion read as another address.
  if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(String(address ?? "").trim())) throw new Refused("That address holds characters that cannot be seen.");
  const url = await checkedAddress(ws, address);
  if (!url) throw new Refused("Send an address.");
  const target = await liveFeed(ws, feed.feedId);
  await ensureRow(ws, target.person_id);
  const row = await rowOf(ws, target.person_id);
  // Sending the same again changes nothing and fills no Audit Log.
  if (row?.url === url || row?.suggested_url === url) return { suggested: true };
  await write(ws, target.person_id, { suggested_url: url });
  await recordAudit(ws, target.person_id, { kind: "feed.run_address_suggested", object: { type: "feed", id: target.person_id, name: target.name } });
  return { suggested: true };
}

/** Makes the suggestion the Feed's address. `seen` is the address the person read: a newer suggestion is not accepted unseen. */
export async function acceptFeedRunAddress(actor: Actor, feedId: string, seen: string): Promise<void> {
  // Owners and Admins in person: refuses keys (and so assistants) and the demo.
  assertManagesFeeds(actor);
  const ws = actor.workspaceId;
  const feed = await liveFeed(ws, feedId);
  const suggested = (await rowOf(ws, feed.person_id))?.suggested_url;
  if (!suggested || suggested !== String(seen)) throw new Refused("The suggestion has changed. Look at it again.");
  const url = await checkedAddress(ws, suggested);
  await write(ws, feed.person_id, { url, suggested_url: null, failure: null });
  await audit(actor, { kind: "feed.run_address", object: { type: "feed", id: feed.person_id, name: feed.name }, details: { accepted: true } });
}

/** Drops the suggestion; the address stays as it was. */
export async function dismissFeedRunSuggestion(actor: Actor, feedId: string): Promise<void> {
  // Owners and Admins in person: refuses keys (and so assistants) and the demo.
  assertManagesFeeds(actor);
  const ws = actor.workspaceId;
  const feed = await liveFeed(ws, feedId);
  if (!(await rowOf(ws, feed.person_id))?.suggested_url) return;
  await write(ws, feed.person_id, { suggested_url: null });
  await audit(actor, { kind: "feed.run_address_dismissed", object: { type: "feed", id: feed.person_id, name: feed.name } });
}

/** An address passed through the outbound checks, in its parsed form; empty stays empty. SECURITY: what is stored, shown,
 * compared and called is this one form, so a look-alike host shows as what it is (`xn--`). */
async function checkedAddress(ws: string, address: string): Promise<string> {
  const url = String(address ?? "").trim();
  if (url.length > 2000) throw new Refused("That address is too long.");
  const problem = url ? outboundUrlProblem(url, { privateHosts: (await webhookRules(ws)).privateHosts }) : null;
  if (problem) throw new Refused(problem);
  return url ? new URL(url).href : "";
}

/** Whether a Workspace Webhook listens for `value.update_requested`, so a run can be heard without an address. */
export async function runIsListened(ws: string): Promise<boolean> {
  const { data } = await db().from("webhooks").select("id").eq("workspace_id", ws).is("owner_id", null).is("disabled_at", null).contains("events", ["value.update_requested"]).limit(1);
  return !!data?.length;
}

async function metricsOfFeed(ws: string, feedId: string): Promise<{ id: number; period: Period }[]> {
  const { data: tokens } = await db().from("tokens").select("metric_id").eq("submitter_id", feedId).is("stands_in_for", null);
  const ids = (tokens ?? []).map((t) => Number(t.metric_id));
  if (!ids.length) return [];
  const { data } = await db().from("metrics").select("id, period").eq("workspace_id", ws).in("id", ids).is("archived_at", null).is("formula", null).order("id").limit(500);
  return (data ?? []) as { id: number; period: Period }[];
}

/** Whether a run of this Feed can be heard by anything: an address, or a listening Workspace Webhook. */
export async function canStartFeed(ws: string, feedId: string): Promise<boolean> {
  return !!(await rowOf(ws, feedId))?.url || (await runIsListened(ws));
}

/** Calls the Feed's automation once. SECURITY: no role is checked here; the caller has: an Owner or Admin (`runFeedNow`),
 * or someone who may send an Update Request for a Metric this Feed sends. Returns false when the Feed rests.
 * `only` are the Metrics that person was authorised for: nothing else is announced or named. The run itself brings
 * all the Feed's Metrics, so all are covered and their early values stay Provisional. */
export async function startFeed(actor: Actor, feedId: string, only?: number[]): Promise<boolean> {
  const ws = actor.workspaceId;
  refuseInDemo(actor);
  const feed = await liveFeed(ws, feedId);
  const rules = await webhookRules(ws);
  if (!rules.allowed) throw new Refused(rules.why ?? "This Workspace cannot call other systems.");
  const listened = await runIsListened(ws);
  await ensureRow(ws, feedId);
  const row = await rowOf(ws, feedId);
  if (!row?.url && !listened) throw new Refused("Set the address of this Feed's automation first.");
  const all = await metricsOfFeed(ws, feedId);
  const metrics = only ? all.filter((m) => only.includes(m.id)) : all;
  if (!metrics.length) throw new Refused("This Feed sends no Metric yet.");
  const now = new Date();
  const { data: claimed, error } = await db().from("feed_runs").update({ asked_at: now.toISOString(), asked_by: actor.personId, failure: null })
    .eq("workspace_id", ws).eq("feed_id", feedId).or(`asked_at.is.null,asked_at.lt.${new Date(now.getTime() - FEED_RUN_REST_MS).toISOString()}`).select("feed_id");
  if (error) throw new Error("The Feed could not be run.", { cause: error });
  if (!claimed?.length) return false;
  // Before the call, so that the first value to arrive is already early. An Update Request's own asks are already there.
  await openFeedRequest(actor, all, !!only);
  const today = await workspaceToday(ws);
  const first = { id: metrics[0].id, period: periodStart(today, metrics[0].period, await yearStartFor(ws, metrics[0].period)) };
  for (const m of metrics) {
    const period = periodStart(today, m.period, await yearStartFor(ws, m.period));
    await announceJourney("value.update_requested", m.id, period, { personId: feedId, source: { type: "app" } });
  }
  if (row?.url) {
    const failure = await callFeed(ws, row.url, row.secret, first, feed.name);
    if (failure) await write(ws, feedId, { failure });
  }
  await audit(actor, { kind: "feed.run", object: { type: "feed", id: feed.person_id, name: feed.name } });
  return true;
}

async function callFeed(ws: string, url: string, secret: string | null, metric: { id: number; period: string }, feedName: string): Promise<string | null> {
  if (!secret) return "Download the Feed's automation again: it carries the secret it checks.";
  const { privateHosts } = await webhookRules(ws);
  const problem = outboundUrlProblem(url, { privateHosts });
  if (problem) return problem;
  const eventId = `evt_${randomBytes(16).toString("hex")}`;
  const body = JSON.stringify(buildJourneyMessage("value.update_requested", { metric: { id: metric.id }, period: metric.period, feed: { name: feedName }, link: linkTo(`/metrics/${metric.id}`) }, { eventId, createdAt: new Date().toISOString(), workspaceId: ws, source: { type: "app" } }));
  const timestamp = Math.floor(Date.now() / 1000);
  try {
    const res = await outboundRequest(new URL(url), {
      method: "POST", body, maxBytes: 64 * 1024, privateHosts,
      headers: { "content-type": "application/json", "x-ziffr-timestamp": String(timestamp), "x-ziffr-signature": signWebhookBody([secret], timestamp, body), "x-ziffr-event": "value.update_requested", "x-ziffr-delivery": eventId },
    });
    return res.status >= 200 && res.status < 300 ? null : `The address answered ${res.status}. Check that the automation is switched on and that this is its "Ziffr asks" address.`;
  } catch {
    return "The address could not be reached. Check that it is right and that the automation server is running.";
  }
}

/** Run now on a Feed (Owners and Admins). Refused when it was run less than 10 minutes ago. */
export async function runFeedNow(actor: Actor, feedId: string): Promise<void> {
  assertManagesFeeds(actor);
  await liveFeed(actor.workspaceId, feedId);
  if (!(await startFeed(actor, feedId))) throw new Refused("This Feed was run less than 10 minutes ago. Try again shortly.");
}

/** Run now of each Feed, for its row and its Metrics' Quick Look (Owners and Admins). */
export async function feedRuns(actor: Actor, feedIds: string[]): Promise<Record<string, FeedRunInfo>> {
  assertManagesFeeds(actor);
  const ws = actor.workspaceId;
  if (!feedIds.length) return {};
  const [{ data, error }, { data: keys }, listened] = await Promise.all([
    db().from("feed_runs").select("feed_id, url, secret, suggested_url, asked_at, failure").eq("workspace_id", ws).in("feed_id", feedIds.slice(0, 500)),
    db().from("access_keys").select("feed_id, last_used_at").eq("workspace_id", ws).in("feed_id", feedIds.slice(0, 500)),
    runIsListened(ws),
  ]);
  if (error) throw new Error("The Feeds could not be read.", { cause: error });
  // SECURITY: only whether there is a secret; it is not opened.
  const withSecret = new Set((data ?? []).filter((r) => r.secret).map((r) => r.feed_id as string));
  const rows = await openRows("feed_runs", ws, (data ?? []).map((r) => ({ ...r, secret: null })) as { feed_id: string; url: string | null; suggested_url: string | null; asked_at: string | null; failure: string | null }[]);
  return Object.fromEntries(feedIds.map((id) => {
    const row = rows.find((r) => r.feed_id === id);
    const asked = row?.asked_at ?? null;
    const arrived = !!asked && (keys ?? []).some((k) => k.feed_id === id && k.last_used_at && Date.parse(String(k.last_used_at)) >= Date.parse(asked));
    const state: FeedRunState = !asked ? "never" : row?.failure ? "failed" : arrived ? "arrived" : Date.now() - Date.parse(asked) > ARRIVAL_MS ? "nothing" : "asked";
    return [id, { url: row?.url ?? "", state, asked_at: asked, failure: row?.failure ?? null, listened, suggested: row?.suggested_url ?? "", hasSecret: withSecret.has(id) }];
  }));
}

/** A Feed of one Metric that can be run from its Quick Look. SECURITY: no address and no secret. */
export type MetricFeedRun = { feedId: string; name: string; state: FeedRunState; asked_at: string | null; failure: string | null; /** A suggested address waits on the Feed. */ waiting: boolean };

/** The Feeds that send this Metric and can be run, for its Quick Look: empty for anyone but an Owner or Admin who sees it. */
export async function feedRunsOfMetric(actor: Actor, slug: string): Promise<MetricFeedRun[]> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin") || actor.workspaceId === DEMO_WORKSPACE_ID) return [];
  const ws = actor.workspaceId;
  const metrics = await getOrdinaryMetrics(ws);
  const metric = metrics.find((m) => m.slug === String(slug));
  if (!metric || metric.archived_at || metric.formula || !(await visibleMetricIds(ws, actor.personId, metrics)).has(metric.id)) return [];
  const { data: tokens } = await db().from("tokens").select("submitter_id").eq("workspace_id", ws).eq("metric_id", metric.id).is("stands_in_for", null);
  const senders = [...new Set((tokens ?? []).map((t) => String(t.submitter_id)))];
  if (!senders.length) return [];
  const { data: feeds } = await db().from("feeds").select("person_id, name").eq("workspace_id", ws).in("person_id", senders).is("deleted_at", null).eq("keyless", false).order("created_at");
  const runs = await feedRuns(actor, (feeds ?? []).map((f) => String(f.person_id)));
  return (feeds ?? []).flatMap((f) => {
    const r = runs[String(f.person_id)];
    return r && (r.url || r.listened || r.suggested) ? [{ feedId: String(f.person_id), name: String(f.name), state: r.state, asked_at: r.asked_at, failure: r.failure, waiting: !!r.suggested }] : [];
  });
}
