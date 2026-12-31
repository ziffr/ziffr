// The end of a Trial Workspace (spec 0021, ticket 9; spec 0040, ticket 6; GLOSSARY: Trial Workspace). Its Owner gets a
// reminder three days and one day before and one as it ends, each naming the two ways on (subscribe, or take the
// Workspace Export and run Ziffr yourself) and the day of the deletion; at its end it closes (keys revoked, Slack and Telegram unlinked; nothing is sent or taken from then on, by
// the checks in trials.ts); a week later it is deleted with everything in it, and its Owner too when it was their only
// workspace, so the Installation keeps no address of someone who is gone. The Owner may end it at once. A scheduler
// calls trialCleanup (POST /api/jobs/trial-cleanup); each step claims its rows first, so two runs never do one twice.
// Where trials are kept nothing is deleted and the reminders are others (trial-kept-reminders.ts).
import { provisionalMark } from "./provisional-words";
import { shownProvisional } from "./provisional";
import { rememberBlocks } from "./organisation-block-memory";
import { mailName } from "./mail-links";
import { forgetSlackAccountLinks } from "./slack-account-links";
import { currentForecasts } from "./forecast-values";
import { closeForSystem } from "./system-closes";
import { sendWebhooksNow } from "./webhook-send";
import { db } from "./db";
import { track } from "./analytics";
import { openNames, openRows } from "./sealed-columns";
import { Forbidden, type Actor, type WorkspaceRoleName } from "./actor";
import { deliverEndingNotice, deliverNotice } from "./deliveries";
import { keepTrial, trialEndsAt, trialThen } from "./trials";
import { settingsInEffect, settingsInEffectStrict, type Settings } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { spreadsheetCells } from "./spreadsheet-cells";
import { visibleMetricIds } from "./access";
import { isPast, noteEntries, noteThreads } from "./value-note-store";
import { nameHider } from "./hide-names";
import { peopleToHide } from "./submissions";
import { inCondensed, partOfCondensed, valueOfParts } from "./condensed-parts";
import { condensedFor } from "./condensed-values";
import { NOT_FINAL_STATES, valueStateWords } from "./value-state";
import { allRows, getMetrics, mustRead } from "./workspace-data";
import type { Aggregation } from "./types";
import { numberStyleOf } from "./workspace-settings";
import { daysSetting, hostedByCloud } from "./installation-days";
import { keptTrialEndNotice, remindKeptTrials } from "./trial-kept-reminders";
import { endOrganisationSlackAfter, handOverOrganisationSlack } from "./slack-connection";
import { deleteTrialWorkspace, workspaceStillThere } from "./workspace-keys";
import { endTeamsConnection } from "./teams-connection";
import { membersGoingWords, trialEndsWords, workspaceClosedWords, workspaceReopenedWords } from "./trial-words";

/** Days between a trial's end and its deletion unless the Installation sets otherwise (ZIFFR_TRIAL_GRACE_DAYS): time to
 * download its values. A trial keeps the days it had when it closed. */
export const TRIAL_GRACE_DAYS = 7;
const DAY = 86_400_000;

/** Where a trial stands, for the bar on every page: null outside a trial. `cancelled` is a Workspace whose plan was
 * cancelled: it closes as an ended trial does, and its screens do not say "trial". `held` is an ended trial that is kept
 * but has no room yet: it is never deleted, so `deletedAt` is null. */
export async function trialStatus(workspaceId: string, role?: WorkspaceRoleName): Promise<{ endsAt: string; daysLeft: number; ended: boolean; held: boolean; deletedAt: string | null; cancelled: boolean; keeps: boolean; ownerName: string | null } | null> {
  const ends = await trialEndsAt(workspaceId);
  if (!ends) return null;
  const settings = await settingsInEffect();
  const left = ends.getTime() - Date.now();
  const { cancelled, closed, held: marked } = await closingOf(workspaceId);
  const keep = trialThen(settings) === "keep";
  const held = left <= 0 && !cancelled && !closed && (keep || marked);
  return {
    endsAt: ends.toISOString(), daysLeft: Math.max(0, Math.ceil(left / DAY)), ended: left <= 0, held,
    deletedAt: held ? null : new Date(ends.getTime() + daysSetting("ZIFFR_TRIAL_GRACE_DAYS", settings) * DAY).toISOString(),
    cancelled,
    // Where trials are kept it becomes an ordinary Workspace at its end; a cancelled Workspace on hosted Ziffr never does.
    keeps: keep && !(cancelled && hostedByCloud(process.env)),
    // Only a role that sees who else is in the Workspace is given the name; a Guest, or no role, gets none.
    ownerName: role === "owner" || role === "admin" || role === "member" ? await ownerName(workspaceId) : null,
  };
}

