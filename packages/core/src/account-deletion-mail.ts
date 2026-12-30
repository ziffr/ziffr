// The emails around deleting your account (spec 0071 ticket 4; GLOSSARY: Deleted person). Four plain emails, each to the
// person's own address and about nothing but their own account: when the request is confirmed (the day, how to keep the
// account, what to save first), a reminder a day before, a note when the job could not go ahead because they own a
// Workspace, and a last short note after everything is erased. No email names another person or what a Workspace holds.
// Security: the last email goes to an address that is erased with the person, so it is kept sealed (secrets.ts, bound to its
// row) in `account_deletion_notices`, which names no person, and removed once sent or after seven days. Sending never fails
// the deletion; a failed last email is tried again by the next run.
import { createHash } from "node:crypto";
import { db } from "./db";
import { ziffrEmailHtml } from "./branded-email";
import { mailOn, sendMail, type MailTransport } from "./mail";
import { openSecret, sealSecret, secretsKey } from "./secrets";
import { settingsInEffect } from "./settings-in-effect";

/** Days a last email that cannot be sent is tried again before its sealed address is removed. */
export const FINAL_NOTICE_DAYS = 7;

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));

async function site(): Promise<string> {
  return String((await settingsInEffect()).ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");
}

async function addressOf(personId: string): Promise<string | null> {
  const { data } = await db().from("profiles").select("email").eq("id", personId).maybeSingle();
  return (data?.email as string | null) || null;
}

async function send(to: string, subject: string, paragraphs: string[], button?: { label: string; url: string }, transport?: MailTransport): Promise<void> {
  // The address stands whole on a line of its own, as in the sign-in emails (the HTML part turns it into the button).
  const text = [...paragraphs.filter(Boolean), ...(button ? [`<${button.url}>`] : [])].join("\n\n");
  const sentBy = "Sent by Ziffr because of your account.";
  // These go even to an address under a Mail Block: the person has to learn what happens to their account.
  await sendMail({ to, subject, text, html: ziffrEmailHtml({ text, ...(button ? { action: button } : {}), preheader: paragraphs[0].slice(0, 120), sentBy }), ...(button ? { action: button } : {}), evenIfBlocked: true }, null, transport);
}

/** Tells the person their account will be deleted on `runAt`, how to keep it and what to save first. True when it went; never throws. */
export async function mailDeletionConfirmed(personId: string, runAt: string, path: "now" | "later", transport?: MailTransport, byAdmin = false, postponed = false): Promise<boolean> {
  try {
    const to = await addressOf(personId);
    if (!to || !(await mailOn())) return false;
    const url = `${await site()}/settings/profile`;
    const when = path === "later" ? `on ${day(runAt)}` : "within the next few minutes";
    await send(to, "Your Ziffr account will be deleted", [
      // An operator's request is told as that, without naming the Installation Admin.
      byAdmin ? `An Installation Admin of this Ziffr asked to delete your account. It will be deleted ${when}.` : `You asked to delete your Ziffr account. It will be deleted ${when}.`,
      ...(postponed ? ["The day moved because you share a Workspace with other people: then the seven days of waiting apply."] : []),
      "Until then everything works as before. If you change your mind, open the link below and choose Keep my account; nothing is deleted then.",
      "To keep a copy of numbers you entered, ask the Owner of your Workspace for a Workspace Export before that day. After it, your sign-in and your details are gone and cannot be brought back.",
      byAdmin ? "If you do not want this, choose Keep my account at once." : "If you did not ask for this, choose Keep my account at once.",
    ], { label: "Keep my account", url }, transport);
    return true;
  } catch {
    console.error("Account deletion: the confirmation email was not sent"); // never the error text: it may hold the address
    return false;
  }
}

/** Tells the person an Installation Admin cancelled their request to delete the account: it stays, and they may ask again.
 * No name of the admin and no link that acts (the one to the profile page only opens it). True when it went; never throws. */
export async function mailDeletionCancelledByAdmin(personId: string, transport?: MailTransport): Promise<boolean> {
  try {
    const to = await addressOf(personId);
    if (!to || !(await mailOn())) return false;
    await send(to, "Your Ziffr account will not be deleted", [
      "An Installation Admin cancelled your request to delete your Ziffr account. Your account stays and nothing was deleted.",
      "You can ask again at any time on your profile page.",
    ], { label: "Open your profile", url: `${await site()}/settings/profile` }, transport);
    return true;
  } catch {
    console.error("Account deletion: the cancellation email was not sent"); // never the error text: it may hold the address
    return false;
  }
}

/** Sends the reminder a day before to every confirmed deletion that is a day or less away and has none yet. The claim is
 * made in the update itself, so two runs never send two; a failed send is released and tried by the next run. */
export async function sendDeletionReminders(transport?: MailTransport): Promise<number> {
  if (!(await mailOn())) return 0;
  const now = Date.now();
  const { data, error } = await db().from("account_deletions").update({ reminder_sent_at: new Date(now).toISOString() })
    .not("confirmed_at", "is", null).eq("path", "later").is("reminder_sent_at", null).is("run_started_at", null)
    .gt("run_at", new Date(now).toISOString()).lte("run_at", new Date(now + 86_400_000).toISOString()).select("person_id, run_at");
  if (error) return 0;
  let sent = 0;
  for (const r of data ?? []) {
    const personId = r.person_id as string;
    try {
      const to = await addressOf(personId);
      if (!to) throw new Error("no address");
      await send(to, "Your Ziffr account will be deleted tomorrow", [
        `Your Ziffr account will be deleted tomorrow, ${day(r.run_at as string)}.`,
        "If you changed your mind, open the link below and choose Keep my account. Otherwise you need to do nothing.",
      ], { label: "Keep my account", url: `${await site()}/settings/profile` }, transport);
      sent++;
    } catch {
      await db().from("account_deletions").update({ reminder_sent_at: null }).eq("person_id", personId);
    }
  }
  return sent;
}

/** Tells the person the job did not delete their account, and what to do. Never throws. */
export async function mailDeletionRefused(personId: string, why: "owns_workspace" | "only_admin" | "organisation_admin", transport?: MailTransport, done?: { signedOut: boolean; removedFrom: number; deleted?: number }, byAdmin = false): Promise<void> {
  try {
    const to = await addressOf(personId);
    if (!to || !(await mailOn())) return;
    const what = why === "owns_workspace"
      ? "You own a Workspace. Hand it over to another Owner, or delete it, and then ask again."
      : why === "organisation_admin"
        ? "You are the only Organisation Admin of an Organisation that still has Workspaces. Make someone else an Organisation Admin on Your profile (without a Workspace: on the Download my data page), and then ask again."
      : byAdmin
        ? "You are an Installation Admin of this Ziffr, so your account cannot be deleted at another Installation Admin's request."
        : "You are the only Installation Admin and other people use this Installation. Add another Installation Admin, and then ask again.";
    await send(to, "Your Ziffr account was not deleted", [
      byAdmin ? "An Installation Admin asked to delete your Ziffr account, but it has not been deleted." : "You asked to delete your Ziffr account, but it has not been deleted.",
      what,
      // Worded from what happened: a run that stopped part-way has already signed the person out or removed them somewhere.
      done?.deleted ? `${done.deleted} of your Workspaces ${done.deleted === 1 ? "was" : "were"} deleted before it stopped.` : "",
      done && (done.removedFrom > 0 || done.signedOut)
        ? `Before it stopped, ${done.signedOut ? "you were signed out" : ""}${done.signedOut && done.removedFrom > 0 ? " and " : ""}${done.removedFrom > 0 ? `you were removed from ${done.removedFrom} Workspace${done.removedFrom === 1 ? "" : "s"}` : ""}. Sign in again; ask an Owner to add you back where you were removed.`
        : done?.deleted ? "" : "Nothing was removed and you can keep using Ziffr as before.",
    ], { label: "Open your profile", url: `${await site()}/settings/profile` }, transport);
  } catch {
    console.error("Account deletion: the refusal email was not sent"); // never the error text: it may hold the address
  }
}

// The row of a person's last email: an id made from theirs, so a retried run finds it and never makes a second.
/** The id of a person's last-email row. */
export const noticeId = (personId: string) => {
  const h = createHash("sha256").update(`ziffr-delete-account-notice:${personId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

/** Keeps the person's address sealed for the last email, before they are erased. Without email or a secrets key nothing is
 * kept and no last email goes. Returns the id to hand to `noticeErased` once the person is erased. */
export async function keepAddressForLastEmail(personId: string): Promise<string | null> {
  if (!(await mailOn()) || !secretsKey()) return null;
  const to = await addressOf(personId);
  if (!to) return null;
  const id = noticeId(personId);
  const { error } = await db().from("account_deletion_notices").upsert({ id, sealed_address: sealSecret(to, `account-deletion-notice:${id}`) }, { onConflict: "id", ignoreDuplicates: true });
  return error ? null : id;
}

/** Says the person is erased, so the last email may go. */
export async function noticeErased(id: string | null): Promise<void> {
  if (id) await db().from("account_deletion_notices").update({ erased_at: new Date().toISOString() }).eq("id", id);
}

/** Sends every last email that is ready, once, and removes its sealed address; removes any older than seven days, sent or
 * not. It says only that the deletion is done and what remains, nothing else about the person. */
export async function sendLastEmails(transport?: MailTransport): Promise<number> {
  await db().from("account_deletion_notices").delete().lt("created_at", new Date(Date.now() - FINAL_NOTICE_DAYS * 86_400_000).toISOString());
  const { data } = await db().from("account_deletion_notices").select("id").not("erased_at", "is", null).limit(50);
  let sent = 0;
  for (const n of data ?? []) {
    const id = n.id as string;
    // Claimed by the delete itself, so two runs at once send one email; a failed send puts the row back.
    const { data: claimed } = await db().from("account_deletion_notices").delete().eq("id", id).select("sealed_address, created_at, erased_at");
    if (!claimed?.length) continue;
    const row = claimed[0];
    const to = openSecret(row.sealed_address as string, `account-deletion-notice:${id}`);
    if (!to) continue;
    try {
      await send(to, "Your Ziffr account has been deleted", [
        "We have deleted your account and your data.",
        "What remains: in shared history your name reads \"Deleted person\"; the Audit Logs of your Workspaces keep your name for up to 730 days; and backups made before today are deleted when their time is up.",
        "This is the last email we send to this address.",
      ], undefined, transport);
      sent++;
    } catch {
      await db().from("account_deletion_notices").upsert({ id, sealed_address: row.sealed_address as string, created_at: row.created_at as string, erased_at: row.erased_at as string }, { onConflict: "id", ignoreDuplicates: true });
    }
  }
  return sent;
}
