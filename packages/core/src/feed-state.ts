// A Feed's State set (GLOSSARY: Feed, Raw Record, Period Figure, In-period Aggregation; spec 0110, ticket 7). A Feed in State mode sends
// the whole set of values it stands for in a period; the newest set replaces that Feed's earlier set and nothing else: another
// Feed's set and every person's value stay. The set is kept as one summary of eight live Raw Records marked with the Feed, and a
// keyed fingerprint of its sorted values, so an identical set is told from a changed one without keeping or comparing the values
// themselves (they are sealed, and a fingerprint of them is a keyed one: no plain hash of values is ever stored). A set of one value
// may carry a Breakdown (GLOSSARY: Breakdown): it is part of what "the same set" means, and is kept on the period's figure like any other.
import { kitLockRefusal } from "./kit-lock";
import { createHmac } from "node:crypto";
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { openRow, reserveIds } from "./sealed-columns";
import { workspaceCipher } from "./workspace-keys";
import { secretsKey } from "./secrets";
import { RULE_LABEL } from "./format";
import { aggregationOf, BREAKDOWN_REFUSED, BreakdownRefused, NOT_A_STEP_CODE, planRows, written, type BreakdownInput, type Recording } from "./record-value";
import { ratingRowOf } from "./rating-values";
import { scaleOf, takesValue } from "./rating-scale";
import { checkAgainstRange, rangeForWrite } from "./range-hold";
import { figureOfBlocks, orderBlocks, partsOf, setBlocksOf, summaryOf, type Summary } from "./raw-fold";
import type { InPeriodAggregation } from "./period-aggregation";

/** The error code of a State set on a Metric whose value may not be replaced (found in the core, before the database is asked). */
export const SET_NOT_REPLACEABLE_CODE = "SET_NOT_REPLACEABLE";

/** The most values one State call may hold (all sets of the call together): a set is one write, so it may be larger than an Events batch. */
export const FEED_STATE_MAX = 20_000;

/** The most sets (distinct Metric and period) one State call may hold: each set is one write, and the call has to end
 * well within the ten minutes its batch holds the Feed, or a later call's newer set could be overwritten. */
export const FEED_STATE_SETS_MAX = 2_000;

/** What a call with more sets than FEED_STATE_SETS_MAX is told. */
export const FEED_STATE_SETS_WORDS = `items: a State call holds at most ${FEED_STATE_SETS_MAX} sets (one set is one Metric and period). Send the rest in another call.`;

/** Which set an item of a State call belongs to: its Metric and period as written. */
export function feedSetKey(item: { metric?: unknown; period?: unknown } | null | undefined): string {
  return `${String(item?.metric ?? "")}\0${item?.period ? String(item.period) : ""}`;
}

/** How many sets the items of a State call make. */
export function feedSetCount(items: readonly { metric?: unknown; period?: unknown }[]): number {
  return new Set(items.map(feedSetKey)).size;
}

/** A Feed's way of updating: State (its newest set replaces its earlier set) or Events (every value stays). New Feeds are State; Feeds that existed stay Events. */
export type FeedUpdateMode = "state" | "events";

const PURPOSE = "raw_records.set_fingerprint";

/** A Breakdown's rows as text to compare, the order they were sent in left out. Holds values: compared or keyed only, never stored or sent. */
export function canonicalRows(rows: readonly BreakdownInput[]): string {
  return JSON.stringify(rows.map((r) => JSON.stringify([r.label.trim(), r.parent?.trim() ?? "", r.value])).sort());
}

/** The text a set's fingerprint is made of: its values sorted, so the order sent does not matter, their count, and its Breakdown when it has one (without one the text is what it always was, so stored marks still match). */
const canonical = (values: readonly number[], rows: readonly BreakdownInput[]) => `${[...values].sort((a, b) => a - b).map((v) => String(v === 0 ? 0 : v)).join("\n")}\n#${values.length}${rows.length ? `\n@${canonicalRows(rows)}` : ""}`;

/** The fingerprints a set has under the Workspace's keys, the current one first: a keyed hash, so holding a Workspace's id and a guess at its values is not enough to ask whether it holds them. Where the Workspace seals nothing the key is the Installation's secret. */
export async function setFingerprints(workspaceId: string, values: readonly number[], rows: readonly BreakdownInput[] = []): Promise<string[]> {
  const text = canonical(values, rows);
  const cipher = await workspaceCipher(workspaceId);
  const sealed = cipher.blindIndexes(PURPOSE, text);
  if (sealed.length) return sealed;
  const base = secretsKey() ?? Buffer.from(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "", "utf8");
  // Closed, not open: with no secret at all the key would be guessable, so no fingerprint is made.
  if (base.length === 0) throw new Error("No secret to key set fingerprints with.");
  const key = createHmac("sha256", base).update("ziffr-feed-set").digest();
  return [`f1.${createHmac("sha256", key).update(`${workspaceId}\0${text}`).digest("base64url")}`];
}

