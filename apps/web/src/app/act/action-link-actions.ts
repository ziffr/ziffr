"use server";
// The one write of an Action link's page (spec 0085, GLOSSARY: Action link): a thin call into the core, which checks the
// code against the live state, the page's one-time token and the limits. Only from this site's own pages (the Origin),
// and the code is never logged, kept or returned.
import { headers } from "next/headers";
import { actOnActionLink, type ActedActionLink } from "@ziffr/core/action-links";
import { networkAddress } from "@ziffr/core/sign-in-limits";

/** This site's own origins: the address the request reached and the Installation's public one. */
function ownOrigins(h: Headers): Set<string> {
  const own = new Set<string>();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (host) own.add(`${h.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? "https"}://${host}`);
  try { if (process.env.ZIFFR_SITE_URL) own.add(new URL(process.env.ZIFFR_SITE_URL).origin); } catch { /* a malformed setting adds nothing */ }
  return own;
}

/** Answers, approves or sends back, as the link's person; the words are the core's. A post from another site is refused as a link that no longer works. */
export async function actOnLink(code: string, token: string, act: { kind: "answer"; text: string } | { kind: "approve" } | { kind: "send_back"; comment: string }): Promise<ActedActionLink> {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin || !ownOrigins(h).has(origin)) return { status: "gone" };
  const clean = act.kind === "answer" ? { kind: "answer" as const, text: act.text } : act.kind === "send_back" ? { kind: "send_back" as const, comment: act.comment } : { kind: "approve" as const };
  return actOnActionLink(code, token, clean, networkAddress(h));
}
