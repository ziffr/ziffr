// "Email me these steps": the steps of an Automation Template, sent once per press to the signed-in person's own address
// (GLOSSARY: Automation Template, Feed, Feed Key; spec 0043). The steps are the ones on the screen (template-steps.ts);
// the mail carries this Ziffr's address, the Feed's name and the Metrics' slugs and NEVER a Feed Key or any secret: it
// says where the key is made. Security: only an Owner or Admin who may manage Feeds asks (as for the download itself);
// the address comes from the person's own profile, never from the browser; at most TEMPLATE_STEPS_MAILS_PER_HOUR a
// person an hour, counted from the audit events below; the normal mail path applies, so a Practice Workspace sends no
// email (assertMayLeave) and a Mail Block holds it back.
import { db } from "./db";
import { auditOrRefuse } from "./audit-log";
import { Refused, type Actor } from "./actor";
import { ziffrEmailHtml } from "./branded-email";
import { assertManagesFeeds, liveFeed } from "./feeds";
import { checkedMetrics, assertSiteAddress, feedCredentialName } from "./feed-template-download";
import { headerSafe, mailOn, sendMail, type MailTransport } from "./mail";
import { unlinked } from "./mail-links";
import { feedCheckLink, plain } from "./template-steps";
import { downloadFileName, nextStepsFor, stepsKey } from "./template-steps-data";

/** How many times an hour one person may have these steps mailed. */
export const TEMPLATE_STEPS_MAILS_PER_HOUR = 3;

/** What the mail is for: the tool and template, the Metrics (by id) and the Feed (by id) the person downloaded for. */
export type TemplateStepsMailInput = { tool: "n8n" | "make" | "zapier"; template: string; metrics: number[]; feedId: string; /** The downloaded file already holds its key (never the key itself). */ keyInFile?: boolean };

/** The person asked for these steps too often. */
export class TemplateStepsMailLimit extends Refused {
  constructor() {
    super(`You can email these steps ${TEMPLATE_STEPS_MAILS_PER_HOUR} times an hour. Please try again a little later, or copy them from the screen.`);
  }
}

/** Sends the steps of a template to the acting person's own address; returns nothing a browser needs. */
export async function mailTemplateSteps(actor: Actor, siteUrl: string, input: TemplateStepsMailInput, transport?: MailTransport): Promise<void> {
  assertManagesFeeds(actor);
  assertSiteAddress(siteUrl);
  if (input.tool !== "n8n" && input.tool !== "make" && input.tool !== "zapier") throw new Error("Pick a tool.");
  const feed = await liveFeed(actor.workspaceId, String(input.feedId));
  const metrics = await checkedMetrics(actor, input.metrics);
  const feedName = unlinked(headerSafe(feed.name)).replace(/[“”"«»„]/g, "'").slice(0, 80);
  // The credential name is made from the Feed's name alone and the check link from this Installation's own address and the Feed's id as the database has it (liveFeed found it in the acting person's Workspace): neither holds a key or text from the browser.
  const next = nextStepsFor(input.tool, String(input.template), { address: siteUrl, feed: feedName, slugs: metrics.map((m) => m.slug), file: downloadFileName(input.tool, String(input.template)), credential: unlinked(feedCredentialName(feedName)), checkLink: feedCheckLink(siteUrl, feed.person_id), keyInFile: input.keyInFile === true && input.tool !== "zapier" });
  if (!next) throw new Error("This template has no steps.");
  if (!(await mailOn())) throw new Refused("Email is not set up on this Ziffr, so these steps cannot be sent. Copy them from the screen instead.");
  const { data: me } = await db().from("profiles").select("email").eq("id", actor.personId).maybeSingle();
  const to = (me?.email as string | null) || "";
  if (!to) throw new Refused("There is no email address on your profile.");
  // The limit is per person (not per Workspace), so being in several Workspaces gives no more mails. Two presses at the very same
  // moment may both pass the count: accepted, because the mail only ever goes to the person's own address.
  // Counted, then the audit event that is the slot is written BEFORE the send (a count that cannot be read refuses, it
  // never lets the mail through); a press that then fails to send still uses its slot, which is the safe side.
  const { count, error: countError } = await db().from("audit_events").select("id", { count: "exact", head: true }).eq("actor_id", actor.personId).eq("kind", "feed.template_steps_mailed").gte("at", new Date(Date.now() - 3_600_000).toISOString());
  if (countError || count === null) throw new Refused("These steps cannot be emailed just now. Please try again a little later, or copy them from the screen.");
  if (count >= TEMPLATE_STEPS_MAILS_PER_HOUR) throw new TemplateStepsMailLimit();

  const base = siteUrl.replace(/\/+$/, "");
  const button = { label: input.keyInFile === true && input.tool !== "zapier" ? "Open the Feeds" : "Make the Feed Key", url: `${base}/connectors/coming-in/feeds?feed=${encodeURIComponent(feed.person_id)}` };
  const numbered = next.steps.map((s, i) => `${i + 1}. ${plain(s.text)}`).join("\n");
  const watch = next.watch.map((w) => `- ${plain(w)}`).join("\n");
  const paragraphs = [
    "Here are the steps you asked for, to get your numbers from your tool into Ziffr.",
    numbered,
    ...(next.tried ? [next.tried] : []),
    "On the first run, watch for:\n" + watch,
    input.keyInFile === true && input.tool !== "zapier" ? "Your Feed Key is not in this email. It is in the file you downloaded, so do not share that file." : "Your Feed Key is not in this email, so that nobody else can use it. Make a new one with the button below and paste it into your tool.",
  ];
  const text = [...paragraphs, `<${button.url}>`].join("\n\n");
  await auditOrRefuse(actor, { kind: "feed.template_steps_mailed", object: { type: "feed", id: feed.person_id, name: feed.name }, details: { template: stepsKey(input.tool, String(input.template)), tool: input.tool, metrics: metrics.length } });
  await sendMail({ to, subject: "Your Ziffr steps for connecting your tool", text, html: ziffrEmailHtml({ text, action: button, preheader: paragraphs[0], sentBy: "Sent by Ziffr because you asked for these steps." }), action: button }, actor.workspaceId, transport);
}
