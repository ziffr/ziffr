// Feeds (spec 0012, ADR 0006, GLOSSARY: Feed, Feed Key, Import): programs outside Ziffr that bring in values for some
// Metrics from another system, such as a CRM or a data warehouse. A Feed belongs to the Workspace, is a Submitter of
// its own (a person row, like a Contact) and uses Feed Keys. Owners and Admins make and remove Feeds and their keys;
// a Metric's owner and Editors choose an existing Feed as a Submitter. A Feed Key can only record values for its
// Feed's Metrics and learn which periods already have one: never a value, a person, or another Metric.
import { withBatchReads } from "./batch-reads";
import { choiceOf } from "./metric-choices";
import { openWorkflowRows } from "./workflow-rows";
import { randomBytes, randomUUID } from "node:crypto";
import { db } from "./db";
import { assertNotMadeUp } from "./made-up-person";
import { track } from "./analytics";
import { sendingLimit } from "./sending-limit";
import { sendingLimitDefault } from "./sending-limits";
import { openRows } from "./sealed-columns";
import { FEED_SCOPE, Forbidden, Refused, type Actor, type FeedActor } from "./actor";
import { insertKey } from "./internal/key-store";
import { ownNoteProblem, REFUSED, resumedResults, type BatchProgress } from "./api-submissions";
import type { NoteSaved } from "./value-note-store";
import { audit } from "./audit-log";
import { normalizeMetric } from "./metric-row";
import { editableMetric } from "./metrics";
import { joinKitWorkflow } from "./pack-join-workflow";
import { isLocked, submissionEffects, submitFeedSet, submitValue, type SubmissionEffects } from "./submissions";
import { canonicalRows, FEED_STATE_MAX, FEED_STATE_SETS_MAX, FEED_STATE_SETS_WORDS, feedSetCount, feedSetKey, feedSetRecording, holdsRolledUp, lastSetFingerprint, liveSetFingerprint, PERIOD_EDITED_WORDS, setFingerprints, tellOwnersFeedReplaced, tellOwnersPeriodEdited, type FeedUpdateMode, type ReplaceWish } from "./feed-state";
import type { BreakdownInput } from "./record-value";
import { aggregationOf } from "./record-value";
import { foldInto } from "./raw-fold";
import { latestForecast, withdrawForecasts } from "./forecast-values";
import { figureOfWithSummary } from "./period-aggregation";
import { trialLimitMessage } from "./trials";
import { recordVersion } from "./versions";
import type { Metric, Period, PeriodChoice } from "./types";
import { periodStart, type YearStart } from "./periods";
import { feedTimings, UNCHECKED_TIMING } from "./feed-frequency";
import { yearStartFor, yearStartOf } from "./fiscal-year";
import { refuseInDemo } from "./demo";
import { assertKeysAllowed } from "./access-keys";
import { workspaceClock, workspaceToday } from "./workspace-clock";
import { resolveFeedSchedule, type FeedScheduleSetting } from "./feed-schedule-rules";

/** Values one Feed may record in any 24 hours, across all its keys. */
export const FEED_VALUES_PER_DAY = sendingLimitDefault("valuesPerFeed");
/** Items one batch may hold. */
export const FEED_BATCH_MAX = 500;
/** Periods with a value a Feed is told about per Metric: the latest ones, enough for years of daily history. */
export const FEED_FILLED_MAX = 1_000;

const DAY = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);
const cleanName = (name: unknown) => String(name ?? "").trim().replace(/\s+/g, " ").slice(0, 80);

/** What a Feed's call came to: unchanged (State mode: nothing differed from the set sent before), changed or refused. */
export type FeedCallOutcome = "unchanged" | "changed" | "refused";
/** What started a call to a Feed: the program's schedule, or a change in its source. */
export type FeedCallTrigger = "schedule" | "change";

/** A Feed as the workspace's Owners and Admins see it on the Team page, with its keys and how it is doing. */
export type FeedInfo = {
  id: string;
  name: string;
  created_at: string;
  keys: { id: number; name: string; prefix: string; expires_on: string; revoked: boolean; last_used_at: string | null }[];
  metrics: { id: number; name: string }[];
  /** "Feed wins over other channels": on, a changed set from this Feed replaces a value a person entered by hand; off, that value stays and the changed set is refused. */
  wins_over_people: boolean;
  /** How often the Feed's automation runs (spec 0130): its own, or once a day at 06:00 in the Workspace's time zone. */
  schedule: FeedScheduleSetting;
  /** The last call with any of its keys. */
  last_call: string | null;
  /** What the last batch came to, in words (never a value): unchanged, changed or refused; null before the first one. */
  last_call_outcome: FeedCallOutcome | null;
  /** What the program said started its latest call; null when it did not say. */
  last_call_trigger: FeedCallTrigger | null;
  /** Ziffr fills this Feed itself: it takes no key, makes no calls and runs no automation. */
  keyless: boolean;
  /** Where a source calls when something changed: the webhook of the file last made for this Feed; null when Ziffr knows no public webhook address or made no such file. */
  change_address: string | null;
  /** Values recorded and refused in the last 24 hours. */
  recorded_today: number;
  refused_today: number;
  /** Why its schedule is too slow for one of its Metrics, a sentence each; it warns and never blocks (spec 0149). */
  too_rare: string[];
  /** Said when its template runs on its own timing, so how often it runs is not checked. */
  timing_note: string | null;
  /** A suggested run address waits to be accepted or dismissed. */
  address_waiting: boolean;
};

/** Refuses anyone but a signed-in Owner or Admin, and the demo (whose made-up people are anyone's). */
export function assertManagesFeeds(actor: Actor) {
  if (actor.key) throw new Forbidden("A key cannot manage Feeds.");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only Owners and Admins manage Feeds.");
  // A Feed's person is made before the Feed, outside the demo's rows: refused before it.
  refuseInDemo(actor);
}

/** A Feed of the workspace that is not deleted, or Forbidden. The caller checks who may ask first. */
export async function liveFeed(workspaceId: string, feedId: string) {
  const { data } = await db().from("feeds").select("person_id, name").eq("workspace_id", workspaceId).eq("person_id", String(feedId)).is("deleted_at", null).maybeSingle();
  if (!data) throw new Forbidden();
  return data as { person_id: string; name: string };
}

/** Creates a Feed (Owners and Admins). It is a person row nobody signs in as, so its values and history work as anyone's. */
export async function createFeed(actor: Actor, name: string, mode: FeedUpdateMode = "events"): Promise<{ id: string }> {
  // The screen where a person makes a Feed passes "state" (spec 0110: the default for a new Feed); a Feed made by a program or a Pack's set-up stays Events, as it always was.
  if (mode !== "state" && mode !== "events") throw new Error("A Feed updates as State or as Events.");
  await assertNotMadeUp(actor, "make a Feed");
  assertManagesFeeds(actor);
  const clean = cleanName(name);
  if (!clean) throw new Error("Give the Feed a name, such as the system it brings values from.");
  const id = `feed-${randomUUID()}`;
  // No email and no Slack handle: nothing can recognise a message as coming from a Feed, only its key.
  const { error } = await db().from("profiles").insert({ id, name: clean, role: "Feed", color: "#64748b", email: null, slack_handle: null });
  if (error) throw new Error("The Feed could not be created.");
  const { error: e2 } = await db().from("feeds").insert({ person_id: id, workspace_id: actor.workspaceId, name: clean, created_by: actor.personId, update_mode: mode });
  if (e2) {
    await db().from("profiles").delete().eq("id", id);
    throw new Error(trialLimitMessage(e2.code) ?? "The Feed could not be created.");
  }
  await audit(actor, { kind: "feed.created", object: { type: "feed", id, name: clean } });
  track(actor, "connector_connected", { kind: "feed" });
  return { id };
}

