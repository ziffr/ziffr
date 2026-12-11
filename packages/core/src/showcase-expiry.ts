// Showcase expiry, warnings and the nightly reset (GLOSSARY: Showcase, Showcase Partner, Showcase File; spec 0101 decisions 24 to 27):
// a Builder extends a Showcase (`extendShowcase`, the PATCH), and the scheduler (`showcaseScheduleTick`, called by the job route the
// clock calls every 15 seconds) does two things on its own: it queues the delete job of a Showcase past its expiry, and at the
// owner's quiet hour it queues one reset job per live Showcase from the stored file, one Partner after another and one Showcase at a
// time, so the periods reach today and whatever visitors did is gone. A Showcase with a visitor active in the last ten minutes is
// moved to the end of the line and, after two skips, reset anyway. A stored file that no longer passes the check leaves the live
// Showcase as it is, marked `needs attention` with the reason, so a release can never silently empty a demo.
// SECURITY: nothing here takes a name or an id from a request except `extendShowcase`, which goes through the Partner gate like every
// other service function; the scheduler reads and queues only rows of the database. It sends no email (decision 24: the warning is
// where the Builder already looks) and writes no visitor data: only whether a session was used lately is read.
import { Refused } from "./actor";
import { db } from "./db";
import { recordInstallationEvent } from "./installation-admins";
import { checkBundleBytes } from "./showcase-api";
import { getShowcase, showcaseGate, ShowcaseNotFound, type ShowcaseRecord, type ShowcaseServiceActor } from "./showcase-service";
import { SHOWCASE_WORKSPACES_TOTAL } from "./showcase-upload";

/** The most days one extension adds (decision 24). */
export const SHOWCASE_EXTEND_MAX_DAYS = 60;
/** The longest a Showcase lives from its creation, in days; the database holds the same limit. */
export const SHOWCASE_LIFETIME_MAX_DAYS = 180;
/** A visitor counts as there when a session was used in the last this many minutes (decision 26). */
export const VISITOR_ACTIVE_MINUTES = 10;
/** After this many skips for a visitor, the Showcase is reset anyway. */
export const NIGHTLY_MAX_SKIPS = 2;
/** The nightly window stays open this many hours after the quiet hour, so a late start still finishes, and a restart at noon does not reset everything. */
export const NIGHTLY_WINDOW_HOURS = 6;
const DAY_MS = 86_400_000;
const NAME = /^[a-z][a-z0-9-]{0,38}$/;

/** Makes a Showcase last longer: `days` (1 to 60) are added to its expiry, at most 180 days from its creation. The Partner must be
 * active (the gate refuses a suspended one). A Showcase that has ended is taken down, so it is refused. Builders and Admins. */
export async function extendShowcase(actor: ShowcaseServiceActor, name: string, days: number): Promise<ShowcaseRecord> {
  if (!Number.isInteger(days) || days < 1 || days > SHOWCASE_EXTEND_MAX_DAYS) throw new Refused(`A Showcase is extended by 1 to ${SHOWCASE_EXTEND_MAX_DAYS} days at a time.`);
  const { partner } = await showcaseGate(actor, "builder", "showcase:build");
  if (typeof name !== "string" || !NAME.test(name) || (actor.viaKey?.onlyShowcase && actor.viaKey.onlyShowcase !== name)) throw new ShowcaseNotFound();
  const { data } = await db().from("showcases").select("id, showcase_id, expires_at, created_at").eq("partner_id", partner.id).eq("name", name).maybeSingle();
  if (!data) throw new ShowcaseNotFound();
  const was = new Date(data.expires_at as string).getTime();
  if (was <= Date.now()) throw new Refused("This Showcase has ended and is being taken down. Build it again from your folder.");
  const longest = new Date(data.created_at as string).getTime() + SHOWCASE_LIFETIME_MAX_DAYS * DAY_MS;
  const next = Math.min(was + days * DAY_MS, longest);
  if (next <= was) throw new Refused(`This Showcase is already at the longest it may last, ${SHOWCASE_LIFETIME_MAX_DAYS} days from its start. Build a new one from your folder.`);
  // Written only if the expiry is still what was read: two extensions at once do not add up past the limit (the database checks it too).
  const { data: done, error } = await db().from("showcases").update({ expires_at: new Date(next).toISOString() }).eq("id", data.id as string).eq("expires_at", data.expires_at as string).select("id");
  if (error) throw new Error("The Showcase could not be extended.");
  if (!done?.length) throw new Refused("This Showcase was changed at the same moment. Try again.");
  await recordInstallationEvent(actor.personId, "showcase.extended", data.showcase_id as string);
  return getShowcase(actor, name);
}