/** The trial Owner's name, for the words Members are told; null when it cannot be read. Members of the Workspace may see who its Owner is. */
async function ownerName(workspaceId: string): Promise<string | null> {
  const id = await ownerOf(workspaceId);
  if (!id) return null;
  const { data } = await db().from("profiles").select("id, name").eq("id", id).maybeSingle();
  return data ? ((await openNames(workspaceId, [data]))[0]?.name || null) : null;
}

/** How the Workspace stands: closed because its plan was cancelled, closed for its deletion, or held. */
async function closingOf(workspaceId: string): Promise<{ cancelled: boolean; closed: boolean; held: boolean }> {
  const { data } = await db().from("workspaces").select("closed_because, trial_closed_at, trial_held_at").eq("id", workspaceId).maybeSingle();
  return { cancelled: data?.closed_because === "cancelled", closed: !!data?.trial_closed_at, held: !!data?.trial_held_at };
}

/** The trial's Owner (a trial has one). */
async function ownerOf(workspaceId: string): Promise<string | null> {
  const { data } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner").limit(1).maybeSingle();
  return (data?.user_id as string | undefined) ?? null;
}

/** The three reminders, nearest last: each is claimed by its own mark on the Workspace. The last goes in the hour
 * before the end, because a Delivery of a trial that has ended stays in the Outbox. */
const REMINDERS = [
  { mark: "trial_reminded_3_at", ahead: 3 * DAY, subject: "Your Ziffr trial ends in 3 days" },
  { mark: "trial_reminded_at", ahead: DAY, subject: "Your Ziffr trial ends tomorrow" },
  { mark: "trial_reminded_end_at", ahead: 90 * 60_000, subject: "Your Ziffr trial ends today" },
] as const;

/** Reminds the Owners of trials that end within three days, within a day and within the hour and a half, once each,
 * through their own Connector. Each says the two ways on and the day it is deleted (see trialEndsWords). A trial that
 * is already closer to its end than a reminder's time gets only the nearest one, never several at once. Returns how
 * many messages were sent. */
export async function remindEndingTrials(now = new Date()): Promise<number> {
  // Read strictly before anything is claimed: a reminder with the wrong words is never sent again.
  const settings = await settingsInEffectStrict();
  // A trial that an Installation keeps is not deleted, so none of these words would be true: it has two of its own.
  if (trialThen(settings) === "keep") return remindKeptTrials(settings, now);
  const grace = daysSetting("ZIFFR_TRIAL_GRACE_DAYS", settings);
  let n = 0;
  // Nearest first: a trial that is claimed by one is never claimed by a farther one in the same run.
  for (const [i, r] of [...REMINDERS].reverse().entries()) {
    const farther = REMINDERS.length - 1 - i;
    const upTo = new Date(now.getTime() + r.ahead).toISOString();
    // Claimed first: only the run that sets the mark sends the reminder.
    const { data } = await db().from("workspaces").update({ [r.mark]: now.toISOString() })
      .gt("trial_ends_at", now.toISOString()).lte("trial_ends_at", upTo).is(r.mark, null).is("closed_because", null).select("id, trial_ends_at");
    for (const w of data ?? []) {
      // The people who would lose their account with it hear once: at the day-before reminder, or at the last when that
      // one was spent unsent (a trial made for a day or two).
      let tellMembers = r.mark === "trial_reminded_at";
      if (r.mark === "trial_reminded_end_at") tellMembers = !(await db().from("workspaces").select("trial_reminded_at").eq("id", w.id).single()).data?.trial_reminded_at;
      // A farther reminder is spent too, and the days promised are kept with the first one: what the Owner was told holds.
      for (const f of REMINDERS.slice(0, farther)) await db().from("workspaces").update({ [f.mark]: now.toISOString() }).eq("id", w.id).is(f.mark, null);
      await db().from("workspaces").update({ trial_grace_days: grace }).eq("id", w.id).is("trial_grace_days", null);
      const { data: kept } = await db().from("workspaces").select("trial_grace_days").eq("id", w.id).single();
      const owner = await ownerOf(w.id);
      if (!owner) continue;
      const days = (kept?.trial_grace_days as number | null) ?? grace;
      const endsAt = new Date(w.trial_ends_at as string);
      // Each on its own: one that fails is logged and never drops the others claimed in this batch.
      try {
        await deliverNotice(w.id, {
          recipientId: owner, senderId: null, subject: r.subject,
          text: trialEndsWords(endsAt.toISOString(), new Date(endsAt.getTime() + days * DAY).toISOString()),
          // The page that offers the Workspace Export to its Owner.
          link: "/settings/export",
        });
        n++;
        if (tellMembers) await tellMembersWhoWouldGo(w.id as string, new Date(endsAt.getTime() + days * DAY).toISOString());
      } catch (e) {
        console.error(`Reminder for trial ${w.id} could not be sent: ${(e as Error).message}`);
      }
    }
  }
  return n;
}

