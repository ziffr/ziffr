// Setup Reminders (GLOSSARY: Setup Reminder, Setup Guide; owner request 2026-12-21): nudges for the Setup Guide's steps a
// person has left, which stop when the steps are done or the person says "Don't remind me".
// In the app: a line on Home and a toast, from day 2 after the sign-in, at most three times in all, never in a visit
// that also asks "do you like Ziffr" (the layout and Home hold the reminder back while that prompt is due).
// By email: one after 2 days and one after 7, sent by the scheduled job (it rides on the deliveries job), never to a
// Guest, a Contact, a made-up person or the demo. Each person's state is one row (`onboarding_reminders`): the count
// is stored, the ticks never are (setup-steps.ts). The email is recorded before it is sent, so nothing goes twice.
// Nothing a stranger could steer: fixed words and the Installation's own links. No name of a person or a Workspace.
import type { Actor } from "./actor";
import { ziffrEmailHtml } from "./branded-email";
import { db } from "./db";
import { isAddress, mailEnabled, sendMail, smtpTransport, type MailTransport, type OutgoingMail } from "./mail";
import { neverRouted } from "./practice";
import { settingsInEffectFresh } from "./settings-in-effect";
import { setupGuide } from "./setup-guide";
import type { SetupStepId } from "./setup-steps";
import { DEMO_WORKSPACE_ID } from "./team";
import { neverLeft } from "./tips-send";
import { personBlocked, personBlockedIn } from "./user-block";
import { unsubscribeSigner } from "./unsubscribe-token";
import { welcomeMailSwitchedOn } from "./welcome-mail-switch";

const DAY = 86_400_000;
/** The app reminds from this many days after the sign-in. */
export const REMIND_FROM_DAYS = 2;
/** And at most this many times in all. */
export const REMIND_AT_MOST = 3;
/** A new reminder comes at least this long after the last; within the shorter window it still counts as the same visit. */
const NEW_AFTER_MS = 20 * 3_600_000;
const SAME_VISIT_MS = 30 * 60_000;

/** The steps in plain words, for the line, the toast and the emails. */
export const STEP_WORDS: Record<SetupStepId, string> = {
  numbers: "add your first numbers",
  about: "tell us what you do",
  ways: "choose how you get asked for numbers",
  chat: "connect a chat app",
};

/** What the stored state and the clock say about showing a reminder in the app: nothing, a new one, or the one already
 * shown a moment ago (the Home line stays while the person moves about). Pure. */
export function reminderMoment(i: { signedUp: Date; since: Date; now: Date; off: boolean; shown: number; lastShown: Date | null }): "none" | "new" | "same" {
  if (i.off || i.signedUp < i.since) return "none";
  const sinceLast = i.lastShown ? i.now.getTime() - i.lastShown.getTime() : Infinity;
  if (i.shown > 0 && i.shown <= REMIND_AT_MOST && sinceLast >= 0 && sinceLast < SAME_VISIT_MS) return "same";
  if (i.now.getTime() - i.signedUp.getTime() < REMIND_FROM_DAYS * DAY) return "none";
  return i.shown < REMIND_AT_MOST && sinceLast >= NEW_AFTER_MS ? "new" : "none";
}

type Row = { off_at: string | null; shown: number; last_shown_at: string | null; emails: number };

async function stateOf(personId: string): Promise<Row | null> {
  const { data, error } = await db().from("onboarding_reminders").select("off_at, shown, last_shown_at, emails").eq("person_id", personId).maybeSingle();
  if (error) throw new Error("The reminders could not be read.");
  return data as Row | null;
}

async function reminderStart(): Promise<Date | null> {
  const { data, error } = await db().from("onboarding_reminders_since").select("since").eq("one", true).maybeSingle();
  if (error) throw new Error("The reminders could not be read.");
  return data ? new Date(data.since as string) : null;
}

async function signedUpAt(personId: string): Promise<Date | null> {
  const { data, error } = await db().rpc("onboarding_signed_up_at", { p_person: personId });
  if (error) throw new Error("The reminders could not be read.");
  return data ? new Date(data as string) : null;
}

/** The steps the actor has left (not ticked, not skipped), or null when they have no Setup Guide or nothing is left. */
async function stepsLeft(actor: Actor): Promise<SetupStepId[] | null> {
  const guide = await setupGuide(actor);
  if (!guide || guide.finished) return null;
  return guide.steps.filter((s) => !s.done).map((s) => s.id);
}