/** How a Feed updates (spec 0110): State, where its newest set for a period replaces its earlier set, or Events, where every value stays. A Feed that cannot be read is Events, which changes nothing it already holds. */
export async function feedUpdateMode(workspaceId: string, feedId: string): Promise<FeedUpdateMode> {
  const { data } = await db().from("feeds").select("update_mode").eq("workspace_id", workspaceId).eq("person_id", feedId).is("deleted_at", null).maybeSingle();
  return data?.update_mode === "state" ? "state" : "events";
}

/** Sets how a Feed updates (Owners and Admins). Values already recorded stay as they are; the mode counts from the next call. */
export async function setFeedUpdateMode(actor: Actor, feedId: string, mode: FeedUpdateMode): Promise<void> {
  assertManagesFeeds(actor);
  if (mode !== "state" && mode !== "events") throw new Error("A Feed updates as State or as Events.");
  const feed = await liveFeed(actor.workspaceId, feedId);
  await db().from("feeds").update({ update_mode: mode }).eq("person_id", feed.person_id).eq("workspace_id", actor.workspaceId);
  await audit(actor, { kind: "feed.update_mode_changed", object: { type: "feed", id: feed.person_id, name: feed.name }, details: { mode } });
}

/** Whether a Feed wins over other channels (on by default): a changed set replaces a value a person entered by hand. A Feed that is gone wins, as the default says; a read that fails throws. */
export async function feedWinsOverPeople(workspaceId: string, feedId: string): Promise<boolean> {
  const { data, error } = await db().from("feeds").select("wins_over_people").eq("workspace_id", workspaceId).eq("person_id", feedId).is("deleted_at", null).maybeSingle();
  if (error) throw new Error("The Feed's switch could not be read.");
  return data?.wins_over_people !== false;
}

/** Sets "Feed wins over other channels" (Owners and Admins); it counts from the Feed's next call and changes nothing already recorded. */
export async function setFeedWinsOverPeople(actor: Actor, feedId: string, on: boolean): Promise<void> {
  assertManagesFeeds(actor);
  if (typeof on !== "boolean") throw new Error("Feed wins over other channels is on or off.");
  const feed = await liveFeed(actor.workspaceId, feedId);
  const { error } = await db().from("feeds").update({ wins_over_people: on }).eq("person_id", feed.person_id).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The switch could not be saved.");
  await audit(actor, { kind: "feed.wins_over_people_changed", object: { type: "feed", id: feed.person_id, name: feed.name }, details: { on } });
}

/** Renames a Feed (Owners and Admins); its values show the new name. */
export async function renameFeed(actor: Actor, feedId: string, name: string): Promise<void> {
  assertManagesFeeds(actor);
  const feed = await liveFeed(actor.workspaceId, feedId);
  const clean = cleanName(name);
  if (!clean) throw new Error("Give the Feed a name.");
  await db().from("feeds").update({ name: clean }).eq("person_id", feed.person_id).eq("workspace_id", actor.workspaceId);
  await db().from("profiles").update({ name: clean }).eq("id", feed.person_id);
  await audit(actor, { kind: "feed.renamed", object: { type: "feed", id: feed.person_id, name: clean }, details: { from: feed.name } });
}

/** Deletes a Feed (Owners and Admins): its keys stop at once and it submits to nothing any more. Its values stay, with
 * its name, so a Metric's history still says where they came from. */
export async function deleteFeed(actor: Actor, feedId: string): Promise<void> {
  assertManagesFeeds(actor);
  const feed = await liveFeed(actor.workspaceId, feedId);
  const now = new Date().toISOString();
  await db().from("access_keys").update({ revoked_at: now }).eq("feed_id", feed.person_id).eq("workspace_id", actor.workspaceId).is("revoked_at", null);
  await db().from("tokens").delete().eq("workspace_id", actor.workspaceId).eq("submitter_id", feed.person_id);
  await db().from("feeds").update({ deleted_at: now }).eq("person_id", feed.person_id).eq("workspace_id", actor.workspaceId);
  await audit(actor, { kind: "feed.deleted", object: { type: "feed", id: feed.person_id, name: feed.name } });
}

/** The address of a webhook on the Installation's public webhook base, or null without both. */
export const webhookAddress = (base: string, path: unknown): string | null =>
  base && typeof path === "string" && path ? `${base.replace(/\/+$/, "")}/webhook/${path}` : null;

/** The workspace's Feeds with their keys, Metrics and health (Owners and Admins). Metric names only for the Metrics a
 * Feed submits to; an Owner or Admin sees those names here because they decide what the Feed may write to. */
export async function listFeeds(actor: Actor, webhookBase: string = ""): Promise<FeedInfo[]> {
  assertManagesFeeds(actor);
  const ws = actor.workspaceId;
  const zone = (await workspaceClock(actor)).timeZone;
  const { data: feeds } = await db().from("feeds").select("person_id, name, created_at, last_call_outcome, last_call_trigger, wins_over_people, schedule, schedule_time_zone, keyless, change_path").eq("workspace_id", ws).is("deleted_at", null).order("created_at");
  if (!feeds?.length) return [];
  const ids = feeds.map((f) => f.person_id as string);
  const since = new Date(Date.now() - DAY).toISOString();
  const [{ data: keys }, { data: tokens }, { data: intake }] = await Promise.all([
    db().from("access_keys").select("id, name, prefix, expires_on, revoked_at, last_used_at, feed_id").eq("workspace_id", ws).in("feed_id", ids).order("id", { ascending: false }),
    db().from("tokens").select("submitter_id, metric_id").eq("workspace_id", ws).in("submitter_id", ids).is("stands_in_for", null),
    db().from("intake_log").select("sender_id, outcome").eq("workspace_id", ws).eq("source", "api").in("sender_id", ids).gt("at", since).limit((await sendingLimit("valuesPerFeed")) * 2),
  ]);
  // The Metrics' names are sealed: read on their own and opened, never embedded in the Tokens.
  const metricIds = [...new Set((tokens ?? []).map((t) => t.metric_id as number))];
  const named = new Map((await openRows("metrics", ws, metricIds.length ? (await db().from("metrics").select("id, name").eq("workspace_id", ws).in("id", metricIds)).data : [])).map((m) => [m.id as number, m.name as string]));
  const timings = await feedTimings(actor, ids);
  return feeds.map((f) => {
    const own = (keys ?? []).filter((k) => k.feed_id === f.person_id);
    const outcomes = (intake ?? []).filter((r) => r.sender_id === f.person_id).map((r) => String(r.outcome));
    const recorded = outcomes.filter((o) => !o.startsWith("rejected_") && o !== "proposed_locked").length;
    return {
      id: f.person_id, name: f.name, created_at: f.created_at, wins_over_people: f.wins_over_people !== false, schedule: resolveFeedSchedule(f, zone),
      keys: own.map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, expires_on: k.expires_on, revoked: Boolean(k.revoked_at), last_used_at: k.last_used_at })),
      metrics: (tokens ?? []).filter((t) => t.submitter_id === f.person_id).map((t) => ({ id: t.metric_id as number, name: named.get(t.metric_id as number) ?? "" })),
      last_call: own.map((k) => k.last_used_at as string | null).filter(Boolean).sort().at(-1) ?? null,
      last_call_outcome: f.last_call_outcome === "unchanged" || f.last_call_outcome === "changed" || f.last_call_outcome === "refused" ? f.last_call_outcome : null,
      last_call_trigger: f.last_call_trigger === "schedule" || f.last_call_trigger === "change" ? f.last_call_trigger : null,
      keyless: f.keyless === true,
      change_address: webhookAddress(webhookBase, f.change_path),
      too_rare: timings[f.person_id as string]?.warnings.map((w) => w.words) ?? [],
      timing_note: timings[f.person_id as string]?.unchecked ? UNCHECKED_TIMING : null,
      address_waiting: timings[f.person_id as string]?.addressWaiting ?? false,
      recorded_today: recorded,
      refused_today: outcomes.length - recorded,
    };
  });
}