/** Cuts an ended Workspace off from the outside: keys revoked, Slack, Teams and WhatsApp disconnected, Telegram, Calendar,
 * Spreadsheet and Action links removed, open Actions closed. */
async function disconnect(workspaceId: string, at: string): Promise<void> {
  // The Workspace is closing: its open Actions close with their events, so external tasks do not linger.
  await closeForSystem(workspaceId, { statuses: ["open", "answered"] }, "workspace_closing");
  await db().from("access_keys").update({ revoked_at: at }).eq("workspace_id", workspaceId).is("revoked_at", null);
  await db().from("spreadsheet_keys").update({ revoked_at: at }).eq("workspace_id", workspaceId).is("revoked_at", null);
  // A hosted Organisation's install is shared: a closing Workspace only stops using it; the install ends with its Organisation's Admin.
  const { data: org } = await db().from("workspaces").select("organisations!inner(implicit)").eq("id", workspaceId).maybeSingle();
  if ((org?.organisations as unknown as { implicit: boolean } | null)?.implicit !== false) {
    const { data: ended } = await db().from("slack_installations").update({ revoked_at: at }).eq("workspace_id", workspaceId).is("revoked_at", null).select("team_id, organisation_id");
    // Logged, not thrown: the rest of the cut-off must still happen.
    for (const e of ended ?? []) await forgetSlackAccountLinks(e.organisation_id as string, e.team_id as string).catch(() => console.error("Slack: an ended trial's account links could not be removed"));
  }
  // A hosted install this Workspace holds moves to another open Workspace of its Organisation, or ends with a revoked token.
  // Logged, not thrown, and only the error's name and message (never the token or row values): the rest of the cut-off must still happen.
  else {
    try {
      await endOrganisationSlackAfter(await handOverOrganisationSlack(workspaceId));
    } catch (e) {
      console.error(`Slack: an ended trial's hand-over failed (${(e as Error).name}: ${(e as Error).message})`);
    }
  }
  await db().from("workspaces").update({ slack_used_at: null }).eq("id", workspaceId);
  await db().from("slack_links").delete().eq("workspace_id", workspaceId);
  await db().from("telegram_links").delete().eq("workspace_id", workspaceId);
  // Logged, not thrown: the Workspaces are already marked, so the rest of this batch is never looked at again.
  await endTeamsConnection(workspaceId).catch(() => console.error("Teams: an ended trial's connection could not be removed"));
  // Loaded here, not at the top: audit-log imports this file, and the WhatsApp connection's code reaches back to audit-log and the Action events, a cycle that left the real webhook queue in place of a test's stand-in.
  const { endWhatsAppConnection } = await import("./whatsapp-connection");
  await endWhatsAppConnection(workspaceId).catch(() => console.error("WhatsApp: an ended trial's connection could not be removed"));
  // Calendar Links end with the trial (spec 0027); fetches already answer "not found" once it has ended.
  await db().from("calendar_links").delete().eq("workspace_id", workspaceId);
  await db().from("spreadsheet_links").delete().eq("workspace_id", workspaceId);
  // Action links end with it too (their hits keep no Workspace and go with the link rows).
  await db().from("action_links").delete().eq("workspace_id", workspaceId);
}

/** Closes trials that have ended (see disconnect). Returns how many were closed or kept. Nothing could go out or come in
 * after the end anyway; this tidies up what would otherwise wait for the deletion. */
export async function closeEndedTrials(now = new Date()): Promise<number> {
  const at = now.toISOString();
  // Where trials are kept an ended one becomes an ordinary Workspace, the earliest first; if the setting cannot be read
  // this throws and nothing is closed.
  const keep = trialThen(await settingsInEffectStrict()) === "keep";
  let kept = 0;
  if (keep) {
    const { data: ended } = await db().from("workspaces").select("id").lte("trial_ends_at", at).is("trial_closed_at", null).is("closed_because", null).order("created_at");
    for (const w of ended ?? []) {
      try {
        if (await keepTrial(w.id as string)) kept++;
      } catch (e) {
        if ((e as Error).name !== "WorkspaceAllowanceReached") throw e;
        // No room under the Workspace Allowance: it is held, cut off once and tried again at every run. Never marked
        // closed, which would stop it from being kept and let it be deleted.
        const { data: held } = await db().from("workspaces").update({ trial_held_at: at }).eq("id", w.id).is("trial_held_at", null).is("trial_closed_at", null).lte("trial_ends_at", at).select("id");
        if (held?.length) await disconnect(w.id as string, at);
      }
    }
    // A cancelled Workspace is closed below on hosted Ziffr whatever the setting says; elsewhere the setting keeps it.
    if (!hostedByCloud(process.env)) return kept;
  }
  // The grace days in effect now are kept with the closing: what the Owner was told is what holds, whatever is set later.
  const grace = daysSetting("ZIFFR_TRIAL_GRACE_DAYS", await settingsInEffectStrict());
  // A held trial is never closed for deletion, also if the setting goes back to "delete".
  let promise = db().from("workspaces").update({ trial_grace_days: grace }).lte("trial_ends_at", at).is("trial_closed_at", null).is("trial_grace_days", null).is("trial_held_at", null);
  let close = db().from("workspaces").update({ trial_closed_at: at }).lte("trial_ends_at", at).is("trial_closed_at", null).is("trial_held_at", null);
  if (keep) {
    promise = promise.not("closed_because", "is", null);
    close = close.not("closed_because", "is", null);
  }
  await promise;
  const { data } = await close.select("id");
  for (const w of data ?? []) {
    await disconnect(w.id as string, at);
    track({ personId: null, workspaceId: w.id as string }, "trial_ended", { outcome: "expired" });
  }
  return kept + (data?.length ?? 0);
}