/** The fingerprint of the Feed's live set in a period, null when it has none. Read only to compare, never sent anywhere. */
export async function liveSetFingerprint(workspaceId: string, metricId: number, period: string, feedId: string): Promise<string | null> {
  const { data } = await db().from("raw_records").select("set_fingerprint").eq("workspace_id", workspaceId).eq("metric_id", metricId).eq("period_start", period).eq("feed_id", feedId).eq("state", "live").eq("summary_part", "first").limit(1);
  return ((data ?? [])[0]?.set_fingerprint as string | null | undefined) ?? null;
}

/** The fingerprint of the last set the Feed sent for the period, live or not (a Correction or a person's value may have taken its rows away), null when its last word was an empty period or it sent none. A resend of it is answered unchanged. */
export async function lastSetFingerprint(metricId: number, period: string, feedId: string): Promise<string | null> {
  const { data } = await db().from("feed_set_marks").select("fingerprint").eq("feed_id", feedId).eq("metric_id", metricId).eq("period_start", period).maybeSingle();
  return (data?.fingerprint as string | undefined) ?? null;
}

/** What a Feed is told when a person changed the period and its changed set was not used. Holds no number and no value. */
export const PERIOD_EDITED_WORDS = "A person changed this period's figure; the Feed's new set was not used and nothing was written. The same set sent again is answered unchanged.";

/** Tells the Workspace's Owners once for each (Feed, period) that a person's value stands and the Feed's changed set was not used: the claim is one atomic update, so a Feed that retries sends one notice, never a second. Never fails the call that caused it. */
export async function tellOwnersPeriodEdited(workspaceId: string, metricName: string, metricId: number, period: string, feedId: string): Promise<void> {
  try {
    const { data: claimed } = await db().from("feed_set_marks").update({ edit_noticed: true }).eq("feed_id", feedId).eq("metric_id", metricId).eq("period_start", period).eq("edit_noticed", false).select("feed_id");
    if (!claimed?.length) return;
    const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner");
    const subject = `A Feed's new values were not used: ${metricName}`;
    const text = `A person changed the figure of ${metricName} for the period starting ${period}, and a Feed then sent a different set of values for it. The person's figure stays and the Feed's new set was not used, so nothing was counted twice. If the Feed's set should count, undo the person's change; the next period starts fresh.`;
    for (const o of owners ?? []) await deliverNotice(workspaceId, { recipientId: o.user_id as string, senderId: null, subject, text, link: null });
  } catch (e) {
    console.error("The Feed notice could not be sent:", e instanceof Error ? e.message : e);
  }
}

/** What the Owners are told once a Feed's changed set replaced a person's figure for a period (the switch "Feed wins over other channels" is on). Holds no number and no value. */
export async function tellOwnersFeedReplaced(workspaceId: string, feedId: string, metricName: string, period: string): Promise<void> {
  try {
    const { data: feed } = await db().from("feeds").select("name").eq("workspace_id", workspaceId).eq("person_id", feedId).maybeSingle();
    const feedName = typeof feed?.name === "string" && feed.name ? feed.name : "A Feed";
    const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner");
    const subject = `${feedName} replaced a figure entered by hand: ${metricName}`;
    const text = `A person changed the figure of ${metricName} for the period starting ${period}, and the Feed "${feedName}" then sent a different set of values for it. The Feed wins over other channels, so its new set now stands in place of what people entered by hand. Values from other programs were not touched. Undo the Feed's write to bring the hand-entered figure back (a value with a Breakdown cannot be undone: enter it again), or turn off "Feed wins over other channels" on the Feed.`;
    for (const o of owners ?? []) await deliverNotice(workspaceId, { recipientId: o.user_id as string, senderId: null, subject, text, link: null });
  } catch (e) {
    console.error("The Feed notice could not be sent:", e instanceof Error ? e.message : e);
  }
}

/** A set to write: its summary and fingerprint, or null to remove the Feed's set (the Feed said the period is empty). */
export type SetWrite = { fingerprint: string; summary: Summary } | null;

