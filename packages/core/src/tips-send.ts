// Sending Tips (GLOSSARY: Tip; spec 0091): the mail and the scheduled job. A Tip belongs to no Workspace, so it is not a
// Delivery and waits in no queue: the job chooses, records and hands it to the mail server in one go.
// Consent: nothing unless the Installation Admin's switch is on, and only to a person whose Tips are still on at the
// moment it is recorded (claim_tip): their own yes, or the default for people who try Ziffr (start_default_tips). The mail goes to the very person nextTip chose it for.
// Never twice: the Tip is recorded before it is sent, under a lock on the person's choice, so runs at once send one.
// Nothing private: fixed words, the person's own name and links to screens that ask for sign-in. No Metric, value,
// Workspace or other person, no open pixel and no click redirect. A Tip's second link is a public page, linked and never
// loaded.
import { ziffrEmailHtml } from "./branded-email";
import { db } from "./db";
import { headerSafe, isAddress, mailEnabled, sendMail, smtpTransport, type MailTransport, type OutgoingMail } from "./mail";
import { unlinked } from "./mail-links";
import { neverRouted } from "./practice";
import { settingsInEffectFresh, type Settings } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { nextTip, tipsOn } from "./tips";
import { tipsByDefaultForTrials, tipsSwitchedOn, type Tip } from "./tips-list";
import { signTipsStopToken, tipsStopAvailable } from "./tips-stop";

/** A Tip as an email to one person: their name, the Tip's fixed words, its button and their own stop link. `site` is
 * this Ziffr's address; a picture is a file this Ziffr serves, so the mail loads nothing from anyone else. `byDefault`: Tips
 * are on because they tried Ziffr, so the mail does not claim they said yes. */
export function tipMail(i: { tip: Tip; to: string; name: string | null; site: string; stopToken: string; byDefault?: boolean }): OutgoingMail {
  const site = i.site.replace(/\/+$/, "");
  // Only people with a sign-in get Tips, and their names are stored as written (only Contacts' are sealed).
  const name = i.name ? unlinked(headerSafe(i.name)) : "";
  const action = { url: `${site}${i.tip.path}`, label: i.tip.button };
  const more = [...(i.tip.film ? [{ url: i.tip.film, label: "Watch the video on YouTube", video: true }] : []), ...(i.tip.more ? [i.tip.more] : [])];
  const stop = `${site}/api/unsubscribe/tips/${i.stopToken}`;
  const words = `${name ? `Hi ${name},` : "Hi,"}\n\n${i.tip.text}\n\nHave a look: ${action.url}`;
  const closing = "Stopping tips changes nothing else: you are still asked for your numbers as before.";
  const html = ziffrEmailHtml({
    heading: i.tip.heading, text: `${words}\n\n${closing}`, action, preheader: i.tip.text.slice(0, 120),
    ...(i.tip.picture ? { picture: { src: `${site}${i.tip.picture.path}`, alt: i.tip.picture.alt } } : {}),
    more,
    stop: { label: "To get no more tips", link: "Stop these tips", url: stop },
    preferences: `${site}/settings/emails`,
    sentBy: i.byDefault ? "Sent by Ziffr, because tips are on for people who try Ziffr. You can stop them at any time." : "Sent by Ziffr, because you said yes to tips.",
  });
  const link = more.map((m) => `\n\n${m.label}: ${m.url}`).join("");
  return { to: i.to, subject: i.tip.heading, text: `${words}${link}\n\n${closing}\n\n--\nTo get no more tips: ${stop}\nEmail preferences:\n<${site}/settings/emails>`, html, action, unsubscribe: stop };
}

/** The sender of Tips: ZIFFR_TIPS_MAIL_FROM where it is one plain address (with a name if given), else null for the
 * usual sender. */
export function tipsSender(settings: Settings): string | null {
  const raw = settings.ZIFFR_TIPS_MAIL_FROM?.trim() ?? "";
  return isAddress(raw.match(/<([^>]+)>\s*$/)?.[1] ?? raw) ? raw : null;
}

/** Failures (also asked by the Welcome Email) that happen before a mail server can have taken a message: the connection or the sign-in to it. A time-out
 * or a dropped connection is not among them, since the message may be on its way. */