/** Deletes one trial with everything in it: its Workspace Key (spec 0028) and the workspace (its rows go with it) in
 * one step, so a deletion that fails leaves both and can be tried again, with the Installation's one audit line by its
 * id, never its name; then the person rows of its Contacts and Feeds, and its Owner with their sign-in when
 * they are in no other workspace. A trial that is already gone is left as it is. */
async function deleteTrial(workspaceId: string): Promise<boolean> {
  const [{ data: members }, { data: contacts }, { data: feeds }] = await Promise.all([
    db().from("memberships").select("user_id").eq("workspace_id", workspaceId),
    db().from("contacts").select("person_id").eq("workspace_id", workspaceId),
    db().from("feeds").select("person_id").eq("workspace_id", workspaceId),
  ]);
  // Only a trial or a cancelled Workspace is deleted here, and it is claimed in one statement first: a reopening (Ziffr
  // Cloud undoing a cancellation) can no longer win, so the two never interleave. The key is destroyed only after that.
  const { data: claimed, error } = await db().rpc("claim_trial_for_deletion", { p_workspace: workspaceId });
  // An error can follow a claim the database made: let it go.
  if (error) await workspaceStillThere(workspaceId);
  if (claimed !== true) return false;
  const { endOrganisationWhatsAppAfter, handOverOrganisationWhatsApp } = await import("./whatsapp-connection");
  let slackHeld: Awaited<ReturnType<typeof handOverOrganisationSlack>> | null = null;
  let whatsAppHeld: Awaited<ReturnType<typeof handOverOrganisationWhatsApp>> | null = null;
  try {
    // What is still open is closed, and everything queued is sent now: the send rows and the key go with the Workspace.
    await closeForSystem(workspaceId, { statuses: ["open", "answered"] }, "workspace_closing");
    // A hosted Organisation's Slack and WhatsApp held here move to another Workspace of it (before the Workspace goes), or end once this one is gone.
    // Each on its own: a failure of one is logged (name and message only, never a token) and never holds back the other or the deletion.
    slackHeld = await handOverOrganisationSlack(workspaceId).catch((e: Error) => { console.error(`Slack: the hand-over failed (${e.name}: ${e.message})`); return null; });
    whatsAppHeld = await handOverOrganisationWhatsApp(workspaceId).catch((e: Error) => { console.error(`WhatsApp: the hand-over failed (${e.name}: ${e.message})`); return null; });
    await sendWebhooksNow(workspaceId);
    if (!(await deleteTrialWorkspace(workspaceId))) throw new Error("The trial could not be deleted.");
  } catch (e) {
    // A failed deletion lets its claim go. One the database finished although the call gave up is cleaned up below.
    if (await workspaceStillThere(workspaceId)) throw e;
  }
  await endOrganisationSlackAfter(slackHeld).catch((e: Error) => console.error(`Slack: ending the install failed (${e.name}: ${e.message})`));
  await endOrganisationWhatsAppAfter(whatsAppHeld).catch((e: Error) => console.error(`WhatsApp: ending the connection failed (${e.name}: ${e.message})`));
  // Contacts and Feeds are person rows made for this workspace alone, never with a sign-in.
  const others = [...(contacts ?? []).map((c) => c.person_id as string), ...(feeds ?? []).map((f) => f.person_id as string)];
  if (others.length) {
    const { error: e2 } = await db().from("profiles").delete().in("id", others);
    if (e2) throw new Error("The trial's Contacts and Feeds could not be deleted.");
  }
  // A member goes only when they belong nowhere else, decided in the same statement that deletes them; their sign-in
  // goes only once their person row is gone, so nobody is left without one, or with an address and no account.
  for (const m of members ?? []) {
    await rememberBlocks(m.user_id as string); // an Organisation Block outlives the account (spec 0114)
    const { data: authUser, error: e3 } = await db().rpc("delete_lone_person", { p_person: m.user_id });
    if (e3) throw new Error("A member of the trial could not be deleted.");
    if (typeof authUser === "string") await db().auth.admin.deleteUser(authUser);
  }
  return true;
}