/** The live Feeds' ids and names, for choosing one as a Metric's Submitter: anyone who may change a Metric needs the
 * names, nothing more (Guests and keys get none). */
export async function feedChoices(actor: Actor): Promise<{ id: string; name: string }[]> {
  if (actor.key || actor.role === "guest") return [];
  const { data } = await db().from("feeds").select("person_id, name").eq("workspace_id", actor.workspaceId).is("deleted_at", null).order("name");
  return (data ?? []).map((f) => ({ id: f.person_id, name: f.name }));
}

/** The names of the Feeds among these person ids, deleted ones too, so a value's history keeps saying where it came
 * from. Only the ids a page already shows (its Submitters and its values' submitters): names, nothing more. */
export async function feedNames(actor: Actor, ids: readonly string[]): Promise<Record<string, string>> {
  if (actor.key) throw new Forbidden();
  const wanted = [...new Set(ids.filter(Boolean))];
  if (!wanted.length) return {};
  const { data } = await db().from("feeds").select("person_id, name").eq("workspace_id", actor.workspaceId).in("person_id", wanted);
  return Object.fromEntries((data ?? []).map((f) => [f.person_id, f.name]));
}

/** Makes a Feed a Submitter of a Metric, for the Metric's owner and Editors, and turns its API Source on, since a
 * Feed sends nothing else. A Derived Metric takes no values. A Metric newly connected may join its Starter Kit's
 * Workflow: the answer is that Workflow's name, else null. `join: false` leaves that to the caller. */
export async function addFeedToMetric(actor: Actor, metricId: number, feedId: string, opts: { join?: boolean } = {}): Promise<string | null> {
  const m = await editableMetric(actor, Number(metricId), "who submits");
  if (m.formula) throw new Error("A Derived Metric is computed; it takes no values.");
  const feed = await liveFeed(actor.workspaceId, feedId);
  const { data: existing } = await db().from("tokens").select("id").eq("metric_id", m.id).eq("submitter_id", feed.person_id).is("stands_in_for", null).maybeSingle();
  if (!existing) {
    // A Token code is never shown for a Feed: its key is what it presents.
    const { error } = await db().from("tokens").insert({ code: `tk-${randomBytes(18).toString("base64url")}`, metric_id: m.id, submitter_id: feed.person_id });
    if (error) throw new Error("The Feed could not be added.");
  }
  const sources = (m.sources ?? []) as string[];
  if (!sources.includes("api")) await db().from("metrics").update({ sources: [...sources, "api"] }).eq("id", m.id).eq("workspace_id", actor.workspaceId);
  const joined = existing || opts.join === false ? null : await joinKitWorkflow(actor, m);
  await recordVersion("metric", m.id, actor.personId, { message: `Takes values from the Feed “${feed.name}”` });
  return joined;
}

/** Stops a Feed submitting to a Metric, for the Metric's owner and Editors. Its earlier values stay. */
export async function removeFeedFromMetric(actor: Actor, metricId: number, feedId: string): Promise<void> {
  const m = await editableMetric(actor, Number(metricId), "who submits");
  const { data: feed } = await db().from("feeds").select("person_id, name").eq("workspace_id", actor.workspaceId).eq("person_id", String(feedId)).maybeSingle();
  if (!feed) throw new Forbidden();
  await db().from("tokens").delete().eq("metric_id", m.id).eq("workspace_id", actor.workspaceId).eq("submitter_id", feed.person_id);
  await recordVersion("metric", m.id, actor.personId, { message: `No longer takes values from the Feed “${feed.name}”` });
}

/** What a Feed figure may be: 1 to 80 characters of a-z A-Z 0-9 : = . _ - (spec 0130; capitals because the CRM templates name figures such as `closedWon`, matched exactly). A lookup key for the program that reads it, never text for a query. */
export const FEED_FIGURE = /^[a-zA-Z0-9:=._-]{1,80}$/;

/** Whether a figure names a person, a stage or a question of a source (any `:` or `=` part, e.g. `owner=…` or `avg:salary`); such a figure needs an Owner or Admin, because it picks what is read. A bare name such as `count` or `pipeline` does not. */
export function figureNarrows(text: string): boolean { return text.includes("=") || text.includes(":"); }

/** Sets or clears (`null` or empty) which figure of the other system a Feed brings in for a Metric (spec 0130, GLOSSARY: Feed figure), for whoever may change the
 * Metric's Submitters (addFeedToMetric's rule). The Feed must already be one of the Metric's Submitters. Returns the figure now set, or null. */
export async function setFeedFigure(actor: Actor, metricId: number, feedId: string, figure: string | null): Promise<string | null> {
  const m = await editableMetric(actor, Number(metricId), "who submits");
  refuseInDemo(actor);
  const feed = await liveFeed(actor.workspaceId, String(feedId));
  const { data: submits } = await db().from("tokens").select("id").eq("metric_id", m.id).eq("workspace_id", actor.workspaceId).eq("submitter_id", feed.person_id).is("stands_in_for", null).maybeSingle();
  if (!submits) throw new Error("Add the Feed to the Metric first.");
  if (figure !== null && typeof figure !== "string") throw new Error("A figure is text.");
  const text = typeof figure === "string" ? figure.trim() : "";
  if (text && !FEED_FIGURE.test(text)) throw new Error("A figure is 1 to 80 characters: letters, digits and : = . _ - only.");
  // A `key=value` part (such as `owner=<id>`) narrows the figure to one person's data, which the Feed's own token sees for everyone: only an
  // Owner or Admin may choose it, or a Metric Editor could file another person's numbers into a Metric they control and share.
  if (figureNarrows(text) && (actor.key || (actor.role !== "owner" && actor.role !== "admin"))) throw new Forbidden("Only an Admin can choose a figure that names a person or a question.");
  // The text is only ever a bound value here, never part of a filter built from it.
  if (!text) await db().from("feed_metric_figures").delete().eq("workspace_id", actor.workspaceId).eq("feed_id", feed.person_id).eq("metric_id", m.id);
  else {
    const { error } = await db().from("feed_metric_figures").upsert({ workspace_id: actor.workspaceId, feed_id: feed.person_id, metric_id: m.id, figure: text, updated_at: new Date().toISOString() }, { onConflict: "feed_id,metric_id" });
    if (error) throw new Error("The figure could not be saved.");
  }
  await audit(actor, { kind: "feed.figure_set", object: { type: "feed", id: feed.person_id, name: feed.name }, details: { metric: m.id, figure: text || null } });
  return text || null;
}

