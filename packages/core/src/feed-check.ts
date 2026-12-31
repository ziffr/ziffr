// Check my setup (spec 0130, decision 4; GLOSSARY: Feed Check, Feed, Feed Key, Metric): what an Owner or Admin sees when they ask
// whether a Feed is ready: which Metrics it should fill and which it does, which keys it has and whether the Feed has called, and
// what to do next, in plain words. It reads and sends no value and changes nothing.
// Security: Owners and Admins only, never through a key, never in the demo (assertManagesFeeds); another Workspace's Feed id is the
// same refusal as a missing one (liveFeed). A pasted Feed Key is compared with the stored hash of this Feed's keys and kept nowhere:
// not in the answer, an audit event, an error or the rate notes; a key that is not one of this Feed's keys gets one answer whatever
// Feed it belongs to, and such answers are counted per person and per Workspace. The result holds names, slugs, periods, figure
// texts, key names, prefixes, dates and states: never a key secret or hash, a value, a person, or a Metric the person may not change
// (that one is a number in `more`).
import { timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { Refused, type Actor } from "./actor";
import { audit } from "./audit-log";
import { assertManagesFeeds, liveFeed } from "./feeds";
import { editableMetric } from "./metrics";
import { normalizeMetric } from "./metric-row";
import { hash } from "./internal/key-store";
import { ADDRESS_WAITING, feedTimings, UNCHECKED_TIMING } from "./feed-frequency";
import { feedScheduleOf } from "./feed-schedule";
import { scheduleSentence } from "./feed-schedule-rules";
import { IDEMPOTENCY_HOURS } from "./api-submissions";
import { templateFigureNames, templateUsesFeedSchedule, templateSheetOf } from "./feed-template-download";
import { missingSheet, readsCells } from "./feed-template-slots";
import type { Metric, Period } from "./types";

/** Checks one person may run in a minute. */
export const FEED_CHECKS_PER_MINUTE = 30;
/** Pasted keys that were not one of the Feed's keys one person may have answered in an hour. */
export const WRONG_KEYS_PER_PERSON_PER_HOUR = 10;
/** The same for a whole Workspace, so a team cannot spread guesses over its people. */
export const WRONG_KEYS_PER_WORKSPACE_PER_HOUR = 30;
/** The most Metrics one check names; more are counted in `more`. */
export const FEED_CHECK_METRICS_MAX = 200;

/** The shape of a Feed Key: `zk_`, 12 hexadecimal characters, `_`, 43 characters. The browser checks it before sending. */
export const FEED_KEY_SHAPE = /^zk_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/;

/** The slug the templates take. */
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;

/** What the check found out about a pasted key: this Feed's key (valid, revoked, ended) or "unknown" (not one of this Feed's keys, for any reason). */
export type PastedKeyAnswer = { answer: "matches"; name: string; expiresOn: string } | { answer: "revoked" | "ended" | "unknown" };

/** A Metric of the Feed as the check shows it, with what is wrong and what to do. */
export type FeedCheckMetric = { id: number; name: string; slug: string; period: Period; figure: string | null; state: "ready" | "not_linked" | "api_off" | "derived" | "slug_odd" | "figure_unread"; fix: string };

/** The answer of a check: all words and counts, no secret, no value (a test serialises it). */
export type FeedCheck = {
  feed: { id: string; name: string; updateMode: "events" | "state" };
  keys: { name: string; prefix: string; expiresOn: string; state: "active" | "ended" | "revoked"; lastUsedAt: string | null; lastStatus: number | null }[];
  /** Only when a key was pasted. */
  pastedKey: PastedKeyAnswer | null;
  lastCall: { at: string; outcome: "unchanged" | "changed" | "refused" | null } | null;
  metrics: FeedCheckMetric[];
  /** Metrics that count for this Feed but that this person may not change: a number only, never named. */
  more: number;
  notes: { level: "ok" | "todo" | "wrong"; text: string }[];
};

/** Said when a limit is reached (a Refused, so the person is told in these words); the words never repeat what was pasted. */
export class FeedCheckSlowDown extends Refused {
  constructor(seconds: number) {
    super(`Slow down, try again in ${seconds < 60 ? `${seconds} second${seconds === 1 ? "" : "s"}` : seconds <= 90 ? "a minute" : `${Math.ceil(seconds / 60)} minutes`}.`);
    this.name = "FeedCheckSlowDown";
  }
}

/** Asks the database for the limit's answer: 0 when a call may go ahead, else the seconds to wait. A database that does not answer lets nothing through. */
async function admit(actor: Actor, personScope: boolean, kind: "check" | "wrong", limit: number, windowSeconds: number, take: boolean): Promise<number> {
  const { data, error } = await db().rpc("feed_check_admit", { p_workspace: actor.workspaceId, p_person: personScope ? actor.personId : null, p_kind: kind, p_limit: limit, p_window: windowSeconds, p_take: take });
  if (error || typeof data !== "number") throw new Error("The check is not available right now. Try again in a moment.");
  return data;
}

/** Trims a pasted key and drops a leading "Bearer " (people copy the whole header value from n8n). */
export function stripBearer(raw: string): string {
  return raw.trim().replace(/^Bearer\s+/i, "").trim();
}

/** Compares a pasted key with the stored hashes of this Feed's keys. Nothing of the key is kept; any key that is not one of this Feed's is "unknown". */
async function answerPastedKey(actor: Actor, feedId: string, pasted: string): Promise<PastedKeyAnswer> {
  // A place is taken before the key is compared (one step under one lock, against the person's and the Workspace's limit), and given back on a match.
  const { data: taken, error } = await db().rpc("feed_check_wrong_take", { p_workspace: actor.workspaceId, p_person: actor.personId, p_person_limit: WRONG_KEYS_PER_PERSON_PER_HOUR, p_workspace_limit: WRONG_KEYS_PER_WORKSPACE_PER_HOUR, p_window: 3600 });
  const row = Array.isArray(taken) ? taken[0] : null;
  if (error || !row || typeof row.wait !== "number") throw new Error("The check is not available right now. Try again in a moment.");
  if (row.wait > 0) throw new FeedCheckSlowDown(row.wait);
  const callId = row.call_id as number;
  let found: PastedKeyAnswer | null = null;
  const m = FEED_KEY_SHAPE.test(pasted) ? /^zk_([0-9a-f]{12})_/.exec(pasted) : null;
  if (m) {
    const { data: k } = await db().from("access_keys").select("name, secret_hash, expires_on, revoked_at").eq("prefix", m[1]).eq("feed_id", feedId).eq("workspace_id", actor.workspaceId).maybeSingle();
    if (k) {
      const given = Buffer.from(hash(pasted), "hex");
      const stored = Buffer.from(String(k.secret_hash), "hex");
      if (given.length === stored.length && timingSafeEqual(given, stored)) {
        const today = new Date().toISOString().slice(0, 10);
        found = k.revoked_at ? { answer: "revoked" } : String(k.expires_on) < today ? { answer: "ended" } : { answer: "matches", name: String(k.name), expiresOn: String(k.expires_on) };
      }
    }
  }
  if (found) {
    await db().rpc("feed_check_wrong_give_back", { p_workspace: actor.workspaceId, p_person: actor.personId, p_call: callId });
    return found;
  }
  // The place stays taken, so guessing is slowed down; the answer is the same whatever Feed the key belongs to.
  return { answer: "unknown" };
}

const day = (iso: string) => iso.slice(0, 10);

/** The words for a Metric that is not ready, naming what to open. */
function fixFor(state: FeedCheckMetric["state"], name: string, feed: string): string {
  switch (state) {
    case "not_linked": return `Open “${name}”, then Who submits, and add ${feed}.`;
    case "api_off": return `Open “${name}”, then its Sources, and switch on API and Feeds; the Feed cannot see it until then.`;
    case "derived": return `“${name}” is worked out from other Metrics and takes no values. Take it out of what ${feed} fills, or make it a plain Metric.`;
    case "figure_unread": return `The figure of “${name}” is not one the template reads. Pick one of the template’s figures for it under ${feed}, or download the template again.`;
    case "slug_odd": return `“${name}” has an address the templates refuse (letters, digits and hyphens, at most 100). Rename the Metric.`;
    default: return "";
  }
}

/** Runs Check my setup for a Feed (Owners and Admins). `options.key` is a Feed Key the person pasted to find out whether it is one of this Feed's keys. */
export async function checkFeedSetup(actor: Actor, feedId: string, options: { key?: string } = {}): Promise<FeedCheck> {
  assertManagesFeeds(actor);
  const feed = await liveFeed(actor.workspaceId, String(feedId));
  const wait = await admit(actor, true, "check", FEED_CHECKS_PER_MINUTE, 60, true);
  if (wait > 0) throw new FeedCheckSlowDown(wait);
  const pasted = typeof options?.key === "string" ? stripBearer(options.key) : "";
  const pastedKey = pasted ? await answerPastedKey(actor, feed.person_id, pasted.slice(0, 200)) : null;

  const ws = actor.workspaceId;
  const [{ data: f }, { data: keyRows }, { data: tokens }, { data: expected }, { data: figures }, schedule] = await Promise.all([
    db().from("feeds").select("update_mode, last_call_outcome").eq("workspace_id", ws).eq("person_id", feed.person_id).single(),
    db().from("access_keys").select("id, name, prefix, expires_on, revoked_at, last_used_at").eq("workspace_id", ws).eq("feed_id", feed.person_id).order("id", { ascending: false }),
    db().from("tokens").select("metric_id").eq("workspace_id", ws).eq("submitter_id", feed.person_id).is("stands_in_for", null),
    db().from("feed_expected_metrics").select("metric_id, template_id").eq("workspace_id", ws).eq("feed_id", feed.person_id),
    db().from("feed_metric_figures").select("metric_id, figure").eq("workspace_id", ws).eq("feed_id", feed.person_id),
    feedScheduleOf(actor, feed.person_id),
  ]);
  const keyIds = (keyRows ?? []).map((k) => k.id as number);
  // The last status of each key's most recent call (never a body), and whether a refused batch is still kept under its Idempotency-Key.
  const since = new Date(Date.now() - IDEMPOTENCY_HOURS * 3_600_000).toISOString();
  const [{ data: logRows }, { count: kept }] = keyIds.length ? await Promise.all([
    db().from("access_log").select("key_id, status").in("key_id", keyIds).order("at", { ascending: false }).limit(100),
    db().from("api_idempotency").select("key_id", { count: "exact", head: true }).in("key_id", keyIds).gte("created_at", since).gte("status", 400),
  ]) : [{ data: [] as { key_id: number; status: number }[] }, { count: 0 }];
  const today = new Date().toISOString().slice(0, 10);
  const keys = (keyRows ?? []).map((k) => ({
    name: String(k.name), prefix: String(k.prefix), expiresOn: String(k.expires_on),
    state: (k.revoked_at ? "revoked" : String(k.expires_on) < today ? "ended" : "active") as "active" | "ended" | "revoked",
    lastUsedAt: (k.last_used_at as string | null) ?? null,
    lastStatus: ((logRows ?? []).find((r) => r.key_id === k.id)?.status as number | undefined) ?? null,
  }));
  const lastAt = keys.map((k) => k.lastUsedAt).filter((x): x is string => !!x).sort().at(-1) ?? null;
  const outcome = f?.last_call_outcome === "unchanged" || f?.last_call_outcome === "changed" || f?.last_call_outcome === "refused" ? (f.last_call_outcome as "unchanged" | "changed" | "refused") : null;
  const lastCall = lastAt ? { at: lastAt, outcome } : null;

  // The Metrics the Feed submits to and those it was meant to fill; one the person may not change is counted, never named.
  const submits = new Set((tokens ?? []).map((t) => t.metric_id as number));
  const wanted = new Set((expected ?? []).map((e) => e.metric_id as number));
  const ids = [...new Set([...submits, ...wanted])].sort((a, b) => a - b);
  const read = ids.slice(0, FEED_CHECK_METRICS_MAX);
  const found = await Promise.all(read.map((id) => editableMetric(actor, id, "who submits").then((r) => normalizeMetric(r) as Metric, () => null)));
  // The figures the template of the latest download reads; empty (a template without figures, Make, Zapier, an old download) skips the check.
  const templateId = (expected ?? []).map((e) => e.template_id as string | null).find((t) => !!t) ?? null;
  const readable = new Set(templateId ? templateFigureNames(templateId) : []);
  const figureOf = new Map((figures ?? []).map((r) => [r.metric_id as number, String(r.figure)]));
  const metrics: FeedCheckMetric[] = [];
  for (const m of found) {
    if (!m) continue;
    const state: FeedCheckMetric["state"] = !submits.has(m.id) ? "not_linked" : m.formula ? "derived" : !m.sources.includes("api") ? "api_off" : !SLUG.test(String(m.slug)) ? "slug_odd" : readable.size && figureOf.get(m.id) && !readable.has(figureOf.get(m.id)!.split(":")[0]) ? "figure_unread" : "ready";
    metrics.push({ id: m.id, name: String(m.name), slug: String(m.slug), period: m.period, figure: figureOf.get(m.id) ?? null, state, fix: fixFor(state, String(m.name), feed.name) });
  }
  const more = ids.length - metrics.length;

  const notes: FeedCheck["notes"] = [];
  const active = keys.filter((k) => k.state === "active");
  if (!active.length) notes.push({ level: "wrong", text: keys.length ? "Every key of this Feed has ended or was revoked. Make a new Feed Key under Feeds." : "This Feed has no key yet. Make a Feed Key under Feeds." });
  else if (!lastAt) notes.push({ level: "todo", text: "Key last used: never. n8n has not reached Ziffr yet. Check the credential and the Ziffr address." });
  else notes.push({ level: "ok", text: `A key of this Feed was last used on ${day(lastAt)}.` });
  if (!metrics.length && !more) notes.push({ level: "todo", text: "This Feed fills no Metric yet. Download a template for it, or choose it under a Metric’s Who submits." });
  else {
    const ready = metrics.filter((m) => m.state === "ready").length;
    if (metrics.length) notes.push({ level: ready === metrics.length ? "ok" : "todo", text: ready === metrics.length ? `All ${ready} Metric${ready === 1 ? "" : "s"} are ready.` : `${ready} of ${metrics.length} Metrics are ready; what to do for each of the others is listed below.` });
  }
  if (more) notes.push({ level: "todo", text: `${more} more Metric${more === 1 ? "" : "s"} belong${more === 1 ? "s" : ""} to this Feed that you may not change. Ask their owners to check them.` });
  if (metrics.some((m) => m.figure) && metrics.some((m) => m.state === "ready" && !m.figure)) notes.push({ level: "todo", text: "Some ready Metrics have no figure. The template then looks them up by the slug settings in its flow; a Metric not listed there is skipped." });
  if (outcome === "refused") {
    notes.push({ level: "wrong", text: (kept ?? 0) > 0
      ? `The last call was refused. A refused batch is kept under its Idempotency-Key for ${IDEMPOTENCY_HOURS} hours, and sending it again with the same key brings back the same refusal, even after you fixed the cause. Change the batch (a new or salted key) or wait ${IDEMPOTENCY_HOURS} hours.`
      : "The last call was refused. Look at the Feed’s recent calls on the Feeds page for the reason." });
  } else if (outcome && lastAt) notes.push({ level: "ok", text: `The Feed’s last call came to: ${outcome}.` });
  // A template that runs on its own timing (a monthly report, say) does not follow the Feed's schedule, and the words must not promise it does.
  if (templateId && !templateUsesFeedSchedule(templateId)) notes.push({ level: "ok", text: "The template you downloaded runs on its own timing, set in its Schedule node in n8n. The schedule of this Feed is not used by it." });
  else notes.push({ level: "ok", text: `Its automation should run ${scheduleSentence(schedule.schedule).toLowerCase()}, ${schedule.timeZone}. A file downloaded before a change keeps the old schedule: download it again.` });
  // Only the Metrics this person may change are named.
  const timing = (await feedTimings(actor, [feed.person_id], new Set(metrics.map((m) => m.id))))[feed.person_id];
  for (const w of timing.warnings) notes.push({ level: "todo", text: w.words });
  if (timing.addressWaiting) notes.push({ level: "todo", text: ADDRESS_WAITING });
  if (timing.unchecked) notes.push({ level: "ok", text: UNCHECKED_TIMING });
  // Where the template reads from (the sheet and its tab, ...): what the Feed does not hold yet is named, with what to do.
  const missing = templateId ? missingSheet(templateId, await templateSheetOf(actor, feed.person_id, templateId)) : [];
  if (missing.length) notes.push({ level: "todo", text: `Not given to Ziffr yet: ${missing.join(", ").toLowerCase()}. The file you downloaded still asks for ${missing.length === 1 ? "it" : "them"} in its Settings node (marked REPLACE-WITH). Fill ${missing.length === 1 ? "it" : "them"} in there, or download the file again and fill in where the numbers are first.${readsCells(templateId!) ? " A file that reads single cells needs no tab or table name." : ""}` });

  await audit(actor, { kind: "feed.check_run", object: { type: "feed", id: feed.person_id } });
  return { feed: { id: feed.person_id, name: feed.name, updateMode: f?.update_mode === "state" ? "state" : "events" }, keys, pastedKey, lastCall, metrics, more, notes };
}
