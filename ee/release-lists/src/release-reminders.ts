// Release Reminders (spec 0081; GLOSSARY: Release Reminder, Release List, Release, Feature Access, Delivery Preference, Quiet Hours):
// an Owner may ask to be reminded, monthly or quarterly, to publish a Release. A Release List is never refreshed by itself: the
// reminder goes to the list's Owner only, publishes nothing and tells no Recipient (so the Recipients' notice budget is not used).
// It goes once per list and period (the row in release_list_reminders is the claim, made before anything is sent), through the
// Owner's Delivery Preference and Quiet Hours and the ordinary Sending Limit for messages. It names only Metrics the Owner sees at
// send time and holds no number. Nothing goes, and "skipped" is recorded, when no Metric has a new final value since its last Release.
// Lapse (decision 7): it adds an update, so it stops with the feature access; turning it off never needs the feature.
import { assertNotMadeUp } from "@ziffr/core/made-up-person";
import { Refused, type Actor } from "@ziffr/core/actor";
import { visibleMetricIds } from "@ziffr/core/access";
import { db } from "@ziffr/core/db";
import { deliverNotice } from "@ziffr/core/deliveries";
import { assertFeature, featureAccess } from "@ziffr/core/feature-access";
import { effectiveLimit } from "@ziffr/core/limits";
import { sendingLimit } from "@ziffr/core/sending-limit";
import { openRows } from "@ziffr/core/sealed-columns";
import { DEMO_WORKSPACE_ID } from "@ziffr/core/team";
import { localTime, workspaceClock, workspaceToday } from "@ziffr/core/workspace-clock";
import { restsOnTotal } from "@ziffr/core/totals";
import { isFinalState } from "@ziffr/core/value-state";
import { allRows, getLatestObservations, getMetrics } from "@ziffr/core/workspace-data";
import { assertOwner, ownList } from "./release-lists";
import { isRemindDays, isRemindEvery, REMIND_WORKING_DAY, reminderPeriod, reminderWords, type RemindEvery } from "./release-reminder-rules";

/** What one run did, as counts only: reminders sent, skipped because nothing changed, held by a daily limit (tried again at the next run), and lists that were not due or not allowed. */
export type ReminderRun = { sent: number; skipped: number; held: number; none: number };

/** Sets how often the Owner is reminded to publish on one of their lists ("week", "month", "quarter", "half" or "year"; null is off) and
 * how many working days after the period ends (0 to 20, or 0 to 4 for "week"; 3 when not given). Owner only, on their own live list; switching it on
 * needs the Release Lists feature, switching it off never does. Both values come from a browser: only those words and whole numbers pass. */
export async function setReleaseReminder(actor: Actor, listId: string, every: unknown, workingDays: unknown = REMIND_WORKING_DAY, now = new Date()): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  assertOwner(actor);
  const list = await ownList(actor, listId);
  if (every !== null && !isRemindEvery(every)) throw new Refused("Choose off, every week, every month, every quarter, every half year or every year.");
  if (!isRemindDays(workingDays, every as RemindEvery | null)) throw new Refused(every === "week" ? "Choose a whole number of working days from 0 to 4." : "Choose a whole number of working days from 0 to 20.");
  if (every !== null) await assertFeature(actor, "release_lists");
  // The day it is switched on is kept: a period whose reminder day lies before it never sends one, so switching on mid-month stays quiet until the next period ends.
  // Changing only the lag keeps that day, so a reminder still waiting is not dropped; a new cadence or switching on from off starts again from today.
  const before = await db().from("release_lists").select("remind_every, remind_from").eq("id", list.id).maybeSingle();
  if (before.error) throw new Error("The reminder could not be saved.");
  const keep = every !== null && before.data?.remind_every === every && !!before.data?.remind_from;
  const remindFrom = every === null ? null : keep ? (before.data?.remind_from as string) : await workspaceToday(actor.workspaceId, now);
  const { error } = await db().from("release_lists").update({ remind_every: every, remind_after_days: workingDays, remind_from: remindFrom }).eq("id", list.id).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The reminder could not be saved.");
}