const ATTEMPTS = 12;
const BUDGET_MS = 5000;
const CONFLICT = "ZF409";

/** Whether a live Raw Record with no Feed is a rolled-up summary part (summary_part) or a baseline (written before a value in the same write, so its write_id is not its own id). Such a row carries the source of the write that made it, not of the values inside. Keep in step with record_feed_set. */
export const isRolledUp = (r: { summary_part: string | null; write_id: number | null; id: number }): boolean => r.summary_part !== null || (r.write_id !== null && Number(r.write_id) !== Number(r.id));

/** Whether the period holds a live rolled-up summary or baseline that no Feed owns: with "Feed wins over other channels" on, the Feed's changed set is then refused, because the summary cannot be split into people's and programs' values. */
export async function holdsRolledUp(workspaceId: string, metricId: number, period: string): Promise<boolean> {
  const { data, error } = await db().from("raw_records").select("id, summary_part, write_id").eq("workspace_id", workspaceId).eq("metric_id", metricId).eq("period_start", period).eq("state", "live").is("feed_id", null);
  if (error) throw new Error("The period's values did not read.");
  return ((data ?? []) as { id: number; summary_part: string | null; write_id: number | null }[]).some(isRolledUp);
}

/** What a Feed's set asks of its recording: `wins` (the switch is on), `afterPerson` (it sent a set before), and, filled in by the recording, `replaced` (people's rows were taken). */
export type ReplaceWish = { wins: boolean; afterPerson: boolean; replaced?: boolean };

/** The sources a person enters a value by: the web form (also the self-check and a filled-in value), a Correction (source "correction"), a reply by mail, Slack, Telegram,
 * Teams and WhatsApp. A value a program sent (source "api": an Access Key, MCP, a Connector, an Events-mode Feed) is not a person's and stays when a Feed wins. Keep in step with record_feed_set. */
export const PEOPLE_SOURCES: readonly string[] = ["web_form", "correction", "mail", "slack", "telegram", "teams", "whatsapp"];

type OwnWrite = { aggregation: InPeriodAggregation; before: number | null; feed: string; person: string | null | undefined; rawRows: readonly { id: number; part: string | null; feed: string | null; source: string | null; value: unknown }[]; hasBreakdown: boolean; empty: boolean };
type Refused = { why: (period: string) => string };

/** How a set is written into a period that has a figure, or why it is not: a Feed replaces only what it wrote itself (spec 0110). Under "Last" the figure is
 * the Feed's to replace (overwrite). Under every other Submission Rule a person's and another Feed's values stay as they are: "add up" counts the set
 * beside them ("add"), "keep both" keeps it beside them ("insert") and takes no empty set, "no second value" refuses it. The words hold no value. */
async function ownWrite(metric: { id: number; submission_rule: string }, latest: { id: number; entered_by?: string | null; submitter_id?: string | null }, o: OwnWrite): Promise<"overwrite" | "add" | "insert" | Refused> {
  const rule = metric.submission_rule;
  // A Correction keeps the value's submitter, so the submitter alone does not say a value is still the Feed's: the live Raw Records do. A Correction
  // takes all of them away and leaves one of its own.
  const own = o.rawRows.some((r) => r.feed === o.feed);
  // A value somebody filled in for this Feed is the Feed's to replace under any rule, until a Correction stands in its place.
  const filled = latest.entered_by != null && latest.submitter_id === o.person && (own || !o.rawRows.some((r) => r.source === "correction"));
  if (rule === "overwrite" || filled) return "overwrite";
  if (rule === "keep_both") {
    // An empty set would write the figure made of the values that stay, which here is somebody's number recorded a second time as the Feed's.
    if (o.empty) return { why: (period) => `This Metric keeps every value for ${period}, so an empty period cannot take back the Feed's value there.` };
    return own && latest.submitter_id === o.person ? "overwrite" : "insert";
  }
  // The new figure is made from the period's live Raw Records, so they must make the figure that stands: what is not among them would be lost.
  const older = summaryOf(o.rawRows.filter((r) => r.feed === null && r.part !== null));
  const sets = setBlocksOf(o.rawRows);
  const loose = o.rawRows.filter((r) => r.feed === null && r.part === null).map((r) => ({ id: r.id, value: r.value as number }));
  const made = older === undefined || sets === undefined ? null : figureOfBlocks(o.aggregation, orderBlocks(older, loose, sets));
  if (made === null || o.before === null || Math.abs(made - o.before) > 1e-9 * Math.max(1, Math.abs(o.before))) {
    return { why: (period) => `This Metric's figure for ${period} holds values that are no longer kept one by one, so the Feed's own part of it cannot be replaced.` };
  }
  if (!o.rawRows.some((r) => r.feed !== o.feed)) return "overwrite";
  if (rule !== "add") return { why: (period) => `This Metric already has a value for ${period} from someone else, and its "How a period's value is made" setting keeps one value, so the Feed's set is not taken. Set it to "${RULE_LABEL.overwrite}" or "${RULE_LABEL.add}" on the Metric's page, or stop sending this Metric from this Feed.` };
  // Breakdown rows of several writers cannot be told apart, so a set does not go beside them.
  const { count, error } = await db().from("breakdown_rows").select("id", { count: "exact", head: true }).eq("observation_id", latest.id);
  if (error || count || o.hasBreakdown) return { why: (period) => `The value for ${period} has a Breakdown and holds values from others too, and Breakdowns cannot be merged.` };
  return "add";
}

