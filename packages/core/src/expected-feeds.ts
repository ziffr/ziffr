// Expected By and Late Notice (GLOSSARY: Expected By, Late Notice, Feed): the numbers a Feed sends, one line per Metric and
// period, with the day each is expected and the day it arrived, and one email to a person who asked to be told when one is
// late. It is about numbers, never about when a Feed runs. Calculated Metrics are never here.
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";
import { visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { awayAmong } from "./away-counts";
import { db } from "./db";
import { deliverUploadReminder } from "./deliveries";
import { refuseInDemo } from "./demo";
import { feedIdsAmong } from "./feed-people";
import { yearStartFor } from "./fiscal-year";
import { isoDay } from "./iso-day";
import { editableMetric } from "./metrics";
import { askedAgain, type PeriodRead } from "./period-still-asked";
import { periodEnd, periodLabel, periodStart, shiftPeriod } from "./periods";
import { openRows } from "./sealed-columns";
import type { Metric, Period } from "./types";
import { recordVersion } from "./versions";
import { workspaceSettingsOf } from "./workspace-row";
import { localTime, workspaceClock } from "./workspace-clock";
import { allRows, getMetrics, mustRead } from "./workspace-data";

/** How many days after its period ends a number is expected, unless the Metric says otherwise. */
export const DEFAULT_EXPECTED_DAYS = 3;
/** The most days a Metric may give a Feed. */
export const MAX_EXPECTED_DAYS = 90;
/** How many periods past their expected day are listed, beside the running one and the ended ones still within their days. */
const PAST_EXPECTED = 3;
/** What marks a queued Delivery as a late notice, followed by its period (its external reference). */
const LATE_REF = "late-feed:";
/** The most ids one query filters by. */
const CHUNK = 200;
const UNREAD = "Ziffr could not read the numbers your Feeds send. Try again in a moment.";

const chunks = <T>(all: T[]) => Array.from({ length: Math.ceil(all.length / CHUNK) }, (_, i) => all.slice(i * CHUNK, (i + 1) * CHUNK));

/** One number a Feed sends: a Metric and a period. `day` is the day it is expected, `arrived` the day it came (both in the
 * Workspace's time zone), `lateDays` how long past `day` it came or still is missing. `feedPath` leads to the Feed, and is
 * null for someone who may not manage Feeds. */
export type ExpectedNumber = { metricId: number; slug: string; name: string; period: string; label: string; day: string; arrived: string | null; lateDays: number; feedPath: string | null };

type Fed = { metric: Metric; days: number; since: string };

/** The Metrics of the Workspace that take their numbers from a Feed: not Calculated, not archived, with a Feed's own
 * Token. `since` is the day the first such Feed was added: no period that ended before it is expected of a Feed. */
async function fedMetrics(ws: string, timeZone: string, ids?: number[]): Promise<Fed[]> {
  const metrics = (await getMetrics(ws)).filter((m) => !m.formula && !m.archived_at && (!ids || ids.includes(m.id)));
  const tokens: { metric_id: number; submitter_id: string; created_at: string }[] = [];
  for (const part of chunks(metrics.map((m) => m.id))) {
    tokens.push(...(await allRows<(typeof tokens)[number]>((from, to) => mustRead(db().from("tokens").select("metric_id, submitter_id, created_at").eq("workspace_id", ws).in("metric_id", part).is("stands_in_for", null).order("id").range(from, to), UNREAD))));
  }
  const people = [...new Set(tokens.map((t) => t.submitter_id))];
  const feeds = new Set<string>();
  for (const part of chunks(people)) for (const id of await feedIdsAmong(part)) feeds.add(id);
  const since = new Map<number, string>();
  for (const t of tokens) {
    if (!feeds.has(t.submitter_id)) continue;
    const day = localTime(new Date(t.created_at), timeZone).day;
    const known = since.get(Number(t.metric_id));
    if (!known || day < known) since.set(Number(t.metric_id), day);
  }
  const fed = metrics.filter((m) => since.has(m.id));
  const days = new Map<number, number>();
  for (const part of chunks(fed.map((m) => m.id))) {
    const { data } = await mustRead(db().from("metrics").select("id, expected_days").eq("workspace_id", ws).in("id", part), UNREAD);
    for (const r of (data ?? []) as { id: number; expected_days: number | null }[]) if (r.expected_days !== null) days.set(r.id, r.expected_days);
  }
  return fed.map((metric) => ({ metric, days: days.get(metric.id) ?? DEFAULT_EXPECTED_DAYS, since: since.get(metric.id)! }));
}

/** The periods listed for a Metric, newest first: the running one, then ended ones back to the third whose expected day
 * has passed, so a late one is listed whatever the days are. None that ended before the Feed was added. */
async function periodsOf(ws: string, fed: Fed, today: string) {
  const span: Period = fed.metric.period;
  const yearStart = await yearStartFor(ws, span);
  const current = periodStart(today, span, yearStart);
  const listed: { period: string; label: string; expected: string }[] = [];
  for (let n = 0, past = 0; past < PAST_EXPECTED; n++) {
    const period = shiftPeriod(current, span, -n);
    const end = periodEnd(period, span);
    if (end < fed.since) break;
    const expected = isoDay(addDays(parseISO(end), fed.days));
    if (expected < today) past++;
    listed.push({ period, label: periodLabel(period, span, yearStart), expected });
  }
  return listed;
}

/** When each of these periods' numbers arrived, keyed "metric:period"; no entry: not in yet. A value sent back or rejected
 * is not in, nor one only so far while its period runs; once the period ended a running total counts as in, because a
 * Workflow keeps it so far until its Due Date. Reads no number. */
async function arrivals(ws: string, spans: Map<number, Period>, periods: string[], timeZone: string, today: string): Promise<Map<string, string>> {
  const metricIds = [...spans.keys()];
  const first = new Map<string, string>();
  const not = new Set<string>();
  for (const part of chunks(metricIds)) {
    if (!periods.length) break;
    const [values, states] = await Promise.all([
      allRows<{ metric_id: number; period_start: string; created_at: string }>((from, to) => mustRead(db().from("observations").select("metric_id, period_start, created_at").eq("workspace_id", ws).in("metric_id", part).in("period_start", periods).order("created_at").order("id").range(from, to), UNREAD)),
      allRows((from, to) => mustRead(db().from("period_states").select("row_key, metric_id, period_start, state, so_far, rejected, unapproved, note").eq("workspace_id", ws).in("metric_id", part).in("period_start", periods).order("metric_id").order("period_start").range(from, to), UNREAD)),
    ]);
    for (const v of values) {
      const key = `${v.metric_id}:${v.period_start}`;
      if (!first.has(key)) first.set(key, localTime(new Date(v.created_at), timeZone).day);
    }
    for (const s of (await openRows("period_states", ws, states as { row_key: string }[])) as unknown as (NonNullable<PeriodRead["state"]> & { metric_id: number; period_start: string })[]) {
      if ((s.so_far && periodEnd(s.period_start, spans.get(Number(s.metric_id))!) >= today) || askedAgain(s)) not.add(`${s.metric_id}:${s.period_start}`);
    }
  }
  for (const key of not) first.delete(key);
  return first;
}

/** The numbers Feeds send to these Metrics, per period. Who may see them is the caller's question. */
async function numbersOf(ws: string, fed: Fed[], timeZone: string, today: string, linkFeeds: boolean): Promise<ExpectedNumber[]> {
  const listed = await Promise.all(fed.map(async (f) => ({ f, periods: await periodsOf(ws, f, today) })));
  const came = await arrivals(ws, new Map(fed.map((f) => [f.metric.id, f.metric.period])), [...new Set(listed.flatMap((l) => l.periods.map((p) => p.period)))], timeZone, today);
  return listed.flatMap(({ f, periods }) => periods.map((p) => {
    const arrived = came.get(`${f.metric.id}:${p.period}`) ?? null;
    return {
      metricId: f.metric.id, slug: f.metric.slug, name: f.metric.name, period: p.period, label: p.label, day: p.expected, arrived,
      lateDays: Math.max(0, differenceInCalendarDays(parseISO(arrived ?? today), parseISO(p.expected))),
      feedPath: linkFeeds ? "/connectors/coming-in/feeds" : null,
    };
  }));
}

/** The words of one line's state: "expected by 3 February", "arrived 2 February", "2 days late · check the feed". Pure. */
export function expectedWords(n: Pick<ExpectedNumber, "day" | "arrived" | "lateDays">): string {
  const date = (day: string) => format(parseISO(day), "d MMMM");
  const late = n.lateDays === 1 ? "1 day late" : `${n.lateDays} days late`;
  if (n.arrived) return n.lateDays ? `arrived ${date(n.arrived)}, ${late}` : `arrived ${date(n.arrived)}`;
  return n.lateDays ? `${late} · check the feed` : `expected by ${date(n.day)}`;
}

/** The numbers the actor's Feeds send, for the Schedule: only Metrics the person may see, so a key is given none. */
export async function expectedNumbers(actor: Actor, now: Date = new Date()): Promise<ExpectedNumber[]> {
  if (actor.key || actor.viaKey || !actor.personId) return [];
  const ws = actor.workspaceId;
  const { timeZone } = await workspaceClock(actor);
  const fed = await fedMetrics(ws, timeZone);
  if (!fed.length) return [];
  const seen = await visibleMetricIds(ws, actor.personId, fed.map((f) => f.metric));
  return numbersOf(ws, fed.filter((f) => seen.has(f.metric.id)), timeZone, localTime(now, timeZone).day, actor.role === "owner" || actor.role === "admin");
}

/** The Metric when the actor is a signed-in person who may see it; else Forbidden, so nothing is learnt of others. */
async function seenMetric(actor: Actor, metricId: unknown): Promise<Metric> {
  if (actor.key || actor.viaKey || !actor.personId || !Number.isSafeInteger(metricId)) throw new Forbidden();
  const m = (await getMetrics(actor.workspaceId)).find((x) => x.id === metricId);
  if (!m || !(await visibleMetricIds(actor.workspaceId, actor.personId, [m])).has(m.id)) throw new Forbidden();
  return m;
}

/** What a Metric's page shows of it: the days a Feed has and whether the actor is told when a number is late. Null for a
 * Metric no Feed sends to. */
export async function expectedSetting(actor: Actor, metricId: number): Promise<{ days: number; tell: boolean } | null> {
  const m = await seenMetric(actor, metricId);
  const [fed] = await fedMetrics(actor.workspaceId, (await workspaceClock(actor)).timeZone, [m.id]);
  if (!fed) return null;
  const { data } = await mustRead(db().from("feed_late_tells").select("person_id").eq("workspace_id", actor.workspaceId).eq("metric_id", m.id).eq("person_id", actor.personId), UNREAD);
  return { days: fed.days, tell: Boolean((data as unknown[] | null)?.length) };
}

/** Changes how many days after a period ends the Metric's number is expected. Only who may edit the Metric. */
export async function setExpectedDays(actor: Actor, metricId: number, days: unknown): Promise<void> {
  refuseInDemo(actor);
  const m = await editableMetric(actor, metricId, "when its number is expected");
  if (!Number.isInteger(days) || (days as number) < 0 || (days as number) > MAX_EXPECTED_DAYS) throw new Error(`Give a whole number of days from 0 to ${MAX_EXPECTED_DAYS}.`);
  const { error } = await db().from("metrics").update({ expected_days: days }).eq("workspace_id", actor.workspaceId).eq("id", m.id);
  if (error) throw new Error("It could not be saved. Try again in a moment.");
  await recordVersion("metric", m.id, actor.personId, { message: `A Feed's number is expected ${days} days after the period ends.` });
}

/** The newest period whose number is late today, or null. */
async function lateNow(ws: string, fed: Fed, timeZone: string, today: string): Promise<ExpectedNumber | null> {
  const numbers = await numbersOf(ws, [fed], timeZone, today, false);
  return numbers.find((n) => !n.arrived && n.day < today) ?? null;
}

/** Switches "Tell me if it is late" on or off for the actor. Off until switched on. Switching on sends nothing now: a
 * number already late is left out, so the first mail is about the next one. */
export async function setLateTell(actor: Actor, metricId: number, on: unknown, now: Date = new Date()): Promise<void> {
  refuseInDemo(actor);
  const m = await seenMetric(actor, metricId);
  const ws = actor.workspaceId;
  if (on !== true) {
    const { error } = await db().from("feed_late_tells").delete().eq("workspace_id", ws).eq("metric_id", m.id).eq("person_id", actor.personId);
    if (error) throw new Error("Your choice could not be saved. Try again in a moment.");
    return;
  }
  const { timeZone } = await workspaceClock(actor);
  const [fed] = await fedMetrics(ws, timeZone, [m.id]);
  if (!fed) throw new Error("No Feed sends a number to this Metric.");
  const late = await lateNow(ws, fed, timeZone, localTime(now, timeZone).day);
  // Already on: the row stays as it is, so saving again never skips a mail that is due.
  const { error } = await db().from("feed_late_tells").upsert({ workspace_id: ws, metric_id: m.id, person_id: actor.personId, told_period: late?.period ?? null }, { onConflict: "metric_id,person_id", ignoreDuplicates: true });
  if (error) throw new Error("Your choice could not be saved. Try again in a moment.");
}

/** The day's late notices of one Workspace, as part of its run: one email per Metric and period to each person who asked,
 * only while they still see the Metric and the number is still missing. Returns how many went. Checks no Actor: only the
 * run calls it. */
export async function sendLateFeedNotices(ws: string, day: string): Promise<number> {
  const timeZone = ((await workspaceSettingsOf(ws))?.time_zone as string | undefined) ?? "UTC";
  const rows = await allRows<{ metric_id: number; person_id: string; told_period: string | null }>((from, to) => mustRead(db().from("feed_late_tells").select("metric_id, person_id, told_period").eq("workspace_id", ws).order("metric_id").order("person_id").range(from, to), UNREAD));
  if (!rows.length) return 0;
  const persons = [...new Set(rows.map((r) => r.person_id))];
  const [fed, members, away] = await Promise.all([
    fedMetrics(ws, timeZone, [...new Set(rows.map((r) => r.metric_id))]),
    allRows<{ user_id: string }>((from, to) => mustRead(db().from("memberships").select("user_id").eq("workspace_id", ws).order("user_id").range(from, to), UNREAD)),
    awayAmong(ws, persons, day),
  ]);
  const inside = new Set(members.map((m) => m.user_id));
  const late = new Map<number, ExpectedNumber>();
  for (const f of fed) {
    const n = await lateNow(ws, f, timeZone, day);
    if (n) late.set(f.metric.id, n);
  }
  let sent = 0;
  for (const person of persons) {
    // Someone Away is told when they are back, if the number is still missing: nothing is marked now.
    if (!inside.has(person) || away.has(person)) continue;
    const theirs = rows.filter((r) => r.person_id === person && late.has(r.metric_id) && !(r.told_period && r.told_period >= late.get(r.metric_id)!.period));
    if (!theirs.length) continue;
    const seen = await visibleMetricIds(ws, person, fed.map((f) => f.metric));
    for (const r of theirs.filter((t) => seen.has(t.metric_id))) {
      // One mail's failure never holds back the others.
      try {
        if (await tell(ws, person, late.get(r.metric_id)!, r.told_period)) sent++;
      } catch (e) {
        console.error("A late notice failed:", e instanceof Error ? e.message : e);
      }
    }
  }
  return sent;
}

/** Whether a queued late notice may still leave: its person's switch is still on and the number is still missing. Any
 * other Delivery: yes. Checks no Actor: only a sender calls it, as the message leaves. */
export async function lateNoticeStands(ws: string, delivery: number, person: string, metricId: number): Promise<boolean> {
  const { data } = await mustRead(db().from("deliveries").select("external_ref").eq("workspace_id", ws).eq("id", delivery), UNREAD);
  const ref = (data as { external_ref: string | null }[] | null)?.[0]?.external_ref;
  if (!ref?.startsWith(LATE_REF)) return true;
  const period = ref.slice(LATE_REF.length);
  const { data: on } = await mustRead(db().from("feed_late_tells").select("person_id").eq("workspace_id", ws).eq("metric_id", metricId).eq("person_id", person), UNREAD);
  if (!(on as unknown[] | null)?.length) return false;
  const timeZone = ((await workspaceSettingsOf(ws))?.time_zone as string | undefined) ?? "UTC";
  const [fed] = await fedMetrics(ws, timeZone, [metricId]);
  if (!fed) return false;
  // A late notice is only made for a period that has ended.
  const came = await arrivals(ws, new Map([[metricId, fed.metric.period]]), [period], timeZone, "9999-12-31");
  return !came.has(`${metricId}:${period}`);
}

/** One mail about one Metric and period. Says whether it went. */
async function tell(ws: string, person: string, n: ExpectedNumber, before: string | null): Promise<boolean> {
  const row = () => db().from("feed_late_tells");
  // Claimed before sending, so two runs at once send one mail.
  const { data, error } = await row().update({ told_period: n.period }).eq("workspace_id", ws).eq("metric_id", n.metricId).eq("person_id", person).or(`told_period.is.null,told_period.lt.${n.period}`).select("person_id");
  if (error) throw new Error(UNREAD);
  if (!data?.length) return false;
  try {
    await deliverUploadReminder(ws, {
      recipientId: person, via: "email", metricIds: [n.metricId], link: `/metrics/${n.slug}`, ref: `${LATE_REF}${n.period}`,
      subject: "A number is late",
      text: `Hello! The number for "${n.name}" for ${n.label} has not arrived from its Feed. It was expected by ${format(parseISO(n.day), "d MMMM")}. Please check the Feed. You can switch this notice off on the Metric's page.`,
    });
    return true;
  } catch (e) {
    // Nothing went: the next run tries again.
    await row().update({ told_period: before }).eq("workspace_id", ws).eq("metric_id", n.metricId).eq("person_id", person).eq("told_period", n.period);
    throw e;
  }
}
