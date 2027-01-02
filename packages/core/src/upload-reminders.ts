// The Upload Reminder (GLOSSARY: Upload Reminder): a message to the person whose own spreadsheet fills a Metric, to
// upload the file again. It is not a Prompt: it asks nobody for a value, and nobody else is ever told. It is off until
// the person switches it on, goes once per period on the Metric's cadence, and only while that period has no value.
import { visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { isAskingDay } from "./asking-schedule";
import { awayAmong } from "./away-counts";
import { db } from "./db";
import { deliverUploadReminder, waysFor } from "./deliveries";
import { refuseInDemo } from "./demo";
import { yearStartFor } from "./fiscal-year";
import { periodStillAsked } from "./period-still-asked";
import { mailRepliesReturn, reachOf, stoppedWays } from "./prompt-reach";
import { routePrompts, type PromptWay } from "./prompt-route";
import { offeredWays, teamsOffered } from "./teams-api";
import { usableToken, type TokenRow } from "./tokens";
import type { AskingSchedule, Period, SourceId } from "./types";
import { addDays, parseISO } from "date-fns";
import { isoDay } from "./iso-day";
import { localTime, workspaceClock } from "./workspace-clock";
import { allRows, getMetrics, mustRead } from "./workspace-data";
import { workingPeriod } from "./workflow-rules";

/** The most Metrics one choice covers. */
const MOST = 200;
/** The most ids one query filters by. */
const CHUNK = 200;
/** The most Metrics a message names, so a long list never pushes the link out of it. */
const NAMED = 5;

const chunks = <T>(all: T[]) => Array.from({ length: Math.ceil(all.length / CHUNK) }, (_, i) => all.slice(i * CHUNK, (i + 1) * CHUNK));

const UNREAD = "Ziffr could not read your upload reminders. Try again in a moment.";

/** The next reminder as the screens say it. `period` is the start of the period it will be about, `day` and `hour` are
 * in the Workspace's time zone, `way` is "email" and the like and null when nothing reaches the person. */
export type UploadReminderNext = { metricId: number; slug: string; name: string; length: Period; period: string; day: string; hour: number; way: PromptWay | null; on: boolean };

/** The days reminders go on: every day for a daily Metric, else weekdays, as a plain request does. */
const days = (period: Period): AskingSchedule["days"] => ({ kind: period === "day" ? "every_day" : "weekdays" });

type Place = { id: string; source_id: number; metric_id: number; remind: boolean; reminded_period: string | null; person: string };

/** The Places of these people's own Sources in this Workspace. */
async function placesOf(ws: string, filter: { personId?: string; onlyOn?: boolean; metricIds?: number[] }): Promise<Place[]> {
  const rows: unknown[] = [];
  for (const part of filter.metricIds ? chunks(filter.metricIds) : [null]) {
    rows.push(...(await allRows((from, to) => {
      let q = db().from("spreadsheet_places").select("id, source_id, metric_id, remind, reminded_period, spreadsheet_sources!inner(person_id)").eq("workspace_id", ws).order("id").range(from, to);
      if (filter.personId) q = q.eq("spreadsheet_sources.person_id", filter.personId);
      if (filter.onlyOn) q = q.eq("remind", true);
      if (part) q = q.in("metric_id", part);
      return mustRead(q, UNREAD);
    })));
  }
  return rows.map((r) => {
    const row = r as Omit<Place, "person"> & { spreadsheet_sources: { person_id: string } };
    return { id: row.id, source_id: Number(row.source_id), metric_id: Number(row.metric_id), remind: row.remind, reminded_period: row.reminded_period, person: row.spreadsheet_sources.person_id };
  });
}

/** The Metrics of these that each of these people may still send values for from a file: a member who sees the Metric and
 * holds a Token on it that counts on `day` (their own, or a Stand-in Token still in force), on a Metric that takes
 * values. A saved Place outlives the right to send, and a message must never name a Metric they no longer see. */
async function maySend(ws: string, metricIds: number[], persons: string[], day: string) {
  const [metrics, tokens, members] = await Promise.all([
    getMetrics(ws),
    Promise.all(chunks(metricIds).map((part) => allRows((from, to) => mustRead(db().from("tokens").select("metric_id, submitter_id, stand_in_id, stands_in_for, expires_at").eq("workspace_id", ws).in("metric_id", part).order("id").range(from, to), UNREAD)))),
    allRows((from, to) => mustRead(db().from("memberships").select("user_id").eq("workspace_id", ws).order("user_id").range(from, to), UNREAD)),
  ]);
  const open = metrics.filter((m) => metricIds.includes(m.id) && !m.archived_at && !m.formula && m.sources.includes("web_form"));
  const held = tokens.flat() as TokenRow[];
  const inside = new Set(members.map((m) => (m as { user_id: string }).user_id));
  const may = new Map<string, (typeof open)[number]>();
  for (const person of persons.filter((p) => inside.has(p))) {
    const seen = await visibleMetricIds(ws, person, open);
    for (const m of open) if (seen.has(m.id) && usableToken(held.filter((t) => Number(t.metric_id) === m.id), person, day)) may.set(`${person}:${m.id}`, m);
  }
  return (person: string, metricId: number) => may.get(`${person}:${metricId}`) ?? null;
}

/** The way a reminder reaches the person, by the Sources a Metric takes: their own choice for requests, less what they
 * stopped. Null: none. Reads once, then answers for any Metric. */
async function waysOf(ws: string, personId: string): Promise<(sources: SourceId[]) => PromptWay | null> {
  const [chosen, mailReplies, reach, stops, teams] = await Promise.all([
    waysFor(ws, personId, "prompt"), mailRepliesReturn(ws), reachOf(ws, personId), stoppedWays(ws, [personId]), teamsOffered(ws),
  ]);
  const stopped = stops.get(personId) ?? new Set<PromptWay>();
  return (sources) => routePrompts({ chosen, accepts: offeredWays(sources, teams), mailReplies, reach }).map((r) => r.via).find((w) => !stopped.has(w)) ?? null;
}

/** The actor's own Places for these Metrics, and the Metrics among them they may send values for. */
async function ownPlaces(actor: Actor, metricIds: unknown, now: Date) {
  if (actor.key || actor.viaKey || !actor.personId) throw new Forbidden();
  if (!Array.isArray(metricIds) || !metricIds.length || metricIds.length > MOST || !metricIds.every((id) => Number.isSafeInteger(id) && id > 0)) throw new Forbidden();
  const ids = [...new Set(metricIds as number[])];
  const places = await placesOf(actor.workspaceId, { personId: actor.personId, metricIds: ids });
  const today = localTime(now, (await workspaceClock(actor)).timeZone).day;
  const may = await maySend(actor.workspaceId, ids, [actor.personId], today);
  const metrics = ids.flatMap((id) => {
    const m = places.some((p) => p.metric_id === id) ? may(actor.personId, id) : null;
    return m ? [m] : [];
  });
  // One that is not theirs refuses the whole choice, so nobody learns which of the others exist.
  if (metrics.length !== ids.length) throw new Forbidden();
  return { places, metrics };
}

/** When the next reminder for each of these Metrics would go, and how. */
export async function uploadReminderNext(actor: Actor, metricIds: unknown, now: Date = new Date()): Promise<UploadReminderNext[]> {
  const { places, metrics } = await ownPlaces(actor, metricIds, now);
  const ws = actor.workspaceId;
  const clock = await workspaceClock(actor);
  const today = localTime(now, clock.timeZone).day;
  const wayFor = await waysOf(ws, actor.personId);
  return Promise.all(metrics.map(async (m) => {
    const yearStart = await yearStartFor(ws, m.period);
    const current = workingPeriod(today, m.period, yearStart);
    let day = today;
    while (workingPeriod(day, m.period, yearStart) === current || !isAskingDay(days(m.period), day)) day = isoDay(addDays(parseISO(day), 1));
    return {
      metricId: m.id, slug: m.slug, name: m.name, length: m.period, day, hour: clock.runHour,
      period: workingPeriod(day, m.period, yearStart),
      way: wayFor(m.sources as SourceId[]),
      on: places.some((p) => p.metric_id === m.id && p.remind),
    };
  }));
}

/** Switches the actor's reminder for these Metrics of their own spreadsheets on or off. Switching on sends nothing now:
 * the period that has just ended is left out, so the first reminder is for the next one. */
export async function setUploadReminder(actor: Actor, metricIds: unknown, on: unknown, now: Date = new Date()): Promise<void> {
  refuseInDemo(actor);
  const { places, metrics } = await ownPlaces(actor, metricIds, now);
  const ws = actor.workspaceId;
  const today = localTime(now, (await workspaceClock(actor)).timeZone).day;
  for (const m of metrics) {
    // Already on: saving the same choice again must not skip a reminder that is due.
    const ids = places.filter((p) => p.metric_id === m.id && p.remind !== (on === true)).map((p) => p.id);
    if (!ids.length) continue;
    const change = on === true ? { remind: true, reminded_period: workingPeriod(today, m.period, await yearStartFor(ws, m.period)) } : { remind: false };
    for (const part of chunks(ids)) {
      const { error } = await db().from("spreadsheet_places").update(change).eq("workspace_id", ws).in("id", part);
      if (error) throw new Error("Your choice could not be saved. Try again in a moment.");
    }
  }
}

/** The Metrics the actor is reminded of, with the next date each: what their Schedule shows. */
export async function myUploadReminders(actor: Actor, now: Date = new Date()): Promise<UploadReminderNext[]> {
  if (actor.key || actor.viaKey || !actor.personId) return [];
  const ws = actor.workspaceId;
  const places = await placesOf(ws, { personId: actor.personId, onlyOn: true });
  if (!places.length) return [];
  const today = localTime(now, (await workspaceClock(actor)).timeZone).day;
  const may = await maySend(ws, places.map((p) => p.metric_id), [actor.personId], today);
  const ids = [...new Set(places.map((p) => p.metric_id))].filter((id) => may(actor.personId, id)).slice(0, MOST);
  return ids.length ? uploadReminderNext(actor, ids, now) : [];
}

type Due = { id: number; name: string; period: string; places: Place[] };

/** The names as a message says them: at most NAMED, then how many more. */
function named(due: Due[]): string {
  const names = due.slice(0, NAMED).map((d) => `"${d.name}"`);
  if (due.length > NAMED) names.push(`${due.length - NAMED} more`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
}

/** Where the message leads: one Metric's upload page, else the Source that fills them, else the list of Sources. */
function linkFor(due: Due[], slug: string): string {
  if (due.length === 1) return `/metrics/${slug}/upload`;
  const sources = new Set(due.flatMap((d) => d.places.map((p) => p.source_id)));
  return sources.size === 1 ? `/sources/spreadsheet/${[...sources][0]}` : "/sources/spreadsheet";
}

/** The day's upload reminders of one Workspace, as part of its run: one message to each person, naming every Metric of
 * theirs whose ended period still needs a value. Returns how many messages went. Checks no Actor: only the run calls it. */
export async function sendUploadReminders(ws: string, day: string): Promise<number> {
  const places = await placesOf(ws, { onlyOn: true });
  if (!places.length) return 0;
  const persons = [...new Set(places.map((p) => p.person))];
  const may = await maySend(ws, [...new Set(places.map((p) => p.metric_id))], persons, day);
  const away = await awayAmong(ws, persons, day);
  let sent = 0;
  for (const person of persons) {
    // Someone Away is reminded when they are back: nothing is marked now.
    if (away.has(person)) continue;
    // One person's failure never holds back the others.
    try {
      if (await remind(ws, day, person, places.filter((p) => p.person === person), may)) sent++;
    } catch (e) {
      console.error("An upload reminder failed:", e instanceof Error ? e.message : e);
    }
  }
  return sent;
}

/** One person's message for the day. Says whether one went. */
async function remind(ws: string, day: string, person: string, theirs: Place[], may: Awaited<ReturnType<typeof maySend>>): Promise<boolean> {
  const due: (Due & { slug: string; sources: SourceId[] })[] = [];
  for (const id of new Set(theirs.map((p) => p.metric_id))) {
    const m = may(person, id);
    if (!m || !isAskingDay(days(m.period), day)) continue;
    const period = workingPeriod(day, m.period, await yearStartFor(ws, m.period));
    const own = theirs.filter((p) => p.metric_id === id);
    if (own.some((p) => p.reminded_period && p.reminded_period >= period)) continue;
    if (await periodStillAsked(ws, id, period)) due.push({ id, name: m.name, slug: m.slug, sources: m.sources as SourceId[], period, places: own });
  }
  if (!due.length) return false;
  const wayFor = await waysOf(ws, person);
  const via = due.map((d) => wayFor(d.sources)).find(Boolean);
  if (!via) return false;
  const claimed: typeof due = [];
  try {
    // Claimed before sending, so two runs at once send one message.
    for (const d of due) {
      let won = false;
      for (const part of chunks(d.places.map((p) => p.id))) {
        const { data, error } = await db().from("spreadsheet_places").update({ reminded_period: d.period }).eq("workspace_id", ws).in("id", part).eq("remind", true).or(`reminded_period.is.null,reminded_period.lt.${d.period}`).select("id");
        if (error) throw new Error(UNREAD);
        won ||= Boolean(data?.length);
      }
      if (won) claimed.push(d);
    }
    if (!claimed.length) return false;
    await deliverUploadReminder(ws, {
      recipientId: person, via, metricIds: claimed.map((d) => d.id), link: linkFor(claimed, claimed[0].slug),
      subject: "Upload your new file",
      text: `Hello! It is time to upload your new file for ${named(claimed)}. Choose the file and Ziffr reads the numbers from it. You can switch this reminder off on the Metric's page.`,
    });
    return true;
  } catch (e) {
    // Nothing went: the period is still to be reminded of. Only where it still holds what was claimed here.
    for (const d of claimed) {
      for (const p of d.places) await db().from("spreadsheet_places").update({ reminded_period: p.reminded_period }).eq("workspace_id", ws).eq("id", p.id).eq("reminded_period", d.period);
    }
    throw e;
  }
}
