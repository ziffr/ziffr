// Taking an email sent to a person's own Quick add address (spec 0077, part 2; GLOSSARY: Quick add, Quick add address,
// Held Reply). inbound-email.ts reads the webhook's message and counts it against its limits; here it is decided
// whether its words reach Quick add.
// Security: two proofs are needed, the secret address and a From that is the person's address on file for which the
// receiving provider vouched; without that vouching the words wait as a Held Reply. The secret alone records nothing, and
// a forged message, an automatic one and one not sent to the address alone are answered by nothing. What Ziffr writes about
// a value goes to the address on file, never to the address a message came from, with no reply address. The one exception:
// a new message the provider vouched for from another address, written to the Quick add address alone, is told, in words
// that name nothing, that nothing was recorded (reply-notices.ts), unless it asks for no automatic answer; the person is
// told too. Neither where the person has left or is blocked. A mail is taken once and only while it is new.
import { createHash } from "node:crypto";
import type { Actor, WorkspaceRoleName } from "./actor";
import { takeCaptureTurn } from "./capture-limit";
import { db } from "./db";
import { holdCapture } from "./held-replies";
import type { InboundEmail, InboundOutcome } from "./inbound-email";
import { addressIn, brandedParts, mailOn, sendMail, type MailTransport } from "./mail";
import { captureSecretHash, wordsOf, type UnaskedMail } from "./mail-capture-read";
import { takeCapture } from "./mail-capture-take";
import { isPracticeOrShowcase } from "./practice";
import { noticeWrongCaptureSender } from "./reply-notices";
import { openNames } from "./sealed-columns";
import type { SubmissionEffects } from "./submissions";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialEnded } from "./trials";
import { personBlockedIn } from "./user-block";
import { answerReadingOf, quickAddOf } from "./workspace-settings";

/** How long a taken mail is remembered: far past the hours in which it could be taken. */
const REMEMBERED_DAYS = 7;

/** Takes a message sent to a Quick add address. The caller has counted it against the sender's and the
 * Installation's limits on mail looked at; `claim` counts it against a further limit. */
export async function takeUnaskedEmail(
  mail: UnaskedMail, email: Pick<InboundEmail, "from" | "verified" | "failed">,
  effects: { submission?: SubmissionEffects; transport?: MailTransport }, claim: { total: () => Promise<boolean>; sayLimited: (addressId: number) => Promise<boolean>; any: (what: string, limit: number) => Promise<boolean> },
): Promise<InboundOutcome> {
  if (mail.automatic) return "automatic";
  if (!mail.addressed) return "unknown_token";
  const { data: row, error } = await db().from("capture_addresses").select("id, workspace_id, person_id").eq("secret_hash", captureSecretHash(mail.secret)).maybeSingle();
  if (error) throw new Error("The address could not be read.");
  if (!row) return "unknown_token";
  const id = row.id as number, workspaceId = row.workspace_id as string, personId = row.person_id as string;
  if (workspaceId === DEMO_WORKSPACE_ID || (await isPracticeOrShowcase(workspaceId))) return "unknown_token";
  if (await trialEnded(workspaceId)) return "expired";
  const address = await addressIn(workspaceId, personId);
  if (!address || !email.from || email.from !== address.toLowerCase()) {
    // Only a new message, and only while the person could have sent it from their own address.
    if (address && mail.fresh && (await quickAddOf(workspaceId)) && !(await personBlockedIn(personId, workspaceId).catch(() => true))) {
      const { data: member } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
      if (member) await noticeWrongCaptureSender({ id, workspaceId, personId, address }, { ...email, answerable: mail.answerable }, claim.any, effects.transport);
    }
    return "wrong_sender";
  }
  // The provider says the message is forged: nothing happens and nobody is told.
  if (!email.verified && email.failed) return "unverified";
  const membership = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  if (membership.error) throw new Error("The membership could not be read.");
  if (!membership.data || (await personBlockedIn(personId, workspaceId))) return "refused";
  // Where no answer may go, nothing is taken: its sender could not know of it.
  if (!(await mailOn())) return "refused";
  // An old or undated message may be one sent again by somebody who kept it.
  if (!mail.fresh || !mail.marks) return "expired";
  if (await takenBefore(workspaceId, id, mail.marks, email.verified === true)) return "duplicate";
  if (!(await claim.total())) return "limited";

  const actor: Actor = { personId, workspaceId, role: membership.data.role as WorkspaceRoleName };
  const words = wordsOf(mail.text, (await answerReadingOf(workspaceId)).languages, await nameOf(workspaceId, personId));

  if (!email.verified) {
    // Only what could be a value is worth a confirmation: anything else is dropped, so a forger fills no inbox with it.
    if (mail.forwarded || !/\p{N}/u.test(words) || !(await quickAddOf(workspaceId))) return "unverified";
    return holdCapture({ id, workspaceId, personId }, words, address);
  }

  const say = async (subject: string, text: string, link?: string) => {
    const action = link ? { label: "Open the Metric", url: link } : undefined;
    try {
      // To the address on file, with no reply address.
      await sendMail({ to: address, subject, text, action, ...(await brandedParts(workspaceId, { text, action })) }, workspaceId, effects.transport);
    } catch {
      // What was taken is taken; a lost answer fails nothing.
    }
  };
  const nothing = "Ziffr recorded nothing";
  if (!(await takeCaptureTurn(actor, "mail"))) {
    if (await claim.sayLimited(id)) await say(nothing, "Nothing was recorded: that was a lot at once. Try again later.");
    return "limited";
  }
  if (!(await quickAddOf(workspaceId))) {
    await say(nothing, "Nothing was recorded: sending a value without being asked is switched off. Reply to a request instead.");
    return "refused";
  }
  if (mail.forwarded) {
    await say(nothing, "Nothing was recorded: this looks like a forwarded email. Write the value in a new email to your Ziffr address.");
    return "refused";
  }
  if (!words) {
    await say(nothing, "Nothing was recorded: Ziffr found no words in your email. Write the value in the text of the email, not in the subject.");
    return "empty";
  }
  try {
    const result = await takeCapture(actor, words, address, effects.submission);
    await say(result.went ? "Ziffr took your value" : nothing, result.text, result.link);
    return result.went ? "recorded" : "refused";
  } catch (failure) {
    console.error("Email capture:", failure instanceof Error ? failure.message : failure);
    await say("Something went wrong", "Something went wrong. Check in Ziffr whether the value is in before you send it again.");
    return "refused";
  }
}

/** Notes the mail as taken, in one statement, and says whether it was taken before. */
async function takenBefore(workspaceId: string, addressId: number, marks: string[], vouched: boolean): Promise<boolean> {
  await db().from("capture_mails").delete().eq("address_id", addressId).lt("at", new Date(Date.now() - REMEMBERED_DAYS * 86_400_000).toISOString());
  // Vouched and unvouched are noted apart: a forged copy arriving first never stands in the way of the real one.
  const { error } = await db().from("capture_mails").insert(marks.map((m) => ({ workspace_id: workspaceId, address_id: addressId, mark: createHash("sha256").update(`${vouched}:${m}`).digest("hex") })));
  if (error?.code === "23505") return true;
  if (error) throw new Error("The email could not be noted.");
  return false;
}

/** The name a signature would carry. */
async function nameOf(workspaceId: string, personId: string): Promise<string | null> {
  const { data } = await db().from("profiles").select("id, name").eq("id", personId).maybeSingle();
  return data ? ((await openNames(workspaceId, [data as { id: string; name: string }]))[0]?.name ?? null) : null;
}
