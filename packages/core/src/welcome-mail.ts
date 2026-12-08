// The Welcome Email (GLOSSARY: Welcome Email; ticket #2301): one short mail to a person who has just joined, and the
// scheduled job that sends it. Off unless the Installation Admin's switch (ZIFFR_WELCOME_MAIL) is on; meant for hosted
// Ziffr, since it links Ziffr's own guide and YouTube channel.
// Who: a sign-in made since the switch went on, an Owner, Admin or Member. Never the demo, a Practice Workspace, a
// Guest, a Contact or a Release List Recipient (the last two have no sign-in).
// Never twice: the person is recorded before the mail is sent, and the record's key lets one run through.
// Nothing a stranger could steer: fixed words, the Installation's own numbers and links. No name of a person or a
// Workspace, which others may have typed. It goes to the address the sign-in proved.
import { ziffrEmailHtml } from "./branded-email";
import { db } from "./db";
import { isAddress, mailEnabled, sendMail, smtpTransport, type MailTransport, type OutgoingMail } from "./mail";
import { neverRouted } from "./practice";
import { settingsInEffectFresh } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { neverLeft } from "./tips-send";
import { trialWelcome, type TrialWelcome } from "./trial-welcome";
import { personBlocked } from "./user-block";
import { welcomeMailSwitchedOn } from "./welcome-mail-switch";

const GUIDE = "https://docs.ziffr.net";
const YOUTUBE = "https://www.youtube.com/@Ziffr-app";

const counted = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The trial's terms as two short paragraphs, from the settings in effect. */
function trialTerms(t: TrialWelcome): string {
  const holds = `Your free trial lasts ${counted(t.days, "day")}. It has room for ${counted(t.metrics, "Metric")} and ${counted(t.people, "person", "people")}, `
    + `sends up to ${counted(t.messagesPerDay, "message")} a day, and a Release List can have ${counted(t.releaseRecipients, "Recipient")}.`;
  if (t.keeps) return `${holds}\n\nWhen it ends, your Workspace stays and nothing is deleted. Without a paid plan, its limits may then be smaller.`;
  const gone = t.graceDays > 0
    ? `When it ends, it closes. You then have ${counted(t.graceDays, "day")} to download your numbers before it is deleted with everything in it.`
    : "When it ends, it is deleted with everything in it.";
  return `${holds}\n\n${gone} Upgrade before then and everything is kept.`;
}

/** The Welcome Email to one address. `owns`: they have a Workspace of their own, else they joined a colleague's and get
 * the shorter one. `trial`: only for an Owner of a Trial Workspace. `site` is this Ziffr's address. */
export function welcomeMail(i: { to: string; site: string; owns: boolean; trial: TrialWelcome | null }): OutgoingMail {
  const site = i.site.replace(/\/+$/, "");
  const action = { url: `${site}/`, label: i.owns ? "Add your first number" : "Open Ziffr" };
  const more = [
    { url: GUIDE, label: "Read the user guide" },
    { url: YOUTUBE, label: "Watch Ziffr on YouTube", video: true },
    { url: `${site}/settings/deliveries`, label: "Your channels: choose how Ziffr reaches you" },
    { url: `${site}/settings/emails`, label: "Email preferences" },
  ];
  const about = i.owns
    ? "Ziffr keeps the record of your numbers. It asks people for each value when it is due, or takes it as it is sent in, so you can see, share and discuss your numbers over time."
    : "You are in. Ziffr keeps the record of your team's numbers: it asks for each value when it is due, and keeps it for those who may see it.";
  const next = i.owns
    ? "Your next step: add the first number you care about."
    : "Your next step: open Ziffr and see whether anything is waiting for you.";
  const words = [
    "Hi there,", about, ...(i.owns && i.trial ? [trialTerms(i.trial)] : []), next,
  ].join("\n\n");
  const subject = "Welcome to Ziffr";
  const html = ziffrEmailHtml({ heading: subject, text: words, action, more, preheader: next, sentBy: "Sent by Ziffr, once, because you joined." });
  return { to: i.to, subject, text: `${words}\n\nStart here: ${action.url}\n\n${more.map((m) => `${m.label}:\n<${m.url}>`).join("\n")}`, html, action };
}

/** How many one run sends, and how old a new sign-in may be: a scheduler that stood still sends no stale welcomes. */
const PER_RUN = 100;
const WITHIN_MS = 7 * 86_400_000;

type Due = { person_id: string; email: string; owns: boolean; trial: boolean };

/** Since when the switch has been on. Off (or no mail) forgets it, so people who join meanwhile never get one. */
async function onSince(on: boolean, now: Date): Promise<Date | null> {
  const table = () => db().from("welcome_mail_since");
  if (!on) {
    const { error } = await table().delete().eq("one", true);
    if (error) throw new Error("The Welcome Email's start could not be cleared.");
    return null;
  }
  const { error } = await table().upsert({ one: true, since: now.toISOString() }, { onConflict: "one", ignoreDuplicates: true });
  const { data, error: unread } = await table().select("since").eq("one", true).maybeSingle();
  if (error || unread || !data) throw new Error("The Welcome Email's start could not be read.");
  return new Date(data.since as string);
}

/** Sends the Welcome Emails that are due. For Ziffr's own scheduler: it acts for no person and answers counts only.
 * `only` narrows it to these people (tests). */
export async function welcomeMailJob(opts: { now?: Date; limit?: number; transport?: MailTransport; only?: string[] } = {}): Promise<{ sent: number; failed: number }> {
  const now = opts.now ?? new Date();
  const result = { sent: 0, failed: 0 };
  const settings = await settingsInEffectFresh();
  const since = await onSince(welcomeMailSwitchedOn(settings) && mailEnabled(settings), now);
  if (!since) return result;
  const after = new Date(Math.max(since.getTime(), now.getTime() - WITHIN_MS));
  const { data, error } = await db().rpc("welcome_mail_due", { p_after: after.toISOString(), p_demo: DEMO_WORKSPACE_ID, p_limit: opts.limit ?? PER_RUN, p_only: opts.only ?? null });
  if (error) throw new Error("The people waiting for a Welcome Email could not be read.");
  for (const who of (data ?? []) as Due[]) {
    try {
      const trial = who.trial ? await trialWelcome() : null;
      // Terms that cannot be read now are not left out: the next run tries again.
      if (who.trial && !trial) continue;
      const blocked = await personBlocked(who.person_id);
      // Recorded first. Someone who may not be mailed is recorded too, so they do not hold a place in every run.
      const { data: mine, error: unclaimed } = await db().from("welcome_mails")
        .upsert({ person_id: who.person_id, claimed_at: now.toISOString() }, { onConflict: "person_id", ignoreDuplicates: true }).select("person_id");
      if (unclaimed) throw new Error("unclaimed");
      if (!mine?.length || blocked || !isAddress(who.email) || neverRouted(who.email)) continue;
      try {
        await sendMail(welcomeMail({ to: who.email, site: String(settings.ZIFFR_SITE_URL), owns: who.owns, trial }), null, opts.transport ?? smtpTransport);
        result.sent++;
      } catch (e) {
        result.failed++;
        // The mail server was never reached: not used up, and the others would fare no better.
        if (neverLeft(e)) {
          await db().from("welcome_mails").delete().eq("person_id", who.person_id);
          break;
        }
      }
    } catch {
      result.failed++;
    }
  }
  if (result.failed) console.error(`Welcome emails: ${result.failed} could not be sent.`);
  return result;
}
