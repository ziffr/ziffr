"use server";
// The writes of an Action link's page (spec 0085, GLOSSARY: Action link): thin calls into the core, which checks the code
// against the live state, the page's one-time token and the limits. The code sits after the `#` of the page's address
// (`/act#<code>`) and travels only in the body of these posts, so no request address, Referer or proxy log has it.
// Only from this site's own pages (the Origin); the code is never logged, kept or returned. The last two are for a
// signed-in person on an Action's page ("This wasn't me", an Owner's reopen), and so have no code at all.
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { actOnActionLink, allowActionLinksAgain, openActionLink, reopenAfterLink, reportLinkNotMe, type ActedActionLink, type OpenedActionLink } from "@ziffr/core/action-links";
import { networkAddress } from "@ziffr/core/sign-in-limits";
import { currentActor } from "@/lib/viewer";

/** This site's own origins: the address the request reached and the Installation's public one. */
function ownOrigins(h: Headers): Set<string> {
  const own = new Set<string>();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) own.add(`${h.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? "https"}://${host}`);
  try { if (process.env.ZIFFR_SITE_URL) own.add(new URL(process.env.ZIFFR_SITE_URL).origin); } catch { /* a malformed setting adds nothing */ }
  return own;
}

/** Whether the post comes from this site's own page: a post from another site is treated as a link that no longer works. */
async function fromOwnPage(): Promise<Headers | null> {
  const h = await headers();
  const origin = h.get("origin");
  return origin && ownOrigins(h).has(origin) ? h : null;
}

/** Opens the link of the page's fragment: the one item and the one-time token, or that it no longer works. A POST, so a
 * scanner that only fetches the page changes nothing. */
export async function openLink(code: string): Promise<OpenedActionLink> {
  const h = await fromOwnPage();
  if (!h) return { status: "gone" };
  return openActionLink(code, networkAddress(h));
}

/** Answers, approves or sends back, as the link's person; the words are the core's. The act is passed on as it came: the core refuses any kind it does not know. */
export async function actOnLink(code: string, token: string, act: { kind: "answer"; text: string } | { kind: "approve" } | { kind: "send_back"; comment: string }): Promise<ActedActionLink> {
  const h = await fromOwnPage();
  if (!h) return { status: "gone" };
  return actOnActionLink(code, token, act, networkAddress(h));
}

/** "This wasn't me": the signed-in person ends their links and tells the Owners; the words to show. */
export async function reportNotMe(actionId: number): Promise<string> {
  await reportLinkNotMe(await currentActor(), Number(actionId));
  revalidatePath("/", "layout");
  return "Your links are ended and the Owners are told. You get no new links until you allow them again.";
}

/** The signed-in person allows links in messages to them again, after "This wasn't me"; the words to show. */
export async function allowLinksAgain(): Promise<string> {
  const actor = await currentActor();
  await allowActionLinksAgain(actor, actor.personId);
  revalidatePath("/", "layout");
  return "Messages to you can carry a link again.";
}

/** An Owner allows Action links again for another person, after "This wasn't me"; the words to show. */
export async function allowLinksAgainFor(personId: string): Promise<string> {
  const id = String(personId ?? "");
  // A person id is text, not a fixed shape: the core matches it only against this Workspace's own members.
  if (id.length === 0 || id.length > 100) throw new Error("Choose a person from the list.");
  await allowActionLinksAgain(await currentActor(), id);
  revalidatePath("/", "layout");
  return "Messages to them can carry a link again.";
}

/** An Owner reopens a Question that was answered through a link. */
export async function reopenLinkedQuestion(actionId: number): Promise<string> {
  try {
    await reopenAfterLink(await currentActor(), Number(actionId));
  } catch (e) {
    return e instanceof Error && e.message.startsWith("This Question") ? e.message : "That is for an Owner to do.";
  }
  revalidatePath("/", "layout");
  return "Reopened.";
}