export const neverLeft = (e: unknown) => {
  const { code, syscall } = (e ?? {}) as { code?: string; syscall?: string };
  return ["EAUTH", "EDNS", "EPRIVATEHOST", "EBADADDRESS"].includes(code ?? "") || syscall === "connect" || syscall === "getaddrinfo";
};

/** How many people one run looks at, and how long before it looks at the same person again. */
const PER_RUN = 100;
const LOOK_AGAIN_MS = 6 * 3_600_000;
const DAY_MS = 86_400_000;

/** Sends the Tips that are due, at most one to a person. For Ziffr's own scheduler: it acts for no person and answers
 * counts only. `only` narrows it to these people (tests). */
export async function tipsJob(opts: { now?: Date; limit?: number; transport?: MailTransport; only?: string[] } = {}): Promise<{ sent: number; failed: number }> {
  const now = opts.now ?? new Date();
  const result = { sent: 0, failed: 0 };
  const settings = await settingsInEffectFresh();
  // Without working mail or a key for the stop link nothing is chosen, so no Tip is used up unsent.
  if (!tipsSwitchedOn(settings) || !mailEnabled(settings) || !tipsStopAvailable()) return result;
  if (tipsByDefaultForTrials(settings)) {
    const { error: unstarted } = await db().rpc("start_default_tips", { p_demo: DEMO_WORKSPACE_ID, p_now: now.toISOString(), p_only: opts.only ?? null });
    if (unstarted) console.error("Tips: the default for trials could not be recorded.");
  }
  let query = db().from("tip_choices").select("person_id").eq("wants", true)
    .lte("chosen_at", new Date(now.getTime() - DAY_MS).toISOString()).lte("looked_at", new Date(now.getTime() - LOOK_AGAIN_MS).toISOString());
  if (opts.only) query = query.in("person_id", opts.only);
  const { data: waiting, error } = await query.order("looked_at").order("person_id").limit(opts.limit ?? PER_RUN);
  if (error) throw new Error("The people waiting for a Tip could not be read.");
  for (const { person_id: personId } of (waiting ?? []) as { person_id: string }[]) {
    try {
      // Read before choosing: claim_tip refuses if either changed since.
      const { data: choice, error: noChoice } = await db().from("tip_choices").update({ looked_at: now.toISOString() }).eq("person_id", personId).eq("wants", true).select("chosen_at, chosen_where").maybeSingle();
      const { count, error: noCount } = await db().from("tips_sent").select("tip", { count: "exact", head: true }).eq("person_id", personId);
      if (noChoice || noCount || count === null) throw new Error("unread");
      if (!choice) continue;
      const tip = await nextTip(personId, { now });
      if (!tip) continue;
      const { data: who } = await db().from("profiles").select("name, email").eq("id", personId).maybeSingle();
      const to = who?.email as string | null;
      const stopToken = signTipsStopToken(personId);
      if (!isAddress(to) || neverRouted(to) || !stopToken) continue;
      // Switched off while this run was going: stop here.
      if (!(await tipsOn())) break;
      const mail = tipMail({ tip, to, name: (who?.name as string | null) ?? null, site: String(settings.ZIFFR_SITE_URL), stopToken, byDefault: choice.chosen_where === "trial_default" });
      const from = tipsSender(settings);
      const { data: mine, error: unclaimed } = await db().rpc("claim_tip", { p_person: personId, p_tip: tip.id, p_chosen_at: choice.chosen_at, p_sent_before: count, p_now: now.toISOString() });
      if (unclaimed) throw new Error("unclaimed");
      if (mine !== true) continue;
      try {
        await sendMail({ ...mail, ...(from ? { from } : {}) }, null, opts.transport ?? smtpTransport);
        result.sent++;
      } catch (e) {
        result.failed++;
        // The mail server was never reached: the Tip is not used up, and the others would fare no better.
        if (neverLeft(e)) {
          await db().from("tips_sent").delete().eq("person_id", personId).eq("tip", tip.id);
          break;
        }
      }
    } catch {
      // One person's records that cannot be read hold up nobody else's.
      result.failed++;
    }
  }
  if (result.failed) console.error(`Tips: ${result.failed} could not be sent.`);
  return result;
}
