// The two reminder emails of a Trial Workspace that is kept at its end (ZIFFR_TRIAL_THEN=keep; GLOSSARY: Trial Workspace,
// Workspace Limit, Workspace Allowance, People Allowance): three days before the end and on its last day, to its Owner
// alone, each once. Nothing is deleted there, so they say what stays and what the numbers are afterwards. They hold a date
// and the Installation's numbers, never a name or anything kept in the Workspace.
import { db } from "./db";
import { billingOwnerOf } from "./billing-owner";
import { deliverEmailNotice } from "./deliveries";
import { hostedByCloud } from "./installation-days";
import { organisationHasPaidPlan } from "./paid-plan";
import { resolveGuestAllowance } from "./guest-allowance";
import { resolvePeopleAllowance } from "./people-allowance";
import type { Settings } from "./settings-in-effect";
import { keptTrialEndsWords, type KeptTrialFacts } from "./trial-words";
import { resolveWorkspaceAllowance } from "./workspace-allowance";
import { defaultLimitFrom } from "./workspace-limits";

const DAY = 86_400_000;

/** Nearest first, so a trial already on its last day gets that one only. The marks are those of the reminders where
 * trials are deleted, which a Workspace never gets both of at one time. */
const REMINDERS = [
  { mark: "trial_reminded_end_at", ahead: DAY, last: true },
  { mark: "trial_reminded_3_at", ahead: 3 * DAY, last: false },
] as const;

type Claimed = { id: string; trial_ends_at: string; organisation_id: string; created_at: string };

/** What is true of this Workspace once its trial ends, or null when no reminder is due: its Organisation pays, it has a
 * bought plan, or somebody is deleting it. A failed read throws. */
async function factsOf(w: Claimed, owner: string, settings: Settings): Promise<KeptTrialFacts | null> {
  const [paid, paying, own, deletion] = await Promise.all([
    organisationHasPaidPlan(w.organisation_id),
    db().rpc("organisation_is_paying", { p_organisation: w.organisation_id }),
    db().from("workspace_limits").select("metrics, set_by").eq("workspace_id", w.id).maybeSingle(),
    db().from("workspace_deletions").select("workspace_id").eq("workspace_id", w.id).limit(1),
  ]);
  if (paying.error || own.error || deletion.error) throw new Error("The Workspace could not be read.");
  if (paid || paying.data || own.data?.set_by === "cloud" || deletion.data?.length) return null;
  const [workspaces, people, guests, held] = await Promise.all([
    resolveWorkspaceAllowance(w.organisation_id),
    resolvePeopleAllowance(w.organisation_id),
    resolveGuestAllowance(w.organisation_id),
    db().rpc("organisation_workspace_count", { p_org: w.organisation_id }),
  ]);
  if (held.error) throw new Error("The Workspaces could not be counted.");
  const hosted = hostedByCloud(process.env);
  return {
    endsAt: w.trial_ends_at,
    free: hosted,
    workspaces,
    metrics: own.data ? (own.data.metrics as number | null) : defaultLimitFrom(settings).metrics,
    people,
    guests,
    // As keep_trial decides it: with no room for one more Workspace the ended trial is held, not opened.
    paused: workspaces !== null && Number(held.data) + 1 > workspaces,
    // Only whoever may buy is told how (the condition of Change plan).
    upgrade: hosted && (await billingOwnerOf(w.id)) === owner,
  };
}

/** The Owner's notice for a kept trial that ends now (an Installation Admin ends it): the last day's words, which say too
 * when there is no room to open the Workspace. Null when none is due (see factsOf). */
export async function keptTrialEndNotice(w: Claimed, owner: string, settings: Settings): Promise<{ subject: string; text: string; link: string } | null> {
  const facts = await factsOf(w, owner, settings);
  return facts && { ...keptTrialEndsWords(facts, true), link: "/settings/plan" };
}

/** Emails the Owners of kept trials that end within three days or within a day, once each. The Workspaces of one trial
 * share its end, so its Owner gets one email, not one per Workspace. Returns how many were sent. */
export async function remindKeptTrials(settings: Settings, now = new Date()): Promise<number> {
  let n = 0;
  for (const r of REMINDERS) {
    // Claimed first: only the run that sets the mark sends the reminder.
    const { data } = await db().from("workspaces").update({ [r.mark]: now.toISOString() })
      .gt("trial_ends_at", now.toISOString()).lte("trial_ends_at", new Date(now.getTime() + r.ahead).toISOString())
      .is(r.mark, null).is("closed_because", null).is("trial_closed_at", null).is("deleting_at", null)
      .select("id, trial_ends_at, organisation_id, created_at");
    const claimed = ((data ?? []) as Claimed[]).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const batch = new Set(claimed.map((w) => w.id));
    const told = new Set<string>();
    for (const w of claimed) {
      // The last day's email stands for the earlier one too.
      if (r.last) await db().from("workspaces").update({ trial_reminded_3_at: now.toISOString() }).eq("id", w.id).is("trial_reminded_3_at", null);
      // Each on its own: one that fails is logged and never drops the others claimed in this batch.
      try {
        const { data: member } = await db().from("memberships").select("user_id").eq("workspace_id", w.id).eq("role", "owner").limit(1).maybeSingle();
        const owner = member?.user_id as string | undefined;
        if (!owner || told.has(`${owner} ${w.trial_ends_at}`)) continue;
        // A Workspace that joined the trial after its Owner was told is not told about again.
        const { data: same } = await db().from("workspaces").select("id, memberships!inner(user_id, role)")
          .eq("trial_ends_at", w.trial_ends_at).not(r.mark, "is", null).eq("memberships.user_id", owner).eq("memberships.role", "owner");
        if ((same ?? []).some((s) => !batch.has(s.id as string))) continue;
        const facts = await factsOf(w, owner, settings);
        if (!facts) continue;
        told.add(`${owner} ${w.trial_ends_at}`);
        const { subject, text } = keptTrialEndsWords(facts, r.last);
        await deliverEmailNotice(w.id, { recipientId: owner, subject, text, link: "/settings/plan" });
        n++;
      } catch (e) {
        console.error(`Reminder for trial ${w.id} could not be sent: ${(e as Error).message}`);
      }
    }
  }
  return n;
}
