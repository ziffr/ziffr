"use server";
// The writes and reads of the Recipient reader (spec 0081, GLOSSARY: Recipient, Release): thin calls into ee/release-lists,
// which hold the rules. Only from this site's own pages (the Origin). The sign-in link's code travels only in the body of
// a post (it sits after the `#` of /r/in); the one-time value that binds the link to this browser and the session live in
// httpOnly cookies the page's script cannot read. A Recipient is nobody of a Workspace: nothing here uses currentActor().
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { confirmRelease, endRecipientSession, makeImportLink, recipientFromSession, revokeImportLink, requestRecipientLink, signInWithRecipientLink } from "@ziffr/ee-release-lists";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { networkAddress } from "@ziffr/core/sign-in-limits";
import { SITE_URL } from "@/lib/sign-in";
import type { LinkFailure } from "./in/link-messages";

const NONCE = "zr_nonce";
const SESSION = "zr_session";

/** Whether the post comes from this site's own page (its Origin is the address reached or the public one). */
async function fromOwnPage(): Promise<Headers | null> {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin) return null;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const own = new Set<string>([new URL(SITE_URL).origin]);
  if (host) own.add(`${h.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? "https"}://${host}`);
  return own.has(origin) ? h : null;
}

const cookieOptions = (maxAgeSeconds: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: SITE_URL.startsWith("https://"), path: "/r", maxAge: maxAgeSeconds });

/** Asks for a sign-in link for an address. The answer is the same for an address that is on a list and one that is not. */
export async function askForLink(address: string): Promise<{ status: "sent" | "invalid" | "limited" | "gone" }> {
  const h = await fromOwnPage();
  if (!h) return { status: "gone" };
  const asked = await requestRecipientLink(address, { network: networkAddress(h), base: SITE_URL, defer: (task) => after(task) });
  if (asked.problem) return { status: asked.problem };
  (await cookies()).set(NONCE, asked.nonce, cookieOptions(30 * 60));
  return { status: "sent" };
}

/** Uses a link's code from the page's fragment, together with this browser's one-time value; starts the session. Says used, expired or gone; only the holder of both values hears which. */
export async function redeemLink(code: string): Promise<{ status: "ok" | LinkFailure }> {
  if (!(await fromOwnPage())) return { status: "gone" };
  const jar = await cookies();
  const nonce = jar.get(NONCE)?.value;
  // No value of this browser: the link was asked for elsewhere. Said without touching the link, which stays valid for the browser
  // that asked, and without looking anything up, so it tells nobody whether an address is known.
  if (!nonce) return { status: "other-browser" };
  const r = await signInWithRecipientLink(code, nonce);
  jar.delete({ name: NONCE, path: "/r" });
  if ("failed" in r) return { status: r.failed };
  jar.set(SESSION, r.session, cookieOptions(14 * 86_400));
  return { status: "ok" };
}

/** Confirms one Release as the signed-in Recipient: "I have taken note of this number". Idempotent. */
export async function confirmNumber(releaseId: string): Promise<{ status: "done" | "refused" | "gone"; message: string }> {
  if (!(await fromOwnPage())) return { status: "gone", message: "Reload the page." };
  const actor = await recipientFromSession((await cookies()).get(SESSION)?.value);
  if (!actor) return { status: "gone", message: "Your sign-in ended. Ask for a new link." };
  try {
    await confirmRelease(actor, releaseId);
    revalidatePath("/r");
    return { status: "done", message: "Thank you. Your confirmation is saved." };
  } catch (e) {
    if (e instanceof Refused) return { status: "refused", message: e.message };
    if (e instanceof Forbidden) return { status: "gone", message: "This number is not available to you." };
    throw e;
  }
}

/** Signs the Recipient out of this browser. */
export async function leaveReader(): Promise<void> {
  if (!(await fromOwnPage())) return;
  const jar = await cookies();
  await endRecipientSession(jar.get(SESSION)?.value);
  jar.delete({ name: SESSION, path: "/r" });
  revalidatePath("/r");
}

/** Makes an Import Link for one list: the address to paste into a spreadsheet, shown once (only its hash is kept). */
export async function makeSpreadsheetLink(listId: string, mode: string): Promise<{ status: "done"; address: string } | { status: "refused" | "gone"; message: string }> {
  if (!(await fromOwnPage())) return { status: "gone", message: "Reload the page." };
  const actor = await recipientFromSession((await cookies()).get(SESSION)?.value);
  if (!actor) return { status: "gone", message: "Your sign-in ended. Ask for a new link." };
  try {
    const { secret } = await makeImportLink(actor, listId, mode);
    revalidatePath("/r");
    return { status: "done", address: `${SITE_URL}/api/release-import/${secret}.csv` };
  } catch (e) {
    if (e instanceof Refused) return { status: "refused", message: e.message };
    if (e instanceof Forbidden) return { status: "gone", message: "This list is not available to you." };
    throw e;
  }
}

/** Stops one of the Recipient's own links. */
export async function stopSpreadsheetLink(linkId: string): Promise<{ status: "done" | "gone" }> {
  if (!(await fromOwnPage())) return { status: "gone" };
  const actor = await recipientFromSession((await cookies()).get(SESSION)?.value);
  if (!actor) return { status: "gone" };
  try {
    await revokeImportLink(actor, linkId);
    revalidatePath("/r");
    return { status: "done" };
  } catch (e) {
    if (e instanceof Forbidden) return { status: "gone" };
    throw e;
  }
}