/** The recording of a Feed's set, for takeValue (as recordObservation is for a value): the Feed's earlier set is replaced in the same transaction as the new Period Figure, made from every live block of the period (people's values, the older fold, other Feeds' sets) and the new set. A State Feed replaces its own set whatever the rule, and no one else's values (ownWrite). `wish` says the Feed wins over other channels and its earlier set was sent; whether the period then has no live rows of the Feed is read again at every try, and `wish.replaced` tells afterwards whether people's rows were taken. */
export function feedSetRecording(feedId: string, set: SetWrite, wish: ReplaceWish = { wins: false, afterPerson: false }): Recording {
  return async (workspaceId, metric, period, _value, row, imported, rows) => {
    const cipher = await workspaceCipher(workspaceId);
    const [[newId], rowIds, aggregation] = await Promise.all([reserveIds("observations", 1), rows.length ? reserveIds("breakdown_rows", rows.length) : Promise.resolve([] as number[]), aggregationOf(metric.id)]);
    if (!aggregation) return { data: null, error: { message: "The Metric's In-period Aggregation did not read." } };
    // A Rating (spec 0122) is read again here by id, as recordObservation does: a Feed's set never adds Steps up, and the figure it makes must be one Step.
    const rating = await ratingRowOf(workspaceId, metric.id);
    const scale = rating ? scaleOf(rating.scale) : null;
    if (rating && (!scale || set !== null)) return { data: null, error: { message: "A Rating takes a Step by itself, not a Feed's set of rows.", code: NOT_A_STEP_CODE } };
    const range = await rangeForWrite(workspaceId, metric.id);
    // The set's Breakdown, sealed as any value's: the write replaces the period's rows with these (none: the rows go).
    let planned: Record<string, unknown>[];
    try {
      planned = planRows(cipher, false, [], rows, rowIds);
    } catch (e) {
      if (e instanceof BreakdownRefused) return { data: null, error: { message: e.message, code: BREAKDOWN_REFUSED } };
      throw e;
    }
    const started = Date.now();
    for (let attempt = 0; attempt < ATTEMPTS && Date.now() - started < BUDGET_MS; attempt++) {
      const { data, count } = await db().from("observations").select("id, value, value_sealed, entered_by, submitter_id", { count: "exact" }).eq("workspace_id", workspaceId).eq("metric_id", metric.id).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
      const latest = ((data ?? []) as { id: number; value?: unknown; value_sealed?: unknown }[])[0] ?? null;
      const earlier = count ?? (latest ? 1 : 0);
      const before = latest ? (openRow(cipher, "observations", latest as Record<string, unknown>).value as number | null) : null;
      const { data: rawData } = await db().from("raw_records").select("id, value, value_sealed, summary_part, feed_id, source, write_id").eq("workspace_id", workspaceId).eq("metric_id", metric.id).eq("period_start", period).eq("state", "live").order("id");
      const rawRows = ((rawData ?? []) as { id: number; summary_part: string | null; feed_id: string | null; source: string | null; write_id: number | null }[]).map((r) => ({ id: Number(r.id), part: r.summary_part, feed: r.feed_id, source: r.source, mixed: isRolledUp(r), person: r.feed_id === null && !isRolledUp(r) && PEOPLE_SOURCES.includes(String(r.source)), value: openRow(cipher, "raw_records", r as Record<string, unknown>).value }));
      // Re-decided at every try: the Feed's own rows may have come back, or gone, since the last one.
      const replacePeople = metric.submission_rule === "overwrite" && wish.wins && wish.afterPerson && !rawRows.some((r) => r.feed === feedId);
      // A rolled-up summary or baseline may hold people's and programs' values together and cannot be split: takeSet refuses before this; if one appeared meanwhile, nothing is written.
      if (replacePeople && rawRows.some((r) => r.mixed)) return { data: null, error: { message: "The period holds a rolled-up summary of earlier values." } };
      const loose = rawRows.filter((r) => r.feed === null && !(replacePeople && r.person));
      const others = setBlocksOf(rawRows.filter((r) => r.feed !== feedId));
      const older = summaryOf(loose.filter((r) => r.part !== null));
      // A value that does not open, or a summary that is not whole, is not trusted: the period is left as it is.
      if (older === undefined || others === undefined || !rawRows.every((r) => typeof r.value === "number")) return { data: null, error: { message: "The period's values did not open." } };
      // Feed wins over other channels: the people's live rows are superseded by this write (record_feed_set, replace_people), so they make no block; other programs' rows stay.
      const blocks = orderBlocks(older, loose.filter((r) => r.part === null).map((r) => ({ id: r.id, value: r.value as number })), others);
      const after = figureOfBlocks(aggregation, set ? [...blocks, set.summary] : blocks);
      // Nothing is left in the period without the set: there is no figure to keep, and Undo takes the set back.
      if (after === null) return { data: null, error: { message: "The period would hold no value." } };
      const way = latest ? await ownWrite(metric, latest, { aggregation, before, feed: feedId, person: row.submitter_id, rawRows, hasBreakdown: rows.length > 0, empty: set === null }) : "insert";
      if (typeof way !== "string") return { data: null, error: { code: SET_NOT_REPLACEABLE_CODE, message: `${way.why(period)} Nothing was written and the earlier set stays.` } };
      if (rating && (!scale || !takesValue(scale, Number(after)))) return { data: null, error: { message: "A Rating's figure is one of the Steps of its Scale.", code: NOT_A_STEP_CODE } };
      const ids = await reserveIds("raw_records", 8);
      const parts = set ? partsOf(set.summary).map((p, i) => ({ id: ids[i], part: p.part, ...written(cipher, "raw_records", ids[i], p.value) })) : [];
      // A value the same as the stored one keeps the stored text, so a sealed rewrite is not counted as a change (see recordObservation).
      const same = way !== "insert" && before === after && typeof latest?.value_sealed === "string";
      const obs = same ? { value: null, value_sealed: latest!.value_sealed as string } : written(cipher, "observations", way === "insert" ? newId : latest!.id, after);
      const check = await checkAgainstRange(workspaceId, { metricId: metric.id, period }, range, after, row.submitter_id);
      const asStored = (r: { value?: unknown; value_sealed?: unknown }) => (typeof r.value_sealed === "string" ? r.value_sealed : String(r.value));
      const { data: id, error } = await db().rpc("record_feed_set", {
        p_metric: metric.id, p_period: period, p_op: way, p_new_id: newId, p_value: obs.value, p_value_sealed: obs.value_sealed, p_submitter: row.submitter_id, p_source: row.source,
        p_access_key: row.access_key_id, p_imported: imported, p_expect_id: latest?.id ?? null, p_expect_count: earlier, p_expect_value: latest ? asStored(latest) : null,
        p_expect_rows: null, p_rows: planned, p_entered_by: row.entered_by ?? null, p_hold: check.hold, p_fits: check.fits,
        p_set: { feed_id: feedId, fingerprint: set?.fingerprint ?? null, id: ids[0], expect_live: rawRows.length, expect_max: rawRows.length ? rawRows[rawRows.length - 1].id : 0, parts, ...(replacePeople ? { replace_people: true } : {}) },
      });
      wish.replaced = replacePeople && rawRows.some((r) => r.person);
      if (error?.code === CONFLICT) { await new Promise((r) => setTimeout(r, 5 + Math.random() * 15 * (attempt + 1))); continue; }
      if (kitLockRefusal(error)) throw kitLockRefusal(error)!;
      if (error) return { data: null, error: { message: error.message, code: error.code } };
      return { data: { observation_id: Number(id), outcome: !latest ? "recorded" : way === "insert" ? "kept_both" : way === "add" ? "added" : "overwritten", before, after, earlier, ...(check.hold ? { heldOutsideRange: true } : {}), ...(check.fits ? { fitsRange: true } : {}) }, error: null };
    }
    return { data: null, error: { message: "The period kept changing; try again." } };
  };
}
