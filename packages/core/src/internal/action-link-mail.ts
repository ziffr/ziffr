// The Action link in a Question's or an Approval's email (GLOSSARY: Action link, Delivery; spec 0085, #1845 part 2). Internal
// to the core: it checks no Actor, so only the email sender that has read and claimed the queued Delivery calls it. The
// link is made as the email leaves and is never kept with the Delivery: the stored body, which the Outbox shows to people
// other than the recipient, holds only the sign-in link, so the code (a bearer credential, kept nowhere but as a hash)
// exists in the one message that goes to the one person. Email only: Slack, Teams, Telegram and WhatsApp carry none.
import { db } from "../db";

/** The Delivery kinds that ask a person to answer or approve something: the first ask and its reminders. */
const ASKS = ["question", "task", "reminder"];

/** The words before the link, by what it does; the email's button reads them (mail-links.ts). */
const ACTION_LINK_WORDS = { question: "Answer without signing in", approval: "Decide without signing in" } as const;

/** A Delivery's words with a last line that opens the Action link, when the recipient is the one the open Question or
 * Approval waits for and `makeActionLink` allows one (not for an Unusual Value, a Self-check, a Checklist Item or an
 * escalation, a Guest, Blocked or Away person, one who said "This wasn't me", a Workspace that does not allow links, the
 * demo or a Practice Workspace). The sign-in link stays above it. A reminder makes a fresh link and ends the earlier
 * unused one. Anything else, and any failure, comes back as the words were: the message goes out with the sign-in link. */
export async function withActionLink(body: string, d: { workspace_id: string; recipient_id: string; kind: string; action_id?: number | null }, site: string): Promise<string> {
  if (!ASKS.includes(d.kind) || !d.action_id) return body;
  try {
    const { data: a } = await db().from("actions").select("assignee_id, purpose, status").eq("id", d.action_id).eq("workspace_id", d.workspace_id).maybeSingle();
    // Only to the person it waits for: not to a Stand-in, not to the asker.
    if (!a || a.status !== "open" || a.assignee_id !== d.recipient_id) return body;
    const { makeActionLink } = await import("../action-links");
    const made = await makeActionLink(d.workspace_id, Number(d.action_id), null);
    if (!made) return body;
    return `${body.trimEnd()}\n\n${a.purpose === "approval" ? ACTION_LINK_WORDS.approval : ACTION_LINK_WORDS.question}: ${site.replace(/\/+$/, "")}${made.path}`;
  } catch (e) {
    // The ask goes either way, with the sign-in link. The error's own words could hold the code's row: only its kind is told.
    console.error("An Action link could not be made for an email:", e instanceof Error ? e.name : "unknown");
    return body;
  }
}