/** The figures of the Feeds that submit to one Metric, by Feed id (for the Who submits box, whose reader may change the Metric's Submitters). */
export async function feedFiguresOfMetric(actor: Actor, metricId: number): Promise<Record<string, string>> {
  await editableMetric(actor, Number(metricId), "who submits");
  const { data } = await db().from("feed_metric_figures").select("feed_id, figure").eq("workspace_id", actor.workspaceId).eq("metric_id", Number(metricId));
  return Object.fromEntries((data ?? []).map((r) => [r.feed_id as string, r.figure as string]));
}

/** Keys are a person's to make and end: nothing acting for a key's creator does it. */
function assertOwnSignIn(actor: Actor): void {
  if ((actor as { viaKey?: boolean }).viaKey) throw new Forbidden();
}

/** Creates a Feed Key (Owners and Admins), working through the end of a day within a year. It acts for the Feed, not
 * for its creator, and keeps working after they leave. Returns the secret, which is shown this once. `sheetTool` marks a key
 * the sheet pages made, written with the key itself; it is never taken from the browser. */
export async function createFeedKey(actor: Actor, feedId: string, input: { name: string; expiresOn: string }, sheetTool?: "google" | "excel"): Promise<{ id: number; secret: string }> {
  await assertNotMadeUp(actor, "make a Feed Key");
  assertManagesFeeds(actor);
  assertOwnSignIn(actor);
  await assertKeysAllowed(actor.workspaceId);
  const feed = await liveFeed(actor.workspaceId, feedId);
  const { data: kind, error } = await db().from("feeds").select("keyless").eq("workspace_id", actor.workspaceId).eq("person_id", feed.person_id).single();
  if (error) throw new Error("The key could not be made. Try again in a moment.");
  if (kind.keyless) throw new Forbidden("Ziffr fills this Feed itself. It takes no key.");
  const latest = new Date(Date.now() + 365 * DAY).toISOString().slice(0, 10);
  const expires = String(input?.expiresOn ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || expires <= today() || expires > latest) throw new Error("Pick an end date within a year.");
  const name = cleanName(input?.name) || `${feed.name} key`;
  const key = await insertKey({ workspace_id: actor.workspaceId, created_by: actor.personId, feed_id: feed.person_id, name, scopes: [FEED_SCOPE], expires_on: expires, sheet_tool: sheetTool });
  await audit(actor, { kind: "feed.key_created", object: { type: "feed", id: feed.person_id, name: feed.name }, details: { key: name, expires_on: key.expires_on } });
  return { id: key.id, secret: key.secret };
}

/** Revokes a Feed Key (Owners and Admins); it stops at once. */
export async function revokeFeedKey(actor: Actor, keyId: number): Promise<void> {
  const feedId = await retireFeedKey(actor, keyId);
  // SECURITY: whoever revokes a key may fear a leaked automation file, which also carries the run's signing secret.
  await forgetFeedRunSecret(actor.workspaceId, feedId);
}

/** Clears the secret a Feed's run is signed with, and its "Ziffr asks" path: the next download makes new ones (spec 0149).
 * The caller checks who may. */
export async function forgetFeedRunSecret(workspaceId: string, feedId: string): Promise<void> {
  const { error } = await db().from("feed_runs").update({ secret: null, ask_path: null, updated_at: new Date().toISOString() }).eq("workspace_id", workspaceId).eq("feed_id", feedId);
  if (error) throw new Error("The Feed could not be saved.", { cause: error });
}

/**
 * An Owner or Admin may download a Feed's automation, which carries the secret Ziffr signs its run with. So before one
 * loses that role, leaves or is blocked, every such secret of the Workspace is forgotten and the Audit Log says how many Feeds need
 * their automation downloaded again (spec 0149). The caller checks who may, and calls before the change: a failure here
 * must stop it.
 */
export async function forgetRunSecretsOnRoleLoss(actor: Pick<Actor, "personId" | "workspaceId">, person: { id: string; name: string }): Promise<void> {
  const { data, error } = await db().from("feed_runs").update({ secret: null, ask_path: null, updated_at: new Date().toISOString() })
    .eq("workspace_id", actor.workspaceId).or("secret.not.is.null,ask_path.not.is.null").select("feed_id");
  if (error) throw new Error("The Feeds could not be saved, so nothing was changed. Try again in a moment.", { cause: error });
  if (data.length) await audit(actor, { kind: "member.run_secrets_forgotten", object: { type: "person", id: person.id, name: person.name }, details: { feeds: data.length } });
}

/** Ends a Feed Key because a new one took its place; the Feed's run secret stays, as the automation in use checks it.
 * Returns the Feed. */
export async function retireFeedKey(actor: Actor, keyId: number): Promise<string> {
  assertManagesFeeds(actor);
  assertOwnSignIn(actor);
  const { data } = await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", Number(keyId)).eq("workspace_id", actor.workspaceId).not("feed_id", "is", null).is("revoked_at", null).select("id, name, feed_id");
  if (!data?.length) throw new Forbidden();
  const { data: feed } = await db().from("feeds").select("name").eq("person_id", data[0].feed_id).maybeSingle();
  await audit(actor, { kind: "feed.key_revoked", object: { type: "feed", id: data[0].feed_id, name: feed?.name ?? null }, details: { key: data[0].name } });
  return data[0].feed_id as string;
}

/** A Metric as its Feed sees it: enough to know what to fetch and what is still missing, never a value. */
export type FeedMetric = {
  slug: string; name: string; period: Period; unit: string; format: string; decimals: number;
  /** How a period's value is made from several values: a Feed that sends one row per record checks it before relying on an average. A setting, never a value. */
  submission_rule: PeriodChoice;
  /** The current period's first day as Ziffr counts it, so a Feed elsewhere in the world asks for the same one. */
  current: string;
  /** Working days after a period ends by which its value is due, if the Metric's Workflow sets one. */
  due_working_days: number | null;
  /** The periods that already have a value (their first days), oldest first: at most the latest FEED_FILLED_MAX. */
  filled: string[];
  /** The figure of the other system this Feed brings in for the Metric, as set under Who submits (spec 0130), or null. Only this Feed's own row; a lookup key, never to be pasted into a query. */
  figure: string | null;
};

/** The Metrics a Feed submits to and that take API values, by id. */
async function feedMetricRows(feed: FeedActor): Promise<{ metric: Metric; token: string; workflowId: number | null }[]> {
  const { data: tokens } = await db().from("tokens").select("code, metric_id").eq("workspace_id", feed.workspaceId).eq("submitter_id", feed.feedId).is("stands_in_for", null);
  if (!tokens?.length) return [];
  const { data: sealedRows } = await db().from("metrics").select("*").eq("workspace_id", feed.workspaceId).in("id", tokens.map((t) => t.metric_id)).order("id");
  const rows = await openRows("metrics", feed.workspaceId, sealedRows);
  return rows.map((r) => ({ metric: normalizeMetric(r) as Metric, workflowId: (r.workflow_id as number | null) ?? null, token: tokens.find((t) => t.metric_id === r.id)!.code as string }))
    // A Metric whose API Source is off, or a Derived one, is none of the Feed's business.
    .filter((x) => !x.metric.formula && x.metric.sources.includes("api"));
}