/** The reminder set on one of the Owner's lists (how often, and working days after the period ends), or null for off. Owner only; reading never needs the feature. */
export async function getReleaseReminder(actor: Actor, listId: string): Promise<{ every: RemindEvery; workingDays: number } | null> {
  assertOwner(actor);
  const list = await ownList(actor, listId, { allowEnded: true });
  const { data, error } = await db().from("release_lists").select("remind_every, remind_after_days").eq("id", list.id).maybeSingle();
  if (error) throw new Error("The reminder could not be read.");
  return isRemindEvery(data?.remind_every) ? { every: data.remind_every, workingDays: Number(data.remind_after_days) } : null;
}

/** The Metrics of the list, seen by this Owner now, whose latest final value (never one waiting for Approval, sent back or a running total) is of a newer period than, or differs from, their latest Release; a Metric never released counts. Names only. */
async function changedMetricNames(actor: Actor, listId: string): Promise<string[]> {
  const items = await db().from("release_list_items").select("metric_id, position").eq("list_id", listId).order("position");
  if (items.error) throw new Error("The list could not be read.");
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  // Only what the Owner could publish: a Metric worked out from others, or a Total, or an archived one, never is.
  const mine = (items.data ?? []).map((i) => metrics.find((m) => m.id === i.metric_id)).filter((m): m is NonNullable<typeof m> => !!m && seen.has(m.id) && !m.archived_at && !m.formula && !restsOnTotal(m));
  if (mine.length === 0) return [];
  const ids = mine.map((m) => m.id);
  const [obs, states, rels] = await Promise.all([
    getLatestObservations(actor.workspaceId, { metricIds: ids, withHeld: true }),
    db().from("period_states").select("metric_id, period_start, state, so_far").eq("workspace_id", actor.workspaceId).in("metric_id", ids),
    db().from("releases").select("*").eq("list_id", listId).in("metric_id", ids).is("withdrawn_at", null).order("version", { ascending: false }),
  ]);
  if (states.error || rels.error) throw new Error("The values could not be read.");
  const releases = await openRows("releases", actor.workspaceId, (rels.data ?? []) as Record<string, unknown>[]);
  const names: string[] = [];
  for (const m of mine) {
    const latest = obs.filter((o) => o.metric_id === m.id).reduce<{ period_start: string; value: number } | null>((best, o) => (!best || o.period_start > best.period_start ? o : best), null);
    if (!latest) continue;
    // Same rule as publishing a Release (publishRelease): a value that is not final has not been vouched for.
    if ((states.data ?? []).some((s) => s.metric_id === m.id && s.period_start === latest.period_start && (!isFinalState(s.state as string) || s.so_far === true))) continue;
    const last = releases.find((r) => r.metric_id === m.id);
    if (!last || latest.period_start > (last.period_start as string) || (latest.period_start === last.period_start && Number(latest.value) !== Number(last.value))) names.push(m.name);
  }
  return names;
}

type ListRow = { id: string; workspace_id: string; owner_id: string; remind_every: string; remind_after_days: number; remind_from: string | null };