/** What the app shows the actor now: how many steps are left and the next one. `isNew` is true for a reminder not yet
 * counted (the toast counts it by `noteReminderShown`). Null when nothing is due: before day 2, at the limit, after "Don't
 * remind me", for a Guest, a Contact, the demo, an access key and anyone who signed up before reminders began. */
export type SetupReminder = { left: number; next: SetupStepId; isNew: boolean };

/** The reminder for the actor, or null. Only the actor's own state is read. */
export async function setupReminderFor(actor: Actor, now = new Date()): Promise<SetupReminder | null> {
  if (actor.key || actor.workspaceId === DEMO_WORKSPACE_ID || actor.role === "guest") return null;
  const [state, since, signedUp] = await Promise.all([stateOf(actor.personId), reminderStart(), signedUpAt(actor.personId)]);
  if (!since || !signedUp) return null;
  const moment = reminderMoment({ signedUp, since, now, off: Boolean(state?.off_at), shown: state?.shown ?? 0, lastShown: state?.last_shown_at ? new Date(state.last_shown_at) : null });
  if (moment === "none") return null;
  const left = await stepsLeft(actor);
  if (!left?.length) return null;
  return { left: left.length, next: left[0]!, isNew: moment === "new" };
}

/** Counts one showing of the reminder for the actor, once per visit: only when a new one is due. True when it counted. */
export async function noteReminderShown(actor: Actor, now = new Date()): Promise<boolean> {
  const r = await setupReminderFor(actor, now);
  if (!r?.isNew) return false;
  const state = await stateOf(actor.personId);
  const shown = state?.shown ?? 0;
  const { error } = await db().from("onboarding_reminders").upsert({ person_id: actor.personId }, { onConflict: "person_id", ignoreDuplicates: true });
  if (error) throw new Error("The reminder could not be saved.");
  // Compared with the count read, so two tabs opened at once count once.
  const { data, error: failed } = await db().from("onboarding_reminders").update({ shown: shown + 1, last_shown_at: now.toISOString() })
    .eq("person_id", actor.personId).eq("shown", shown).is("off_at", null).select("person_id");
  if (failed) throw new Error("The reminder could not be saved.");
  return Boolean(data?.length);
}

/** "Don't remind me": stops every reminder for the actor, the ones in the app and the emails. Their own choice only. */
export async function stopSetupReminders(actor: Actor, now = new Date()): Promise<void> {
  if (actor.key || actor.workspaceId === DEMO_WORKSPACE_ID) return;
  await stopFor(actor.personId, now);
}

async function stopFor(personId: string, now: Date): Promise<boolean> {
  // An erased person has nothing to stop: no row is made for them.
  const { data: who, error: unread } = await db().from("profiles").select("id").eq("id", personId).is("erased_at", null).maybeSingle();
  if (unread) throw new Error("The reminders could not be stopped.");
  if (!who) return false;
  const { error } = await db().from("onboarding_reminders").upsert({ person_id: personId, off_at: now.toISOString() }, { onConflict: "person_id" });
  if (error) throw new Error("The reminders could not be stopped.");
  return true;
}

// The stop link of the emails: one click, no sign-in (RFC 8058). The token is untrusted: signed for one person and this
// one use, checked in shape and signature before anything is looked up. It can only ever switch reminders off.
const signer = unsubscribeSigner("ziffr/setup-reminders-stop/v1", /^[\x21-\x7e]{1,128}$/, 128);

/** Whether a stop link can be signed here at all; where it cannot, no reminder email is sent. */
export const setupReminderStopAvailable = signer.available;
/** The token of a person's stop link, or null when this Installation has no key to sign with. */
export const signSetupReminderStop = signer.sign;
/** Whether the link's token is one Ziffr signed (for the page that asks first). */
export const setupReminderStopTokenValid = (token: unknown): boolean => signer.verify(token) !== null;

/** Stops the reminders of the person the token names. False for any token Ziffr did not sign. */
export async function stopSetupRemindersByToken(token: unknown, now = new Date()): Promise<boolean> {
  const personId = signer.verify(token);
  if (personId === null) return false;
  return stopFor(personId, now);
}