/** The days a trial's data stays: the later of the days promised (kept at its reminder or closing; the usual 7 for one
 * closed before they were kept) and the days in effect now, so a lower setting never deletes it sooner than promised. */
const graceOf = (promised: number | null, closed: boolean, current: number): number => (promised === null ? (closed ? TRIAL_GRACE_DAYS : current) : Math.max(promised, current));

/** Deletes trials that ended more than the grace days ago. Returns how many. */
export async function deleteExpiredTrials(now = new Date()): Promise<number> {
  return (await deleteDueTrials(now)).deleted;
}

/** deleteExpiredTrials, saying also how many were due and could not be deleted. */
async function deleteDueTrials(now: Date): Promise<{ deleted: number; failed: number }> {
  // Fail closed: deleting needs a setting that was read and says "delete" (spec 0040: a trial an Installation chose to
  // keep is never deleted). An unreadable one throws, so a database hiccup never deletes what was meant to be kept.
  const settings = await settingsInEffectStrict();
  // Where trials are kept, only hosted Ziffr still deletes: a cancelled Workspace, and a trial that was closed for its
  // deletion before the setting said "keep".
  const keep = trialThen(settings) === "keep";
  // Each trial's own grace days: those kept when it was closed, else the usual 7 for one closed before they were kept,
  // else (not closed yet) the days in effect now. Never fewer than the lowest allowed, a day, from the first query.
  if (keep && !hostedByCloud(process.env)) return { deleted: 0, failed: 0 };
  const current = daysSetting("ZIFFR_TRIAL_GRACE_DAYS", settings);
  const { data: ended } = await db().from("workspaces").select("id, trial_ends_at, trial_closed_at, trial_grace_days, closed_because").lte("trial_ends_at", new Date(now.getTime() - DAY).toISOString()).is("trial_kept_at", null).is("trial_held_at", null);
  const data = (ended ?? []).filter((w) => !keep || w.closed_because || w.trial_closed_at).filter((w) => new Date(w.trial_ends_at as string).getTime() + graceOf(w.trial_grace_days as number | null, !!w.trial_closed_at, current) * DAY <= now.getTime());
  let n = 0;
  let failed = 0;
  // Each on its own: one that fails waits for the next run and never holds back the others.
  for (const w of data ?? []) {
    try {
      if (await deleteTrial(w.id as string)) n++;
    } catch (e) {
      failed++;
      console.error(`Trial ${w.id} could not be deleted: ${(e as Error).message}`);
    }
  }
  return { deleted: n, failed };
}

/** Tells the people of a Workspace that is closing, and whose only Workspace it is, that it and their account go on the
 * day named (the Owner has their own words). Their notice names the Owner only to roles that see who else is in the
 * Workspace; a Guest is given none (deliverNotice hides names from Guests as well). Nothing else about the Workspace. */
async function tellMembersWhoWouldGo(workspaceId: string, deletedAt: string): Promise<void> {
  const { data: members } = await db().from("memberships").select("user_id, role").eq("workspace_id", workspaceId).neq("role", "owner");
  const named = await ownerName(workspaceId);
  const owner = named ? mailName(named) : null;
  for (const m of members ?? []) {
    const id = m.user_id as string;
    const [{ count }, { data: admin }] = await Promise.all([
      db().from("memberships").select("workspace_id", { count: "exact", head: true }).eq("user_id", id),
      db().from("installation_admins").select("person_id").eq("person_id", id).maybeSingle(),
    ]);
    // Only someone who would be deleted with it: this is the only Workspace they belong to.
    if (count !== 1 || admin) continue;
    // Each on its own: one that fails is logged and never keeps the others from being told.
    try {
      await deliverNotice(workspaceId, { recipientId: id, senderId: null, subject: "A Ziffr Workspace of yours is closing", text: membersGoingWords(m.role === "guest" ? null : owner, deletedAt), link: "/" });
    } catch (e) {
      console.error(`A member of ${workspaceId} could not be told it is closing: ${(e as Error).message}`);
    }
  }
}

/** Closes a Workspace whose plan was cancelled, or whose payment failed for good, as an ended trial is closed (spec 0040:
 * read-only for the grace days with the Workspace Export offered, then deleted). Called by Ziffr Cloud only, and only for
 * a Workspace whose limit Ziffr Cloud set. Its Owner is told first, while a message still leaves it, with the day it is
 * deleted, and so are the people who would lose their account with it. "closed" for the call that closed it, "already"
 * for one that was closed this way before, "refused" for a Workspace in a trial, the demo, one without a limit of
 * Ziffr Cloud's or one closed as a trial. */
