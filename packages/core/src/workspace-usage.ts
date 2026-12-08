// Plan and usage (spec 0029, ticket #266; GLOSSARY: Workspace Limit, plan): what a Workspace's Owners and Admins see
// of its limit, the note people see on the New Metric form near the limit, the banner while it is over, and the two
// emails to Owners when the 14 days over the limit start and end. Only numbers of the actor's own Workspace: never
// another Workspace's, never a price or a payment detail, which Ziffr does not hold (ADR 0013).
import { can, Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { settingsInEffect } from "./settings-in-effect";
import { trialLimitsInEffect } from "./trial-limits-in-effect";
import { defaultLimitFrom, graceNow, limitOf, limitRule, metricCount, nextGraceOn, roomOf } from "./workspace-limits";

/** A Workspace's Plan and usage: how many Metrics it holds, its limit and the name to show, its room over the limit,
 * when it went over and when new Metrics start to wait, whether they wait now, and a coming change if one is set. */
export type Usage = {
  metrics: number;
  limit: number | null;
  label: string | null;
  room: number | null;
  overSince: string | null;
  graceEnds: string | null;
  waiting: boolean;
  /** When the Workspace may next have a grace (90 days after its last started), or null when it may have one now. */
  nextGraceOn: string | null;
  /** The days over the limit a Workspace gets (the Installation's setting; 14 unless set). */
  graceDays: number;
  next: { label: string; on: string } | null;
};

const DAY = 86_400_000;

/** A Workspace's usage, for the core's own callers only: the checked functions below and the Owners' emails. */
async function usageOf(ws: string): Promise<Usage> {
  const [metrics, limit, grace, { data: w }, { data: own }] = await Promise.all([
    metricCount(ws), limitOf(ws), graceNow(),
    db().from("workspaces").select("id, over_limit_since, last_grace_started_at").eq("id", ws).maybeSingle(),
    db().from("workspace_limits").select("next_label, next_on").eq("workspace_id", ws).maybeSingle(),
  ]);
  const overSince = (w?.over_limit_since as string | null) ?? null;
  const since = overSince ? new Date(overSince) : null;
  const last = w?.last_grace_started_at ? new Date(w.last_grace_started_at as string) : null;
  const now = new Date();
  return {
    metrics, limit: limit?.metrics ?? null, label: limit?.label ?? null, room: limit ? roomOf(limit.metrics) : null,
    overSince, graceEnds: since ? new Date(since.getTime() + grace.days * DAY).toISOString() : null,
    waiting: limit ? limitRule(metrics, limit.metrics, since, now, last, grace) === "refuse" : false,
    nextGraceOn: nextGraceOn(last, now, grace.every)?.toISOString() ?? null, graceDays: grace.days,
    next: own?.next_label && own.next_on ? { label: own.next_label as string, on: own.next_on as string } : null,
  };
}

/** Plan and usage for the Plan page and the banner: Owners and Admins only. */
export async function sizeAndUsage(actor: Actor): Promise<Usage> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden("Only Owners and Admins see the plan and usage.");
  return usageOf(actor.workspaceId);
}

/** The Metric numbers a trial's card shows its Owners and Admins: the trial's own limit, and the Installation's default
 * limit that holds afterwards (null for none). Numbers of the Installation, none of a Workspace. */
export async function trialMetricNumbers(actor: Actor): Promise<{ inTrial: number; afterwards: number | null }> {
  if (actor.key || (actor.role !== "owner" && actor.role !== "admin")) throw new Forbidden("Only Owners and Admins see the plan and usage.");
  const [{ metrics }, settings] = await Promise.all([trialLimitsInEffect(), settingsInEffect()]);
  return { inTrial: metrics, afterwards: defaultLimitFrom(settings).metrics };
}

/** How many Metrics the actor's Workspace holds of how many, for the New Metric form near the limit: only for
 * someone who may create Metrics, and only those two numbers. */
export async function metricsOfLimit(actor: Actor): Promise<Pick<Usage, "metrics" | "limit">> {
  if (!can(actor, "create")) return { metrics: 0, limit: null };
  const { metrics, limit } = await usageOf(actor.workspaceId);
  return { metrics, limit };
}