/** The Feed's name and its Metrics, a page at a time after the Metric id `after` (GET /api/v1/feed). */
export async function feedOverview(feed: FeedActor, page: { after?: number | null; limit: number }): Promise<{ name: string; updateMode: FeedUpdateMode; yearStartMonth: YearStart; metrics: { items: FeedMetric[]; next: number | null } }> {
  const { data: f } = await db().from("feeds").select("name, update_mode").eq("person_id", feed.feedId).eq("workspace_id", feed.workspaceId).is("deleted_at", null).maybeSingle();
  if (!f) throw new Forbidden();
  const limit = Math.min(Math.max(Math.trunc(page.limit) || 1, 1), 100);
  const after = Number.isInteger(page.after) ? (page.after as number) : 0;
  const rest = (await feedMetricRows(feed)).filter((x) => x.metric.id > after);
  const items = rest.slice(0, limit);
  const workflowIds = [...new Set(items.map((x) => x.workflowId).filter((w): w is number => w !== null))];
  const { data: sealedFlows } = workflowIds.length ? await db().from("workflows").select("id, config").in("id", workflowIds).eq("workspace_id", feed.workspaceId) : { data: [] as { id: number; config: unknown }[] };
  const flows = await openWorkflowRows(feed.workspaceId, sealedFlows);
  const due = new Map((flows ?? []).map((w) => [w.id as number, Number((w.config as { dueWorkingDays?: number })?.dueWorkingDays ?? NaN)]));
  const out: FeedMetric[] = [];
  const day = await workspaceToday(feed.workspaceId);
  // Only this Feed's own rows for the Metrics of this page, in this Workspace: another Feed's figure for the same Metric is never read.
  const { data: figRows } = items.length ? await db().from("feed_metric_figures").select("metric_id, figure").eq("workspace_id", feed.workspaceId).eq("feed_id", feed.feedId).in("metric_id", items.map((x) => x.metric.id)) : { data: [] as { metric_id: number; figure: string }[] };
  const figures = new Map((figRows ?? []).map((r) => [r.metric_id as number, r.figure as string]));
  for (const { metric: m, workflowId } of items) {
    // Only which periods have a value: the Feed decides what to fetch from that, and learns no number.
    const { data: obs } = await db().from("observations").select("period_start").eq("workspace_id", feed.workspaceId).eq("metric_id", m.id).order("period_start", { ascending: false }).limit(FEED_FILLED_MAX * 2);
    const filled = [...new Set((obs ?? []).map((o) => o.period_start as string))].slice(0, FEED_FILLED_MAX).reverse();
    const d = workflowId !== null ? due.get(workflowId) : undefined;
    out.push({ slug: m.slug, name: m.name, period: m.period, unit: m.unit, format: m.format, decimals: m.decimals, submission_rule: choiceOf(m), current: periodStart(day, m.period, await yearStartFor(feed.workspaceId, m.period)), due_working_days: Number.isFinite(d) ? (d as number) : null, filled, figure: figures.get(m.id) ?? null });
  }
  // The month the workspace's year starts in, so a Feed knows which months a quarter or year spans.
  return { name: f.name, updateMode: f.update_mode === "state" ? "state" : "events", yearStartMonth: await yearStartOf(feed.workspaceId), metrics: { items: out, next: rest.length > limit ? items[items.length - 1].metric.id : null } };
}

/** One value in a Feed's batch: a Metric's slug, a period's first day (the current period if left out), the value,
 * and its Breakdown if any. Shapes are checked by the API before they get here; this checks them again. */
export type FeedItem = { metric: string; period?: string | null; value?: number; /** A Value Note on the value (spec 0064): at most 1,000 characters, untrusted text; also for a Feed that updates as state, where it goes on the set. */ note?: string | null; /** State mode: the Feed says the period is empty, so its earlier set is removed (without it a set of no values is refused). */ empty?: boolean; breakdown?: { label: string; value: number; parent?: string | null }[] | null };

/** What became of one item, in words that hold no earlier value: recorded (or awaiting Approval), locked (it went to
 * the Metric's owner as a proposed Correction), or refused with a stable code. `imported` marks an Import. */
export type FeedItemResult = { /** Only for an item that sent a note: kept or not, and why not (only about its own words, a Feed may not read values). */ note?: NoteSaved } & (
  | { metric: string; period: string | null; status: "recorded" | "awaiting_approval"; imported: boolean; detail: string }
  | { metric: string; period: string | null; status: "locked"; detail: string }
  /** State mode: the set is the one the Feed sent before, so nothing was written and nothing happened (no history, Approval, Workflow run or notification). */
  | { metric: string; period: string | null; status: "unchanged"; detail: string }
  | { metric: string; period: string | null; status: "refused"; code: string; detail: string });

/** Words for what the In-period Aggregation did, without the numbers: a Feed may not read values. */
const DONE: Record<string, string> = {
  recorded: "Recorded.", overwritten: "Replaced the period's value.", added: "Added to the period's value.", kept_both: "Kept beside the period's earlier values.",
};

/** A claimed batch, or why it may not run now and the seconds until it may. */
export type BatchClaim = { ok: true; batchId: number } | { ok: false; reason: "busy" | "limit"; retryAfter: number; limit: number };

/** Claims a batch of `count` values for the Feed, in one locked database step (claim_feed_batch): refused while
 * another batch of the Feed runs, or when it would cross FEED_VALUES_PER_DAY in 24 hours. Counted per Feed, over all
 * its keys, and before anything runs, so parallel requests cannot pass the limit together. */
export async function claimFeedBatch(feed: FeedActor, count: number): Promise<BatchClaim> {
  const perDay = await sendingLimit("valuesPerFeed");
  const { data, error } = await db().rpc("claim_feed_batch", { p_feed: feed.feedId, p_items: Math.trunc(count), p_limit: perDay });
  if (error) throw new Error("The batch could not be claimed.");
  const id = Number(data);
  if (id > 0) return { ok: true, batchId: id };
  if (id === -1) return { ok: false, reason: "busy", retryAfter: 10, limit: perDay };
  // The limit frees up as the oldest batches pass 24 hours.
  const { data: rows } = await db().from("feed_batches").select("started_at, items, taken").eq("feed_id", feed.feedId).gt("started_at", new Date(Date.now() - DAY).toISOString()).order("started_at");
  let total = (rows ?? []).reduce((a, r) => a + Number(r.taken ?? r.items), 0);
  let at = Date.now();
  for (const r of rows ?? []) {
    total -= Number(r.taken ?? r.items);
    at = new Date(r.started_at).getTime();
    if (total + count <= perDay) break;
  }
  return { ok: false, reason: "limit", retryAfter: Math.max(1, Math.ceil((at + DAY - Date.now()) / 1000)), limit: perDay };
}

/** What a batch's results came to: changed if anything was recorded, awaited Approval or went to a Correction, else refused
 * if any item was refused, else unchanged. No results (a replayed or empty answer) say nothing. */