export async function closeCancelledWorkspace(workspaceId: string): Promise<"closed" | "already" | "refused"> {
  if (workspaceId === DEMO_WORKSPACE_ID) return "refused";
  const grace = daysSetting("ZIFFR_TRIAL_GRACE_DAYS", await settingsInEffectStrict());
  // Claimed first, by one call only, so concurrent retries never tell people twice; told next, while a message still
  // leaves; closed last. A call that finds it claimed but not closed (the one before stopped half-way) only closes it.
  const { data: claimed, error } = await db().rpc("claim_cancelled_workspace", { p_workspace: workspaceId });
  if (error) throw new Error("The Workspace could not be closed.");
  if (claimed === true) {
    const deletedOn = new Date(Date.now() + grace * DAY).toISOString();
    const owner = await ownerOf(workspaceId);
    try {
      if (owner) await deliverNotice(workspaceId, { recipientId: owner, senderId: null, subject: "Your Ziffr plan was cancelled", text: workspaceClosedWords(deletedOn), link: "/settings/export" });
      await tellMembersWhoWouldGo(workspaceId, deletedOn);
    } catch (e) {
      // The closing is decided; a notice that could not be made never keeps it open.
      console.error(`Notices for the cancelled Workspace ${workspaceId} could not be sent: ${(e as Error).message}`);
    }
  }
  const { data, error: e2 } = await db().rpc("close_cancelled_workspace", { p_workspace: workspaceId });
  if (e2) throw new Error("The Workspace could not be closed.");
  if (data === true) {
    // Closed at once, not at the next hourly run: keys and links stop now, and the days promised are kept.
    await closeEndedTrials();
    return "closed";
  }
  if (claimed === true) return "closed";
  const { data: w } = await db().from("workspaces").select("closed_because").eq("id", workspaceId).maybeSingle();
  return w?.closed_because === "cancelled" ? "already" : "refused";
}

/** Undoes a cancellation during the grace days (Ziffr Cloud: the plan was booked again): the Workspace is ordinary
 * again. What closing revoked (keys, Slack, Telegram, Teams, Calendar Links) stays revoked, and closed Actions stay closed;
 * its Owner is told so. False when it was not closed by a cancellation or is deleted already. */
export async function reopenCancelledWorkspace(workspaceId: string): Promise<boolean> {
  const { data, error } = await db().rpc("reopen_cancelled_workspace", { p_workspace: workspaceId });
  if (error) throw new Error("The Workspace could not be opened again.");
  if (data !== true) return false;
  const owner = await ownerOf(workspaceId);
  if (owner) await deliverNotice(workspaceId, { recipientId: owner, senderId: null, subject: "Your Ziffr Workspace is open again", text: workspaceReopenedWords, link: "/" });
  return true;
}

/** Whether any Trial Workspace exists: the cleanup keeps running for them after trials stop being offered. */
export async function trialsExist(): Promise<boolean> {
  const { count } = await db().from("workspaces").select("id", { count: "exact", head: true }).not("trial_ends_at", "is", null);
  return (count ?? 0) > 0;
}

/** Everything the scheduler does for trials, in order. Answers counts only. */
export async function trialCleanup(now = new Date()): Promise<{ reminded: number; closed: number; deleted: number; failed: number }> {
  // The whole run waits when the settings cannot be read: the next run (an hour later) tries again.
  try {
    await settingsInEffectStrict();
  } catch (e) {
    console.error(`Trial cleanup skipped: ${(e as Error).message}`);
    throw e;
  }
  return { reminded: await remindEndingTrials(now), closed: await closeEndedTrials(now), ...(await deleteDueTrials(now)) };
}

/** The Owner ends this Trial Workspace now: it is deleted at once with everything in it, and they with it unless they
 * belong to another Workspace, such as another of the same trial. `accountKept` says which. */
export async function endTrialNow(actor: Actor): Promise<{ accountKept: boolean }> {
  if (actor.role !== "owner" || !(await trialEndsAt(actor.workspaceId))) throw new Forbidden("Only a trial's Owner can end it.");
  // Fail closed like the cleanup: with the setting unreadable, an ended trial might be one to keep.
  const keep = trialThen(await settingsInEffectStrict()) === "keep";
  const { cancelled, closed, held } = await closingOf(actor.workspaceId);
  if (held || (keep && !(hostedByCloud(process.env) && (cancelled || closed)))) throw new Forbidden("Trials are kept here, not deleted.");
  await deleteTrial(actor.workspaceId);
  track(actor, "trial_ended", { outcome: "ended_early" });
  const { count, error } = await db().from("memberships").select("workspace_id", { count: "exact", head: true }).eq("user_id", actor.personId);
  if (error) throw new Error("The Workspace is deleted. Sign in again to go on.");
  return { accountKept: (count ?? 0) > 0 };
}

/** Ends one trial for an Installation Admin (spec 0084 ticket B9), whose right and whose step in the database the caller
 * has settled: its end lies a while ahead. The Owner is told first, while a message still leaves the Workspace, and where
 * the end deletes so are the people who would lose their account with it (`membersTold` says they heard already). Then it
 * ends as any trial does. `settings` are the ones the caller decided with. Answers the day it is deleted (null where
 * trials are kept), whether a kept one is held for want of room, and whether the Owner's notice left. */
