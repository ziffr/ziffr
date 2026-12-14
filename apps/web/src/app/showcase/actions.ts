"use server";
// Showcase Visit (GLOSSARY: Showcase Visit): the visit's switcher between the made-up people of its own Showcase.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { connectingAddress } from "@ziffr/core/installation-address";
import { openWithWord } from "@ziffr/core/showcase-word";
import { switchShowcasePerson } from "@ziffr/core/showcase-visit";
import { DEMO_COOKIE, demoOnly, SHOWCASE_COOKIE } from "@/lib/auth";
import { visitCookieOptions } from "@/lib/demo-visit-cookie";
import { WORKSPACE_COOKIE } from "@/lib/viewer";

/** Whether the request came over https, as the server's proxy says; without one, only in production. Both doors below decide
 * the cookie's `secure` flag by this, so a self-hosted http server keeps the switched cookie. */
function overHttps(h: Headers): boolean {
  return (h.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? (process.env.NODE_ENV === "production" ? "https" : "http")) === "https";
}

/** Becomes another made-up person of the same Showcase (the core refuses anyone else) and opens their Workspace. */
export async function switchShowcaseViewer(personId: string): Promise<void> {
  const jar = await cookies();
  const entry = await switchShowcasePerson(jar.get(SHOWCASE_COOKIE)?.value, String(personId));
  const own = visitCookieOptions(overHttps(await headers()));
  jar.set(SHOWCASE_COOKIE, entry.secret, { ...own, expires: new Date(entry.expiresAt) });
  jar.set(WORKSPACE_COOKIE, entry.workspaceId, own);
  redirect("/");
}

/** The front page's form (Access Word, spec 0098 ticket 5): the word the visitor typed opens one Showcase, or nothing does. The
 * answer to every word that fails is the same page with the same line, whatever the reason; the address the limit counts is the
 * one the server's own proxy wrote, never one the browser sends. No account is read, made or touched. */
export async function openShowcaseWithWord(formData: FormData): Promise<void> {
  // The same refusal as the one-time link's door: a demo-only Installation (the public demo) shows no Showcase.
  if (demoOnly()) redirect("/login");
  const h = await headers();
  const entry = await openWithWord(formData.get("word"), { address: connectingAddress(h), work: { challenge: formData.get("challenge"), nonce: formData.get("nonce") } });
  if (!entry) redirect("/showcase?no=1");
  const secure = overHttps(h);
  const jar = await cookies();
  jar.set(SHOWCASE_COOKIE, entry.secret, { ...visitCookieOptions(secure), expires: new Date(entry.expiresAt) });
  jar.set(WORKSPACE_COOKIE, entry.workspaceId, visitCookieOptions(secure));
  // Entering a Showcase ends a demo visit: the two never overlap.
  jar.delete(DEMO_COOKIE);
  redirect("/");
}