export function callOutcome(results: readonly FeedItemResult[]): FeedCallOutcome | null {
  if (results.length === 0) return null;
  if (results.some((r) => r.status === "recorded" || r.status === "awaiting_approval" || r.status === "locked")) return "changed";
  return results.some((r) => r.status === "refused") ? "refused" : "unchanged";
}

/** Ends a claimed batch with the number of items that count towards the day's limit: the route passes every item
 * it claimed, so nothing a batch wrote (values, proposed Corrections) goes uncounted. `outcome`, when known, is kept
 * on the Feed as its last call's answer (words only), with what started it (`trigger`, when the call said). */
export async function finishFeedBatch(feed: FeedActor, batchId: number, taken: number, outcome: FeedCallOutcome | null = null, trigger: FeedCallTrigger | null = null): Promise<void> {
  if (outcome) await db().from("feeds").update({ last_call_outcome: outcome, last_call_trigger: trigger }).eq("person_id", feed.feedId).eq("workspace_id", feed.workspaceId);
  await db().from("feed_batches").update({ taken: Math.max(0, Math.trunc(taken)), finished_at: new Date().toISOString() }).eq("id", batchId).eq("feed_id", feed.feedId);
}

/** Records a Feed's batch, item by item, each through the same path as any value (In-period Aggregation, Locks, Approvals),
 * so one bad item does not stop the rest. A value for a past period that has none yet is an Import and skips the
 * Unusual Value check (spec 0012); the current period and anything that replaces a value are checked as usual. The values share their settings reads (batch-reads.ts): a full batch must answer before a proxy gives up. */
export async function submitFeedObservations(feed: FeedActor, items: FeedItem[], effects: SubmissionEffects = submissionEffects, progress?: BatchProgress<FeedItemResult>): Promise<FeedItemResult[]> {
  return withBatchReads(() => recordFeedBatch(feed, items, effects, progress));
}

/** The results an earlier call stored, each at its item's place: one that names no item (`at`) is in the order sent. */
function storedByItem(done: readonly unknown[]): [number, FeedItemResult][] {
  return done.map((stored, i) => {
    const { at, ...r } = stored as FeedItemResult & { at?: number };
    return [at ?? i, r];
  });
}

/** The results of a batch that this call made itself: those of items no earlier call of the same Idempotency-Key took. */
export function freshResults(done: readonly unknown[], results: readonly FeedItemResult[]): FeedItemResult[] {
  const stored = new Set(storedByItem(done).map(([at]) => at));
  return results.filter((_, i) => !stored.has(i));
}

/** How many Metrics of one batch are recorded at the same time. A retry of a call that died may write at most this many values twice. */
const FEED_METRICS_AT_ONCE = 5;

async function recordFeedBatch(feed: FeedActor, items: FeedItem[], effects: SubmissionEffects, progress?: BatchProgress<FeedItemResult>): Promise<FeedItemResult[]> {
  const mode = await feedUpdateMode(feed.workspaceId, feed.feedId);
  const cap = mode === "state" ? FEED_STATE_MAX : FEED_BATCH_MAX;
  if (!Array.isArray(items) || items.length > cap) throw new Error(`A batch holds 1 to ${cap} items.`);
  const mine = new Map((await feedMetricRows(feed)).map((x) => [x.metric.slug, x]));
  // Items an earlier call of the same Idempotency-Key took keep their stored results and are not run again. Metrics run
  // side by side, so a stored result names its item (`at`); state mode stores them in order.
  const results: FeedItemResult[] = [];
  const stored = resumedResults(progress, items.length);
  // Events stores results by item (`at`), in any order; a State set is carried on by position, which would leave gaps.
  if (mode === "state" && stored.some((r) => "at" in (r as object))) {
    throw new Refused("This Feed changed from events to state while this batch was unfinished, so it cannot be carried on. Ask GET /api/v1/idempotency/{key} what was recorded, then send the current values with a new Idempotency-Key.");
  }
  for (const [at, r] of storedByItem(stored)) results[at] = r;
  // One progress write after the other: each names how many are stored already.
  let written = Promise.resolve();
  const add = async (at: number, r: FeedItemResult) => {
    results[at] = r;
    written = written.then(() => progress?.record(Object.assign({}, r, { at })));
    await written;
  };
  const day = await workspaceToday(feed.workspaceId);
  if (mode === "state") {
    if (feedSetCount(items) > FEED_STATE_SETS_MAX) throw new Error(FEED_STATE_SETS_WORDS);
    // A note on an item of a set goes on the set's value (its period's one value); an item without a note gets no `note` in its answer, and a note of a
    // set that wrote nothing (the same set again, a refused or locked one) says so, in words about nothing but its own set.
    const done = await submitState(feed, items, mine, day, effects, results, progress);
    return done.map((r, i) => {
      if (items[i]?.note == null) return { ...r, note: undefined };
      return r.note ? r : { ...r, note: { saved: false, reason: "Nothing was written for this set, so the note was not saved." } };
    });
  }
  const one = async (at: number) => {
    await progress?.alive?.();
    const raw = items[at]!;
    const slug = String(raw?.metric ?? "");
    const named = raw?.period ? String(raw.period) : null;
    const target = mine.get(slug);
    // A Metric of another workspace, one the Feed does not feed and one whose API is off all read the same.
    if (!target) { await add(at, { metric: slug, period: named, status: "refused", code: "not_found", ...(raw?.note != null ? { note: { saved: false, reason: "The value was not recorded, so the note was not saved." } } : {}), detail: "This Feed does not submit values to that Metric." }); return; }
    if (typeof raw.value !== "number" || !Number.isFinite(raw.value)) { await add(at, { metric: slug, period: named, status: "refused", code: "not_a_number", ...(raw?.note != null ? { note: { saved: false, reason: "The value was not recorded, so the note was not saved." } } : {}), detail: "A value is a finite number." }); return; }
    const value = Number(raw.value);
    const hasNote = raw.note !== undefined && raw.note !== null;
    const breakdown = batchBreakdown(raw.breakdown);
    const period = named ?? periodStart(day, target.metric.period, await yearStartFor(feed.workspaceId, target.metric.period));
    const r = await submitValue({
      source: "api", sender: target.token, workspaceId: feed.workspaceId, accessKeyId: Number(feed.key.id) || undefined, import: true,
      text: JSON.stringify({ value, period, breakdown: breakdown.length ? breakdown : undefined }).slice(0, 4000),
      value: { value, breakdown }, period: named ?? undefined, valueNote: hasNote ? raw.note : undefined,
    }, effects);
    // Visibility: a Feed may not read values, so why a note was not kept is only ever about its own words.
    const noted = (kept?: NoteSaved): { note?: NoteSaved } => !hasNote ? {} : { note: kept && !kept.saved ? { saved: false, reason: ownNoteProblem(raw.note) } : kept ?? { saved: false, reason: "The value was not recorded, so the note was not saved." } };
    if (r.outcome === "proposed_locked") { await add(at, { metric: slug, period, status: "locked", ...noted(r.valueNote), detail: "The period is locked; the value went to the Metric's owner as a proposed correction." }); return; }
    if (!r.ok) { await add(at, { metric: slug, period, status: "refused", ...noted(), code: r.outcome.replace(/^rejected_/, ""), detail: r.outcome === "rejected_breakdown" || r.outcome === "rejected_rate_limited" ? r.detail : REFUSED[r.outcome] ?? "The Metric's rules refused the value." }); return; }
    const { data: state } = await db().from("period_states").select("state").eq("metric_id", target.metric.id).eq("period_start", period).maybeSingle();
    const waiting = state?.state === "approval";
    await add(at, { metric: slug, period, status: waiting ? "awaiting_approval" : "recorded", ...noted(r.valueNote), imported: Boolean(r.imported), detail: r.imported ? "Imported." : waiting ? `${DONE[r.outcome] ?? "Recorded."} It waits for Approval.` : DONE[r.outcome] ?? "Recorded." });
  };
  // One Metric's items stay in the order sent (In-period Aggregation); different Metrics do not meet, so a few run at once.
  const queues = new Map<string, number[]>();
  for (const at of items.keys()) {
    if (results[at]) continue;
    const slug = String(items[at]?.metric ?? "");
    const key = String(mine.get(slug)?.metric.id ?? slug);
    queues.set(key, [...(queues.get(key) ?? []), at]);
  }
  const waiting = [...queues.values()];
  let stopped = false;
  const worker = async () => {
    for (let queue = waiting.shift(); queue && !stopped; queue = waiting.shift()) {
      for (const at of queue) {
        if (stopped) return;
        await one(at).catch((e) => { stopped = true; throw e; });
      }
    }
  };
  // All are waited for before an error goes on: the batch is handed to a retry only once nothing here still writes.
  const failed = (await Promise.allSettled(Array.from({ length: FEED_METRICS_AT_ONCE }, worker))).find((w) => w.status === "rejected");
  if (failed) throw failed.reason;
  return results;
}