export async function endRunningTrialFor(workspaceId: string, membersTold: boolean, settings: Settings): Promise<{ deletedAt: string | null; held: boolean; ownerTold: boolean }> {
  const keep = trialThen(settings) === "keep";
  const now = new Date();
  let deletedAt: string | null = null;
  let ownerTold = false;
  try {
    // The reminders are claimed just before the notice, so the hourly job sends none beside it. The notice goes even when
    // the job claimed first.
    for (const r of REMINDERS) await db().from("workspaces").update({ [r.mark]: now.toISOString() }).eq("id", workspaceId).is(r.mark, null);
    const { data } = await db().from("workspaces").select("trial_ends_at, trial_grace_days, organisation_id, created_at").eq("id", workspaceId).single();
    if (!keep) deletedAt = new Date(now.getTime() + ((data?.trial_grace_days as number | null) ?? daysSetting("ZIFFR_TRIAL_GRACE_DAYS", settings)) * DAY).toISOString();
    const owner = await ownerOf(workspaceId);
    if (owner && data) {
      const notice = deletedAt
        ? { subject: "Your Ziffr trial ends today", text: trialEndsWords(now.toISOString(), deletedAt), link: "/settings/export" }
        : await keptTrialEndNotice({ id: workspaceId, trial_ends_at: now.toISOString(), organisation_id: data.organisation_id as string, created_at: data.created_at as string }, owner, settings);
      if (notice) ownerTold = await deliverEndingNotice(workspaceId, { recipientId: owner, ...notice });
    }
    if (deletedAt && !membersTold) await tellMembersWhoWouldGo(workspaceId, deletedAt);
  } catch (e) {
    // The ending is decided; a notice that could not be made never keeps the trial running.
    console.error(`Notices for the ended trial ${workspaceId} could not be sent: ${(e as Error).message}`);
  }
  const { error } = await db().from("workspaces").update({ trial_ends_at: new Date().toISOString() }).eq("id", workspaceId).gt("trial_ends_at", new Date().toISOString());
  if (error) throw new Error("The trial is ending: it ends within two hours.");
  await closeEndedTrials();
  return { deletedAt, held: keep && (await closingOf(workspaceId)).held, ownerTold };
}

/** A trial's Metrics and values as CSV, for its Owner to keep: one row per value, oldest first per Metric. Every
 * field is quoted, and one that starts like a formula gets a leading apostrophe, so a spreadsheet never runs it.
 * Values are written in the workspace's Number Style, without group marks and as precise as stored, and the fields
 * are separated by ";" when the decimal mark is a comma, as spreadsheets set to that style expect (spec 0022). The
 * last column says whether the value is final or not approved yet (GLOSSARY: Approval). */
export async function trialValuesCsv(actor: Actor): Promise<string> {
  if (actor.role !== "owner" || !(await trialEndsAt(actor.workspaceId))) throw new Forbidden("Only a trial's Owner can download it this way.");
  // The file holds every Metric's values, but notes only of the Metrics shared with the Owner: a note's words are read by whom the Metric is.
  const notesFor = await visibleMetricIds(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId));
  return valuesCsv(actor.workspaceId, null, { notesFor });
}

/** What a person is told when the values file cannot be read whole. */
const UNREAD = "The values could not be read. Try again in a moment.";

/** A Workspace's values as CSV (see trialValuesCsv), of every Metric or only of the ones given. For callers that
 * checked who may read them. */
export async function valuesCsv(workspaceId: string, only: ReadonlySet<number> | null, opts: { notesFor?: ReadonlySet<number> } = {}): Promise<string> {
  return `${(await valueLines(workspaceId, only, opts)).join("\r\n")}\r\n`;
}

/** The lines of valuesCsv (`hideHeld`: leave out periods waiting for approval or rejected, for a Guest), the header first and then one per value, for a caller that also counts them. A read that
 * fails throws: a file is never handed out with values missing. For callers that checked who may read them.
 * The last column holds the Value Notes standing on each value (never a removed, deleted or replaced one): whoever may read a row may read its
 * note; `hideNamesFor` is a Guest's id, for whom other people's names are taken out of the words. `notesFor` names the only
 * Metrics whose notes are written, for a caller who gets values of more Metrics than they may read notes of. */
