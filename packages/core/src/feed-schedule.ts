// How often a Feed's automation runs (spec 0130, decision 2; GLOSSARY: Feed, Automation Template): a setting of the Feed
// that is written into the file a person downloads (the Schedule node of an n8n workflow, a note for Make and Zapier).
// Security: only Owners and Admins set it, never through a key, never in the demo; the Feed must be a live Feed of the
// Actor's Workspace; the shape is rebuilt from known fields on the server, nothing from the browser is stored as it came.
import { audit } from "./audit-log";
import { db } from "./db";
import { assertManagesFeeds, liveFeed } from "./feeds";
import { workspaceClock } from "./workspace-clock";
import { cleanFeedSchedule, knownTimeZone, resolveFeedSchedule, scheduleSentence, type FeedScheduleSetting } from "./feed-schedule-rules";
import type { Actor } from "./actor";

/** The schedule and time zone of a live Feed of this Workspace. Reading is for the code that makes a download or shows the Feed page; callers have checked who may ask. */
export async function feedScheduleOf(actor: Actor, feedId: string): Promise<FeedScheduleSetting> {
  const { data } = await db().from("feeds").select("schedule, schedule_time_zone").eq("workspace_id", actor.workspaceId).eq("person_id", String(feedId)).is("deleted_at", null).maybeSingle();
  return resolveFeedSchedule(data, (await workspaceClock(actor)).timeZone);
}

/** Sets how often a Feed's automation runs (Owners and Admins). `timeZone` left out or null keeps the Workspace's. The file already downloaded is not changed: it has to be downloaded and imported again. */
export async function setFeedSchedule(actor: Actor, feedId: string, input: { schedule: unknown; timeZone?: string | null }): Promise<void> {
  assertManagesFeeds(actor);
  const schedule = cleanFeedSchedule(input?.schedule);
  const zone = input?.timeZone == null || input.timeZone === "" ? null : input.timeZone;
  if (zone !== null && !knownTimeZone(zone)) throw new Error("Pick a time zone from the list.");
  const feed = await liveFeed(actor.workspaceId, feedId);
  const { error } = await db().from("feeds").update({ schedule, schedule_time_zone: zone }).eq("person_id", feed.person_id).eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The schedule could not be saved.");
  await audit(actor, { kind: "feed.schedule_changed", object: { type: "feed", id: feed.person_id, name: feed.name }, details: { schedule: scheduleSentence(schedule), timeZone: zone ?? "Workspace" } });
}