type Target = { metric: Metric; token: string };
/** When a State call stores its progress: after this many answers, or this long since the last time, which stays well
 * under BATCH_STALE_SECONDS. Storing rewrites the whole list, so storing after every set would grow with its square. */
const STORE_AFTER_RESULTS = 500;
const STORE_AFTER_MS = 10_000;

type SetGroup = { slug: string; named: string | null; target: Target | undefined; values: number[]; empty: boolean; bad: boolean; items: number; breakdown: BreakdownInput[]; /** The notes sent on the set's items, untrusted. */ notes: unknown[] };

/** An item's Breakdown as it is taken from a batch: only label, value and parent, cut to the lengths and rows a Feed may send. Untrusted input. */
function batchBreakdown(rows: FeedItem["breakdown"]): BreakdownInput[] {
  return (Array.isArray(rows) ? rows : []).slice(0, 500).map((r) => ({ label: Array.from(String(r?.label ?? "")).slice(0, 200).join(""), value: Number(r?.value), ...(typeof r?.parent === "string" ? { parent: Array.from(r.parent).slice(0, 200).join("") } : {}) }));
}

/** A State Feed's call (spec 0110, ticket 7): the items of one Metric and period are one set, the Feed's whole answer for that period, and each
 * set is one write that replaces the Feed's earlier set, or nothing when it is the same set (compared by value, in the core: a keyed fingerprint,
 * feed-state.ts). A set that cannot be taken whole (a value that is not a number, an empty set without the flag) is refused whole and the
 * earlier set stays. Every item gets the answer of its set; none holds a number. */
async function submitState(feed: FeedActor, items: FeedItem[], mine: Map<string, { metric: Metric; token: string }>, day: string, effects: SubmissionEffects, results: FeedItemResult[], progress?: BatchProgress<FeedItemResult>): Promise<FeedItemResult[]> {
  const groups = new Map<string, SetGroup>();
  const keyOf = feedSetKey;
  for (const raw of items) {
    const g = groups.get(keyOf(raw)) ?? { slug: String(raw?.metric ?? ""), named: raw?.period ? String(raw.period) : null, target: mine.get(String(raw?.metric ?? "")), values: [], empty: false, bad: false, items: 0, breakdown: [], notes: [] };
    g.items++;
    if (Array.isArray(raw?.breakdown) && raw.breakdown.length) g.breakdown = batchBreakdown(raw.breakdown);
    if (raw?.note !== undefined && raw.note !== null) g.notes.push(raw.note);
    if (raw?.empty === true) g.empty = true;
    else if (typeof raw?.value === "number" && Number.isFinite(raw.value)) g.values.push(raw.value);
    else if (raw?.value !== undefined && raw?.value !== null) g.bad = true;
    groups.set(keyOf(raw), g);
  }
  const done = new Map<string, FeedItemResult>();
  // A set answered by an earlier call of the same Idempotency-Key keeps that answer for its later items too.
  results.forEach((r, i) => done.set(keyOf(items[i]), r));
  // Progress is stored in stretches, before a later set is written and at the end. A call that dies before storing runs
  // those sets again, which writes nothing: the same set is answered unchanged.
  let pending: FeedItemResult[] = [];
  let storedAt = Date.now();
  const store = async () => {
    if (!pending.length) return;
    if (progress?.recordMany) await progress.recordMany(pending);
    else for (const r of pending) await progress?.record(r);
    pending = [];
    storedAt = Date.now();
  };
  for (const [at, raw] of items.entries()) {
    if (at < results.length) continue;
    const key = keyOf(raw);
    let r = done.get(key);
    if (!r) {
      if (pending.length >= STORE_AFTER_RESULTS || Date.now() - storedAt >= STORE_AFTER_MS) await store();
      await progress?.alive?.();
      r = await takeSet(feed, groups.get(key) as SetGroup, day, effects);
      done.set(key, r);
    }
    results.push(r);
    pending.push(r);
  }
  await store();
  return results;
}

/** What a set for a period that has not begun comes to without writing (spec 0131): a forecast keeps no set marks, so
 * "the same set" is the same figure as this Feed's standing forecast, and an empty set takes its forecasts away. Null:
 * the set is new and goes on to be written. */
async function forecastSetAnswer(feed: FeedActor, g: SetGroup, metric: Metric, period: string): Promise<FeedItemResult | null> {
  const standing = await latestForecast(feed.workspaceId, metric.id, period);
  const own = standing?.submitterId === feed.feedId ? standing : null;
  const said = (status: "unchanged" | "recorded", detail: string): FeedItemResult => (status === "unchanged" ? { metric: g.slug, period, status, detail } : { metric: g.slug, period, status, imported: false, detail });
  if (g.empty) {
    if (!own) return said("unchanged", "The period had no set from this Feed.");
    if (await isLocked(metric.id, period)) return { metric: g.slug, period, status: "locked", detail: "The period is locked; the set was not removed." };
    if (own.approvedBy) return said("unchanged", "Somebody approved this forecast, so it stays.");
    await withdrawForecasts(feed.workspaceId, metric.id, period, feed.feedId);
    return said("recorded", "The Feed's set was removed.");
  }
  const aggregation = await aggregationOf(metric.id);
  if (!own || !aggregation || own.value !== figureOfWithSummary(aggregation, foldInto(null, g.values), [])) return null;
  if (own.unreadable.breakdown || canonicalRows(own.breakdown ?? []) !== canonicalRows(g.breakdown)) return null;
  return said("unchanged", "The set is the one this Feed sent before.");
}