export async function valueLines(workspaceId: string, only: ReadonlySet<number> | null, opts: { hideHeld?: boolean; hideNamesFor?: string; notesFor?: ReadonlySet<number> } = {}): Promise<string[]> {
  const [{ data: sealedRows, error: unread }, style] = await Promise.all([
    db().from("metrics").select("id, slug, name, period, unit, aggregation").eq("workspace_id", workspaceId),
    numberStyleOf(workspaceId),
  ]);
  if (unread) throw new Error(UNREAD);
  // Names are sealed, so the order by name is made here, on the opened rows.
  const all = (await openRows("metrics", workspaceId, sealedRows)).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const metrics = all.filter((m) => !only || only.has(m.id as number));
  const { sep, text: cell, number } = spreadsheetCells(style);
  // A Condensed Value (spec 0033) is one line for its span: `period` is the span's kind, `period_start` its first day,
  // `period_end` its last, `condensed_from` how many of the Metric's periods it was made from; both are empty on a value.
  const lines = [["metric", "name", "period", "period_start", "value", "unit", "source", "recorded_at", "period_end", "condensed_from", "state", "note"].map(cell).join(sep)];
  const condensed = await condensedFor(workspaceId, metrics.map((m) => m.id as number), "complete", UNREAD);
  const hide = opts.hideNamesFor ? nameHider((await peopleToHide(workspaceId)).filter((p) => p.id !== opts.hideNamesFor)) : (text: string) => text;
  // Provisional values (spec 0149) are listed too, marked in the state column; `metrics` are only the ones asked for.
  const early = await shownProvisional(workspaceId, metrics.map((m) => m.id as number), true);
  for (const m of metrics) {
    const p = early[m.id as number];
    if (p) lines.push([cell(m.slug), cell(m.name), cell(m.period), cell(p.period), number(p.value), cell(m.unit), cell(""), cell(p.asOf), cell(""), cell(""), cell(provisionalMark(p.asOf)), cell("")].join(sep));
    // The words that stand now, by the value they are about, oldest note first.
    const notes = new Map<number, string[]>();
    const withNotes = !opts.notesFor || opts.notesFor.has(m.id as number);
    for (const t of noteThreads(withNotes ? await noteEntries(workspaceId, m.id as number) : []).reverse()) {
      const about = t.first.observation_id;
      if (!isPast(t) && about !== null && t.latest.words) notes.set(about, [...(notes.get(about) ?? []), hide(t.latest.words)]);
    }
    const rows = await allRows<Record<string, unknown>>((from, to) => mustRead(db().from("observations").select("id, period_start, value, value_sealed, source, imported, created_at").eq("workspace_id", workspaceId).eq("metric_id", m.id).eq("made_up", false).order("period_start").order("id").range(from, to), UNREAD));
    // Read after the values, so a value that arrived while they were read is not written as final.
    const states = await allRows<{ period_start: string; state: string; so_far: boolean; rejected: boolean }>((from, to) => mustRead(db().from("period_states").select("period_start, state, so_far, rejected").eq("workspace_id", workspaceId).eq("metric_id", m.id).in("state", [...NOT_FINAL_STATES]).order("period_start").range(from, to), UNREAD));
    const stateOf = new Map(states.map((s) => [s.period_start, s.state]));
    const soFar = new Set(states.filter((s) => s.so_far).map((s) => s.period_start));
    // A Guest's download leaves out a period waiting for approval or rejected (AGENTS.md rule 3, spec 0107); everyone else keeps the record with its state.
    const held = new Set(opts.hideHeld ? states.filter((s) => s.state === "approval" || s.rejected).map((s) => s.period_start) : []);
    // Forecasts (spec 0131), asked for by name and marked in the state column.
    for (const f of await currentForecasts(workspaceId, [m.id as number], {}, { keepLocked: true })) if (typeof f.value === "number") lines.push([cell(m.slug), cell(m.name), cell(m.period), cell(f.period), number(f.value), cell(m.unit), cell(f.source), cell(f.createdAt), cell(""), cell(""), cell("Forecast"), cell(!withNotes || f.note === null ? "" : hide(f.note))].join(sep));
    // A period a Condensed Value stands for is written once, as it, even while its originals are not deleted yet.
    for (const r of (await openRows("observations", workspaceId, rows, "complete")).filter((x) => typeof x.value === "number" && !held.has(String(x.period_start)) && !inCondensed(condensed[m.id as number] ?? [], String(x.period_start)))) lines.push([cell(m.slug), cell(m.name), cell(m.period), cell(r.period_start), number(r.value), cell(m.unit), cell(r.imported === true ? "import" : r.source), cell(r.created_at), cell(""), cell(""), cell(valueStateWords(stateOf.get(String(r.period_start)), soFar.has(String(r.period_start)))), cell((notes.get(Number(r.id)) ?? []).join(" | "))].join(sep));
    for (const c of condensed[m.id as number] ?? []) {
      const value = valueOfParts(m.aggregation as Aggregation, [partOfCondensed(c)], c.of);
      // Only finished periods are ever condensed (a Retention holds the others back), so a Condensed Value is final.
      if (value !== undefined) lines.push([cell(m.slug), cell(m.name), cell(c.into), cell(c.period), number(value), cell(m.unit), cell("condensed"), cell(c.condensedOn), cell(c.periodEnd), cell(c.held), cell(valueStateWords(null)), cell("")].join(sep));
    }
  }
  return lines;
}