async function setting(name: string): Promise<string | null> {
  const { data, error } = await db().from("installation_settings").select("value").eq("name", name).maybeSingle();
  if (error) throw new Error("The Installation could not be read.");
  const v = String(data?.value ?? "").trim();
  return v === "" ? null : v;
}

/** The quiet hour (0 to 23, default 3) and the time zone it is in (default UTC), from the Installation settings
 * ZIFFR_SHOWCASE_RESET_HOUR and ZIFFR_SHOWCASE_TIMEZONE; a value that is not valid is the default. */
export async function showcaseQuietHour(): Promise<{ hour: number; timeZone: string }> {
  const raw = await setting("ZIFFR_SHOWCASE_RESET_HOUR");
  const hour = raw !== null && /^\d{1,2}$/.test(raw) && Number(raw) <= 23 ? Number(raw) : 3;
  const zone = await setting("ZIFFR_SHOWCASE_TIMEZONE");
  let timeZone = "UTC";
  if (zone !== null) {
    try { new Intl.DateTimeFormat("en-CA", { timeZone: zone }); timeZone = zone; } catch { /* not a time zone: UTC */ }
  }
  return { hour, timeZone };
}

/** The date (YYYY-MM-DD) and hour on the wall clock of `timeZone` at `at`. */
export function wallClock(at: Date, timeZone: string): { day: string; hour: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(at).map((p) => [p.type, p.value]));
  return { day: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

/** Whether `hour` lies in the nightly window that opens at the quiet hour. */
export const inNightlyWindow = (hour: number, quiet: number): boolean => (hour - quiet + 24) % 24 < NIGHTLY_WINDOW_HOURS;

/** The counts one scheduler pass returns: Showcases taken down, resets queued, visitors waited for, files marked needs attention. */
export type ScheduleResult = { expired: number; reset: number; skipped: number; attention: number };

/** What one pass of the scheduler did, in counts. Safe to call from several places at once: a job is queued only if none is
 * waiting or running for the Showcase (the database's unique index). Never throws for one Showcase's trouble. */
export async function showcaseScheduleTick(now: Date = new Date()): Promise<ScheduleResult> {
  const result: ScheduleResult = { expired: 0, reset: 0, skipped: 0, attention: 0 };
  result.expired = await queueExpired(now);
  await nightly(now, result);
  return result;
}

const queueJob = (showcase: string, kind: "delete", maxWorkspaces: number) =>
  // The builds an hour of a Partner are for what its people ask for: the scheduler's own jobs are not counted against it (the
  // Installation's Workspace cap still is).
  db().rpc("showcase_job_queue", { p_showcase: showcase, p_kind: kind, p_by: null, p_builds_per_hour: 1_000_000, p_max_workspaces: maxWorkspaces, p_max_total: SHOWCASE_WORKSPACES_TOTAL });

/** How long a Showcase waits for its next delete after `failed` failed ones: ten minutes, doubling, at most a day. */
export const deleteBackoffMs = (failed: number): number => Math.min(600_000 * 2 ** Math.min(failed, 8), DAY_MS);

/** Queues the delete job of every Showcase past its expiry, the oldest first (its Partner may be suspended: an expiry is an
 * expiry). One that has a job going is left alone, and one whose deletes keep failing is tried at growing gaps (10 minutes, 20, 40
 * ... at most a day), so it does not fill the table for 30 days. */
async function queueExpired(now: Date): Promise<number> {
  const { data } = await db().from("showcases").select("id, partner_id, showcase_partners(max_workspaces)").lte("expires_at", now.toISOString()).order("expires_at", { ascending: true }).limit(100);
  let n = 0;
  for (const s of data ?? []) {
    if (n >= 20) break;
    const { data: jobs } = await db().from("showcase_jobs").select("state, created_at").eq("showcase_uuid", s.id as string).eq("kind", "delete").order("created_at", { ascending: false }).limit(12);
    const list = jobs ?? [];
    if (list.some((j) => j.state === "queued" || j.state === "running")) continue;
    if (list[0] && now.getTime() - new Date(list[0].created_at as string).getTime() < deleteBackoffMs(list.filter((j) => j.state === "failed").length)) continue;
    const cap = (s.showcase_partners as unknown as { max_workspaces: number } | null)?.max_workspaces ?? 0;
    const { error } = await queueJob(s.id as string, "delete", cap);
    if (!error) n++;
  }
  return n;
}

/** Whether a session of the Showcase was used in the last ten minutes (made or seen). */
async function visitorThere(showcaseId: string, now: Date): Promise<boolean> {
  const since = new Date(now.getTime() - VISITOR_ACTIVE_MINUTES * 60_000).toISOString();
  const { count } = await db().from("showcase_visit_sessions").select("id", { count: "exact", head: true }).eq("showcase_id", showcaseId).is("revoked_at", null)
    .or(`created_at.gt.${since},last_seen_at.gt.${since}`);
  return (count ?? 0) > 0;
}

/** Whether the stored file of a Showcase still passes the check the service runs before it builds anything. */
async function storedFileStillPasses(showcaseUuid: string): Promise<boolean> {
  const { data } = await db().from("showcase_bundles").select("bytes, content_type").eq("showcase_uuid", showcaseUuid).maybeSingle();
  if (!data) return false;
  const hex = String(data.bytes);
  const bytes = new Uint8Array(Buffer.from(hex.startsWith("\\x") ? hex.slice(2) : hex, "hex"));
  const checked = checkBundleBytes(bytes, data.content_type as string);
  return checked.ok && Boolean(checked.expanded);
}

/** The nightly reset: inside the window after the quiet hour, queues one reset of the next due Showcase, Partners in order of their
 * name (a Partner with nothing to queue now, for instance every due Showcase has a job going, does not hold the others back), while
 * no reset (a person's too) is waiting or running; the database checks that under a lock. Each Showcase is queued once per local day (`nightly_day`). */
async function nightly(now: Date, result: ScheduleResult): Promise<void> {
  const { hour, timeZone } = await showcaseQuietHour();
  const clock = wallClock(now, timeZone);
  if (!inNightlyWindow(clock.hour, hour)) return;
  // One at a time: the Installation has two slots and the second is left to what Partners ask for. A reset a person queued counts too
  // (checked again under a lock where the job is queued).
  const { count: busy } = await db().from("showcase_jobs").select("id", { count: "exact", head: true }).eq("kind", "reset").in("state", ["queued", "running"]);
  if ((busy ?? 0) > 0) return;
  const { data } = await db().from("showcases")
    .select("id, showcase_id, partner_id, name, nightly_skips, showcase_partners!inner(slug, status, max_workspaces)")
    .eq("state", "ready").or(`nightly_day.is.null,nightly_day.lt.${clock.day}`)
    .or(`nightly_not_before.is.null,nightly_not_before.lte.${now.toISOString()}`)
    .gt("expires_at", now.toISOString()).eq("showcase_partners.status", "active").limit(500);
  type Row = { id: string; showcase_id: string; partner_id: string; name: string; nightly_skips: number; showcase_partners: { slug: string; status: string; max_workspaces: number } };
  const rows = ((data ?? []) as unknown as Row[]).sort((a, b) => a.showcase_partners.slug.localeCompare(b.showcase_partners.slug) || a.nightly_skips - b.nightly_skips || a.name.localeCompare(b.name));
  // One Partner after another; the next Partner is looked at only when this one had nothing to queue in this pass.
  for (const s of rows) {
    if (!(await storedFileStillPasses(s.id))) {
      await db().from("showcases").update({ state: "needs_attention", nightly_day: clock.day, attention: "The stored file does not pass the check any more, so the Showcase was left as it is. Fix the file, upload it again and apply it." }).eq("id", s.id).eq("state", "ready");
      result.attention++;
      continue;
    }
    if (s.nightly_skips < NIGHTLY_MAX_SKIPS && (await visitorThere(s.showcase_id, now))) {
      await db().from("showcases").update({ nightly_skips: s.nightly_skips + 1, nightly_not_before: new Date(now.getTime() + VISITOR_ACTIVE_MINUTES * 60_000).toISOString() }).eq("id", s.id);
      result.skipped++;
      continue;
    }
    const { error } = await db().rpc("showcase_nightly_queue", { p_showcase: s.id, p_max_workspaces: s.showcase_partners.max_workspaces, p_max_total: SHOWCASE_WORKSPACES_TOTAL });
    // Another reset is going: nothing more this pass. Another job is going on this Showcase: try it again at the next pass (the day
    // is not used up) and go on to the next one.
    if (error?.message?.includes("showcase_nightly_busy")) return;
    if (error?.message?.includes("showcase_job_active")) continue;
    await db().from("showcases").update({ nightly_day: clock.day, nightly_skips: 0, nightly_not_before: null }).eq("id", s.id);
    if (error) { console.error(`Showcase ${s.showcase_id}: the nightly reset was not queued.`); continue; }
    result.reset++;
    return;
  }
}