/** The reminder email to one address: number 1 after two days, number 2 after seven. `left` names the steps still open. */
export function setupReminderMail(i: { to: string; site: string; number: 1 | 2; left: SetupStepId[]; stopToken: string }): OutgoingMail {
  const site = i.site.replace(/\/+$/, "");
  const stop = `${site}/api/unsubscribe/setup-reminders/${i.stopToken}`;
  const action = { url: `${site}/setup`, label: "Finish setting up" };
  const list = i.left.map((id) => `- ${STEP_WORDS[id][0]!.toUpperCase()}${STEP_WORDS[id].slice(1)}`).join("\n");
  const intro = i.number === 1
    ? "You joined Ziffr a couple of days ago. A few short steps are still open. They take about a minute each, and you can skip any of them."
    : "It has been a week since you joined Ziffr. Setting up takes just a few minutes, and then Ziffr can reach you where you already are.";
  const subject = i.number === 1 ? "A few steps left to set up Ziffr" : "Still want to finish setting up Ziffr?";
  const words = `Hi there,\n\n${intro}\n\nWhat is left:\n${list}\n\nYou can pick up right where you stopped.`;
  const closing = "Stopping these reminders changes nothing else: you are still asked for your numbers as before.";
  const html = ziffrEmailHtml({
    heading: subject, text: `${words}\n\n${closing}`, action, preheader: intro.slice(0, 120),
    stop: { label: "To get no more of these reminders", link: "Stop these reminders", url: stop },
    sentBy: "Sent by Ziffr, because some steps to set up your account are still open.",
  });
  return { to: i.to, subject, text: `${words}\n\nFinish setting up: ${action.url}\n\n${closing}\n\n--\nTo get no more of these reminders, open this link: ${stop}`, html, action, unsubscribe: stop };
}

const PER_RUN = 100;
type Due = { person_id: string; email: string; workspace_id: string; role: "owner" | "admin" | "member"; mail_number: 1 | 2 };

/** Sends the reminder emails that are due. For Ziffr's own scheduler: it acts for no person and answers counts only.
 * Off unless the Installation sends the Welcome Email (ZIFFR_WELCOME_MAIL, meant for hosted Ziffr) and has working mail and
 * a key to sign the stop link. `only` narrows it to these people (tests). */
export async function setupReminderMailJob(opts: { now?: Date; limit?: number; transport?: MailTransport; only?: string[] } = {}): Promise<{ sent: number; failed: number }> {
  const now = opts.now ?? new Date();
  const result = { sent: 0, failed: 0 };
  const settings = await settingsInEffectFresh();
  if (!welcomeMailSwitchedOn(settings) || !mailEnabled(settings) || !setupReminderStopAvailable()) return result;
  const { data, error } = await db().rpc("onboarding_mail_due", { p_now: now.toISOString(), p_demo: DEMO_WORKSPACE_ID, p_limit: opts.limit ?? PER_RUN, p_only: opts.only ?? null });
  if (error) throw new Error("The people waiting for a reminder email could not be read.");
  const table = () => db().from("onboarding_reminders");
  for (const who of (data ?? []) as Due[]) {
    try {
      // The steps are worked out for the person as in the app. Done: no mail now and none later (the count says two).
      const left = await stepsLeft({ personId: who.person_id, workspaceId: who.workspace_id, role: who.role });
      const done = !left?.length;
      // Recorded first, by comparing the count read: calls at once cannot both win.
      const { error: unmade } = await table().upsert({ person_id: who.person_id }, { onConflict: "person_id", ignoreDuplicates: true });
      if (unmade) throw new Error("unclaimed");
      const { data: mine, error: unclaimed } = await table().update({ emails: done ? 2 : who.mail_number, last_email_at: now.toISOString() })
        .eq("person_id", who.person_id).eq("emails", who.mail_number - 1).is("off_at", null).select("person_id");
      if (unclaimed) throw new Error("unclaimed");
      const blocked = (await personBlocked(who.person_id)) || (await personBlockedIn(who.person_id, who.workspace_id));
      const token = signSetupReminderStop(who.person_id);
      if (done || !mine?.length || blocked || !token || !isAddress(who.email) || neverRouted(who.email)) continue;
      try {
        await sendMail(setupReminderMail({ to: who.email, site: String(settings.ZIFFR_SITE_URL), number: who.mail_number, left: left!, stopToken: token }), null, opts.transport ?? smtpTransport);
        result.sent++;
      } catch (e) {
        result.failed++;
        // The mail server was never reached: not used up, and the others would fare no better.
        if (neverLeft(e)) {
          await table().update({ emails: who.mail_number - 1 }).eq("person_id", who.person_id).eq("emails", who.mail_number);
          break;
        }
      }
    } catch {
      result.failed++;
    }
  }
  if (result.failed) console.error(`Setup reminder emails: ${result.failed} could not be sent.`);
  return result;
}
