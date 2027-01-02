// The Upload Reminder (GLOSSARY: Upload Reminder): a message to the person whose own spreadsheet fills a Metric, to
// upload the file again. It is not a Prompt: it asks nobody for a value, and nobody else is ever told. It is off until
// the person switches it on, goes once per period on the Metric's cadence, and only while that period has no value.
import { visibleMetricIds } from "./access";
import { Forbidden, type Actor } from "./actor";
import { isAskingDay } from "./asking-schedule";
import { awayAmong } from "./away-counts";
import { db } from "./db";
import { deliverNotice, waysFor } from "./deliveries";
import { refuseInDemo } from "./demo";
import { yearStartFor } from "./fiscal-year";
import { mailRepliesReturn, reachOf, stoppedWays } from "./prompt-reach";
import { routePrompts, type PromptWay } from "./prompt-route";
import { offeredWays, teamsOffered } from "./teams-api";
import { usableToken, type TokenRow } from "./tokens";
import type { AskingSchedule, Period, SourceId } from "./types";
import { addDays, parseISO } from "date-fns";
import { isoDay } from "./iso-day";
import { localTime, workspaceClock } from "./workspace-clock";
import { getMetrics } from "./workspace-data";
import { workingPeriod } from "./workflow-rules";

/** The most Metrics one choice covers. */
const MOST = 200;

const UNREAD = "Ziffr could not read your upload reminders. Try again in a moment.";

/** The next reminder as the screens say it. `period` is the start of the period it will be about, `day` and `hour` are
 * in the Workspace's time zone, `way` is "email" and the like and null when nothing reaches the person. */
export type UploadReminderNext = { metricId: number; slug: string; name: string; length: Period; period: string; day: string; hour: number; way: PromptWay | null; on: boolean };

/** The days reminders go on: every day for a daily Metric, else weekdays, as a plain request does. */
const days = (period: Period): AskingSchedule["days"] => ({ kind: period === "day" ? "every_day" : "weekdays" });

type Place = { id: string; metric_id: number; remind: boolean; reminded_period: string | null; person: string };

/** The Places of these people's own Sources in this Workspace. */
async function placesOf(ws: string, filter: { personId?: string; onlyOn?: boolean; metricIds?: number[] }): Promise<Place[]> {
  let q = db().from("spreadsheet_places").select("id, metric_id, remind, reminded_period, spreadsheet_sources!inner(person_id)").eq("workspace_id", ws).order("id");
  if (filter.personId) q = q.eq("spreadsheet_sources.person_id", filter.personId);
  if (filter.onlyOn) q = q.eq("remind", true);
  if (filter.metricIds) q = q.in("metric_id", filter.metricIds);
  const { data, error } = await q;
  if (error) throw new Error(UNREAD);
  return (data ?? []).map((r) => {
    const row = r as unknown as Omit<Place, "person"> & { spreadsheet_sources: { person_id: string } };
    return { id: row.id, metric_id: Number(row.metric_id), remind: row.remind, reminded_period: row.reminded_period, person: row.spreadsheet_sources.person_id };
  });
}

/** The Metrics of these that each of these people may still send values for from a file: a member who sees the Metric and
 * holds a Token on it that counts on `day` (their own, or a Stand-in Token still in force), on a Metric that takes
 * values. A saved Place outlives the right to send, and a message must never name a Metric they no longer see. */
async function maySend(ws: string, metricIds: number[], persons: string[], day: string) {
  const [metrics, tokens, members] = await Promise.all([
    getMetrics(ws),
    db().from("tokens").select("metric_id, submitter_id, stand_in_id, stands_in_for, expires_at").eq("workspace_id", ws).in("metric_id", metricIds),
    db().from("memberships").select("user_id").eq("workspace_id", ws),
  ]);
  if (tokens.error || members.error) throw new Error(UNREAD);
  const open = metrics.filter((m) => metricIds.includes(m.id) && !m.archived_at && !m.formula && m.sources.includes("web_form"));
  const held = (tokens.data ?? []) as TokenRow[];
  const inside = new Set((members.data ?? []).map((m) => m.user_id as string));
  const may = new Map<string, (typeof open)[number]>();
  for (const person of persons.filter((p) => inside.has(p))) {
    const seen = await visibleMetricIds(ws, person, open);
    for (const m of open) if (seen.has(m.id) && usableToken(held.filter((t) => Number(t.metric_id) === m.id), person, day)) may.set(`${person}:${m.id}`, m);
  }
  return (person: string, metricId: number) => may.get(`${person}:${metricId}`) ?? null;
}