/** The one note of a set: the notes of its items, each once, joined; a note that is not text is passed on as it is, so the note rules refuse it. */
function setNote(notes: unknown[]): unknown {
  if (!notes.length) return undefined;
  const odd = notes.find((n) => typeof n !== "string");
  if (odd !== undefined) return odd;
  return [...new Set((notes as string[]).map((n) => n.trim()).filter(Boolean))].join("; ") || notes[0];
}

/** One set of a State call, taken or refused whole. */
async function takeSet(feed: FeedActor, g: SetGroup, day: string, effects: SubmissionEffects): Promise<FeedItemResult> {
  const refuse = (code: string, detail: string): FeedItemResult => ({ metric: g.slug, period: g.named, status: "refused", code, detail });
  if (!g.target) return refuse("not_found", "This Feed does not submit values to that Metric.");
  const { metric, token } = g.target;
  const period = g.named ?? periodStart(day, metric.period, await yearStartFor(feed.workspaceId, metric.period));
  if (g.breakdown.length && g.items > 1) return refuse("breakdown_not_allowed", "A State set of several values takes no Breakdown, because their Breakdowns cannot be merged: send one value with its Breakdown. The set was not taken and the earlier set stays.");
  if (g.bad) return refuse("not_a_number", "A value is a finite number; the set was not taken and the earlier set stays.");
  if (g.empty && (g.values.length || g.breakdown.length)) return refuse("empty_with_values", "A set is either empty or holds values, not both; the earlier set stays.");
  if (!g.empty && !g.values.length) return refuse("empty_set", "A set of no values is refused; send empty: true to say the period is empty.");
  const fingerprints = g.empty ? [] : await setFingerprints(feed.workspaceId, g.values, g.breakdown);
  const ahead = metric.accepts_future && period > periodStart(day, metric.period, await yearStartFor(feed.workspaceId, metric.period));
  if (ahead) { const answered = await forecastSetAnswer(feed, g, metric, period); if (answered) return answered; }
  // The same set, or nothing to remove: nothing is written, so no history, Approval, Workflow run or notification follows. "The same set" is the Feed's
  // last one even when its rows are gone (a Correction or a person's value took them away, or the Lock cleaned up): sent again it would count twice, so it
  // stays answered until the Feed's data really changes (spec 0110, "A resend after a Correction").
  const last = await lastSetFingerprint(metric.id, period, feed.feedId);
  const live = await liveSetFingerprint(feed.workspaceId, metric.id, period, feed.feedId);
  // An empty answer with no live set to remove does not forget the mark: where a person's value stands in the set's place, the Feed's resend of its
  // old set after an empty answer would otherwise count beside that value (spec 0110, "A person's value stands").
  if (g.empty) { if (live === null) return { metric: g.slug, period, status: "unchanged", detail: "The period had no set from this Feed." }; }
  else if (last !== null && fingerprints.includes(last)) return { metric: g.slug, period, status: "unchanged", detail: "The set is the one this Feed sent before." };
  // A locked period has no raw records left to put a set among, so a set has no figure to propose: it is answered locked and nothing is proposed, sent or written (a Feed's value for a locked period is a proposal only in Events mode; spec 0110 note).
  if (await isLocked(metric.id, period)) return { metric: g.slug, period, status: "locked", detail: "The period is locked; the set was not taken and nothing was proposed." };
  // The Feed's set was sent before but none of its rows is live: a person's value or a Correction stands in its place, so a changed set would be
  // counted beside it. It is refused, nothing is written or proposed, and the Owners are told once.
  // With "Feed wins over other channels" on (the default) the changed set instead replaces the person's figure, in the same write as it replaces the Feed's set.
  // Only under "Last": under every other Submission Rule a person's value is never replaced or summed away.
  const wins = !g.empty && last !== null && live === null && metric.submission_rule === "overwrite" && (await feedWinsOverPeople(feed.workspaceId, feed.feedId));
  // A rolled-up summary or baseline of earlier values cannot be split into people's and programs' values: it is treated like a person's edit and the changed set is refused.
  const mixed = wins && (await holdsRolledUp(feed.workspaceId, metric.id, period));
  if (!g.empty && last !== null && live === null && (!wins || mixed)) {
    await tellOwnersPeriodEdited(feed.workspaceId, metric.name, metric.id, period, feed.feedId);
    return refuse("period_edited_by_person", PERIOD_EDITED_WORDS);
  }
  if (g.empty) {
    // Taking the only set away would leave the period with no figure: refused, the set stays (spec 0110 note).
    const live = () => db().from("raw_records").select("id", { count: "exact", head: true }).eq("metric_id", metric.id).eq("period_start", period).eq("state", "live");
    const [{ count: loose }, { count: others }] = await Promise.all([live().is("feed_id", null), live().not("feed_id", "is", null).neq("feed_id", feed.feedId)]);
    if (!(loose ?? 0) && !(others ?? 0)) return refuse("would_be_empty", "The set is empty and the period would be left without a figure; the set stays.");
  }
  const aggregation = await aggregationOf(metric.id);
  if (!aggregation) return refuse("period", "The Metric's rules refused the value.");
  const summary = g.empty ? null : foldInto(null, g.values);
  // The set's own figure goes to the checks that come before the recording (Unusual Value, Lock's proposed Correction); the recording makes the period's figure.
  const value = summary ? (figureOfWithSummary(aggregation, summary, []) as number) : 0;
  const wish: ReplaceWish = { wins, afterPerson: last !== null };
  const r = await submitFeedSet({
    source: "api", sender: token, workspaceId: feed.workspaceId, accessKeyId: Number(feed.key.id), import: true,
    text: JSON.stringify({ set: g.values.length, period }).slice(0, 200), value: { value, breakdown: g.breakdown }, period: g.named ?? undefined,
    // A note goes on the set's value like on any value (Value Notes, spec 0064); an empty set takes none.
    valueNote: g.empty ? undefined : setNote(g.notes),
  }, feedSetRecording(feed.feedId, summary ? { fingerprint: fingerprints[0], summary } : null, wish), effects);
  if (r.outcome === "proposed_locked") return { metric: g.slug, period, status: "locked", detail: "The period is locked; the set was not taken and nothing was proposed." };
  if (!r.ok) return refuse(r.outcome.replace(/^rejected_/, ""), r.outcome === "rejected_rate_limited" || r.outcome === "rejected_not_replaceable" || r.outcome === "rejected_breakdown" ? r.detail : REFUSED[r.outcome] ?? "The Metric's rules refused the set.");
  if (wish.replaced) await tellOwnersFeedReplaced(feed.workspaceId, feed.feedId, metric.name, period);
  const { data: state } = await db().from("period_states").select("state").eq("metric_id", metric.id).eq("period_start", period).maybeSingle();
  const waiting = state?.state === "approval";
  // Visibility: a Feed may not read values, so why a note was not kept is only ever about its own words.
  const note = g.notes.length ? (r.valueNote && !r.valueNote.saved ? { saved: false as const, reason: ownNoteProblem(setNote(g.notes)) } : r.valueNote) : undefined;
  return { metric: g.slug, period, status: waiting ? "awaiting_approval" : "recorded", ...(note ? { note } : {}), imported: Boolean(r.imported), detail: `${g.empty ? "The Feed's set was removed." : "The set replaced this Feed's earlier set."}${waiting ? " It waits for Approval." : ""}` };
}