/** "48 of 50 Metrics" once the Workspace holds 90 % of its limit or more, else null. Pure. */
export function nearLimitNote(u: Pick<Usage, "metrics" | "limit">): string | null {
  if (u.limit === null || u.metrics < u.limit * 0.9) return null;
  return `${u.metrics.toLocaleString("en-US")} of ${u.limit.toLocaleString("en-US")} Metrics`;
}

/** A day as "3 December 2026", in UTC like the stored times. */
export const dayWords = (iso: string): string => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The banner's words for Owners and Admins while the Workspace is over its limit, else null. Pure. */
export function overLimitBanner(u: Usage): string | null {
  if (u.limit === null || !u.overSince || u.metrics <= u.limit) return null;
  const size = u.label ? `its ${u.label} plan` : "its limit";
  const holds = `This Workspace holds ${u.metrics.toLocaleString("en-US")} Metrics, more than the ${u.limit.toLocaleString("en-US")} ${size} allows.`;
  // No days over the limit: the limit simply holds, so say what to do instead.
  if (u.waiting && u.graceDays === 0) return `${holds} New Metrics wait now. Archive Metrics you no longer track, or change the plan. Everything else keeps working.`;
  return u.waiting
    ? `${holds} New Metrics wait now${u.nextGraceOn ? `; the next ${u.graceDays === 1 ? "1 day over the limit is" : `${u.graceDays} days over the limit are`} possible from ${dayWords(u.nextGraceOn)}` : ""}. Everything else keeps working.`
    : `${holds} New Metrics can be made until ${dayWords(u.graceEnds!)}. Everything else keeps working.`;
}

/** The two emails to a Workspace's Owners: when the 14 days over the limit start and when they end. Each goes once
 * per time over (keyed by over_limit_since), so a Workspace that goes back under and over again is told again. The
 * database picks only Workspaces with an email due and claims each before it is sent, so two jobs at once send it
 * once; a send that fails is not tried again, which is better than twice. A Workspace whose 14 days ended before it
 * was told they started (the first run after an upgrade) gets only the second email. Run by the hourly Workflows job;
 * returns how many notices went out. */
export async function sendLimitNotices(now: Date = new Date()): Promise<number> {
  const { data, error } = await db().rpc("limit_notices_due", { p_now: now.toISOString(), p_grace_days: (await graceNow()).days, p_limit: 500 });
  if (error) throw new Error("The Workspace Limit's notices could not be read.");
  let sent = 0;
  for (const due of (data ?? []) as { workspace_id: string; kind: "started" | "ended"; since: string }[]) {
    const { data: claimed } = await db().rpc("claim_limit_notice", { p_workspace: due.workspace_id, p_kind: due.kind, p_since: due.since });
    if (claimed !== true) continue;
    const u = await usageOf(due.workspace_id);
    if (u.limit === null) continue;
    const { data: owners } = await db().from("memberships").select("user_id").eq("workspace_id", due.workspace_id).eq("role", "owner");
    const { subject, text } = noticeWords(due.kind, u);
    for (const o of owners ?? []) {
      await deliverNotice(due.workspace_id, { recipientId: o.user_id as string, senderId: null, subject, text, link: "/settings/plan" });
      sent++;
    }
  }
  return sent;
}

/** The words of the two emails. With no days over the limit there is only the second, which says nothing about days. */
export function noticeWords(kind: "started" | "ended", u: Usage): { subject: string; text: string } {
  const size = u.label ? `its ${u.label} plan` : "its limit";
  const ended = u.graceDays === 0 ? "" : u.graceDays === 1 ? "The 1 day over the limit has ended. " : `The ${u.graceDays} days over the limit have ended. `;
  return kind === "started" && u.graceDays > 0
    ? { subject: "Your Workspace is over its limit", text: `Your Workspace holds ${u.metrics} Metrics, more than the ${u.limit} ${size} allows. Until ${dayWords(u.graceEnds!)} new Metrics can still be made, up to ${u.room}. After that they wait until it holds fewer than ${u.limit}. Everything else keeps working, and values keep arriving. Archive Metrics you no longer track, or change the plan.` }
    : { subject: "New Metrics now wait in your Workspace", text: `${ended}Your Workspace holds ${u.metrics} Metrics and ${size} allows ${u.limit}, so new Metrics wait until it holds fewer. Everything else keeps working, and values keep arriving. Archive Metrics you no longer track, or change the plan.` };
}