/** The way a reminder reaches the person: their own choice for requests, less what they stopped. Null: none. */
async function wayFor(ws: string, personId: string, sources: SourceId[]): Promise<PromptWay | null> {
  const [chosen, mailReplies, reach, stops, teams] = await Promise.all([
    waysFor(ws, personId, "prompt"), mailRepliesReturn(ws), reachOf(ws, personId), stoppedWays(ws, [personId]), teamsOffered(ws),
  ]);
  const stopped = stops.get(personId) ?? new Set<PromptWay>();
  return routePrompts({ chosen, accepts: offeredWays(sources, teams), mailReplies, reach }).map((r) => r.via).find((w) => !stopped.has(w)) ?? null;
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
  return Promise.all(metrics.map(async (m) => {
    const yearStart = await yearStartFor(ws, m.period);
    const current = workingPeriod(today, m.period, yearStart);
    let day = today;
    while (workingPeriod(day, m.period, yearStart) === current || !isAskingDay(days(m.period), day)) day = isoDay(addDays(parseISO(day), 1));
    return {
      metricId: m.id, slug: m.slug, name: m.name, length: m.period, day, hour: clock.runHour,
      period: workingPeriod(day, m.period, yearStart),
      way: await wayFor(ws, actor.personId, m.sources as SourceId[]),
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
    const { error } = await db().from("spreadsheet_places").update(change).eq("workspace_id", ws).in("id", ids);
    if (error) throw new Error("Your choice could not be saved. Try again in a moment.");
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

/** The day's upload reminders of one Workspace, as part of its run: one message to each person, naming every Metric of
 * theirs whose ended period has no value. Returns how many messages went. Checks no Actor: only the run calls it. */
export async function sendUploadReminders(ws: string, day: string): Promise<number> {
  const places = await placesOf(ws, { onlyOn: true });
  if (!places.length) return 0;
  const may = await maySend(ws, [...new Set(places.map((p) => p.metric_id))], [...new Set(places.map((p) => p.person))], day);
  const away = await awayAmong(ws, [...new Set(places.map((p) => p.person))], day);
  let sent = 0;
  for (const person of new Set(places.map((p) => p.person))) {
    // Someone Away is reminded when they are back: nothing is marked now.
    if (away.has(person)) continue;
    const due: { name: string; slug: string; sources: SourceId[]; period: string; placeIds: string[] }[] = [];
    for (const id of new Set(places.filter((p) => p.person === person).map((p) => p.metric_id))) {
      const m = may(person, id);
      if (!m || !isAskingDay(days(m.period), day)) continue;
      const period = workingPeriod(day, m.period, await yearStartFor(ws, m.period));
      const own = places.filter((p) => p.person === person && p.metric_id === id);
      if (own.some((p) => p.reminded_period && p.reminded_period >= period)) continue;
      const { data: value, error } = await db().from("observations").select("period_start").eq("workspace_id", ws).eq("metric_id", id).eq("period_start", period).limit(1);
      if (error) throw new Error(UNREAD);
      if (!value?.length) due.push({ name: m.name, slug: m.slug, sources: m.sources as SourceId[], period, placeIds: own.map((p) => p.id) });
    }
    if (!due.length) continue;
    const via = await wayFor(ws, person, due[0].sources);
    if (!via) continue;
    // Claimed before sending, so two runs at once send one message.
    const claimed: typeof due = [];
    for (const d of due) {
      const { data, error } = await db().from("spreadsheet_places").update({ reminded_period: d.period }).eq("workspace_id", ws).in("id", d.placeIds).eq("remind", true).or(`reminded_period.is.null,reminded_period.lt.${d.period}`).select("id");
      if (error) throw new Error(UNREAD);
      if (data?.length) claimed.push(d);
    }
    if (!claimed.length) continue;
    const names = claimed.map((d) => `"${d.name}"`);
    const named = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
    await deliverNotice(ws, {
      recipientId: person, senderId: null, via, quiet: true, queue: true, link: `/metrics/${claimed[0].slug}/upload`,
      subject: "Upload your new file",
      text: `Hello! It is time to upload your new file for ${named}. Choose the file and Ziffr reads the numbers from it. You can switch this reminder off on the Metric's page.`,
    });
    sent++;
  }
  return sent;
}