/** One list's reminder as of `now`: nothing unless it is due and not done for the period; returns what happened. */
async function remindOne(list: ListRow, now: Date): Promise<keyof ReminderRun> {
  if (!isRemindEvery(list.remind_every) || list.workspace_id === DEMO_WORKSPACE_ID) return "none";
  const actor: Actor = { personId: list.owner_id, workspaceId: list.workspace_id, role: "owner" };
  // Days and the week are the Workspace's own: its time zone says which day it is, its first day of the week where a week starts,
  // and, as for its other scheduled sends, nothing goes before its run hour on the due day.
  const clock = await workspaceClock(actor);
  const local = localTime(now, clock.timeZone);
  const today = local.day;
  const due = reminderPeriod(list.remind_every, today, list.remind_from, isRemindDays(list.remind_after_days, list.remind_every) ? list.remind_after_days : REMIND_WORKING_DAY, clock.weekStart);
  if (!due || (due.dueOn === today && local.hour < clock.runHour)) return "none";
  // Once per list and period, never backwards: nothing goes when this period or a later one was handled already, so a longer lag
  // cannot bring an older period back. For a week the seven calendar days count, not just the start date: a Workspace that changed
  // its first day of the week never gets a reminder for days a handled week already covered (the change applies from the next week).
  const from = list.remind_every === "week" ? new Date(Date.parse(`${due.period}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10) : due.period;
  // Only rows of the same cadence count: a monthly row for November must not hide the quarterly reminder for the quarter that starts in October.
  const handled = await db().from("release_list_reminders").select("period_start").eq("list_id", list.id).eq("remind_every", list.remind_every).gte("period_start", from).limit(1);
  if (handled.error) throw new Error("The reminder could not be read.");
  if ((handled.data ?? []).length > 0) return "none";
  // The cheap check above comes first, so a list already handled costs no membership or feature read on later runs.
  // The reminder goes only to someone who is still an Owner of the Workspace: a person made an Admin or Member since gets none.
  const member = await db().from("memberships").select("role").eq("workspace_id", list.workspace_id).eq("user_id", list.owner_id).maybeSingle();
  if (member.error) throw new Error("The Owner could not be read.");
  if (member.data?.role !== "owner") return "none";
  // Stopped with the feature access, like publishing.
  const access = await featureAccess(actor, "release_lists");
  if (access.value === false || access.value === 0) return "none";
  const named = await ownList(actor, list.id);
  const names = await changedMetricNames(actor, list.id);
  const mark = (state: "sending" | "skipped") => db().from("release_list_reminders").insert({ list_id: list.id, workspace_id: list.workspace_id, remind_every: list.remind_every, period_start: due.period, state });
  if (names.length === 0) {
    // A second run that got here at the same time lost the race: the unique row says it was handled.
    return (await mark("skipped")).error ? "none" : "skipped";
  }
  if ((await mark("sending")).error) return "none";
  // The ordinary Sending Limit for messages to one person. Held by it, the claim is let go so that the next run tries again.
  const lim = await db().rpc("claim_alert_message", { p_ws: list.workspace_id, p_person: list.owner_id, p_day: today, p_per_person: await effectiveLimit("alertMessagesPerPerson", list.workspace_id, list.owner_id), p_per_workspace: await sendingLimit("alertMessagesPerWorkspace") });
  if (lim.error || lim.data !== "send") {
    await db().from("release_list_reminders").delete().eq("list_id", list.id).eq("remind_every", list.remind_every).eq("period_start", due.period).eq("state", "sending");
    if (lim.error) throw new Error("The reminder could not be sent.");
    return "held";
  }
  // A crash between the claim and the send leaves a "sending" row and that period's reminder is not retried: at most once, the safe direction.
  const words = reminderWords(named.name, names, names.length);
  // `quiet` makes it wait for the Owner's own Quiet Hours. Ziffr is the sender (null): it is a message to the Owner alone.
  await deliverNotice(list.workspace_id, { recipientId: list.owner_id, senderId: null, subject: words.subject, text: words.text, link: "/connectors/going-out/release-lists", quiet: true });
  await db().from("release_list_reminders").update({ state: "sent" }).eq("list_id", list.id).eq("remind_every", list.remind_every).eq("period_start", due.period);
  return "sent";
}

/** The job: reminds the Owner of every live list with a cadence whose day has come and not been handled, once per period. A
 * failing list never stops the others. `only` limits it to some lists (tests). Answers counts only. */
export async function runReleaseReminders(now = new Date(), only?: string[]): Promise<ReminderRun> {
  const run: ReminderRun = { sent: 0, skipped: 0, held: 0, none: 0 };
  // Page by page in a fixed order (id), so the database's row limit drops no list and none is read twice.
  let failed = false;
  const lists = await allRows<ListRow>((from, to) => {
    let q = db().from("release_lists").select("id, workspace_id, owner_id, remind_every, remind_after_days, remind_from, workspaces!inner(importing_at)").is("workspaces.importing_at", null).not("remind_every", "is", null).not("owner_id", "is", null).is("ended_at", null).order("id");
    if (only) q = q.in("id", only);
    return q.range(from, to).then((r) => { if (r.error) failed = true; return { data: r.data as ListRow[] | null }; });
  });
  if (failed) throw new Error("The lists could not be read.");
  for (const l of lists) {
    try { run[await remindOne(l, now)]++; } catch { run.none++; }
  }
  return run;
}
