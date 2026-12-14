// Using a Showcase Visit's one-time link (GLOSSARY: Showcase Visit; spec 0098, #2408): only a post from this app's own page (the
// middleware checks the Origin) uses it; a GET does nothing, so a scanner cannot burn it. The token is used once and turned into a
// session of one made-up person of one Showcase, in a cookie only this app reads. No sign-in account is made or touched, and a real
// session is not read: the visit shuts it out while it lasts (lib/auth.ts).
import { NextResponse, type NextRequest } from "next/server";
import { enterShowcase } from "@ziffr/core/showcase-visit";
import { DEMO_COOKIE, demoOnly, SHOWCASE_COOKIE } from "@/lib/auth";
import { visitCookieOptions } from "@/lib/demo-visit-cookie";
import { SITE_URL } from "@/lib/sign-in";
import { WORKSPACE_COOKIE } from "@/lib/viewer";

// Longest body read: the form holds one token of 43 characters.
const MAX_BODY = 1024;

/** The body as text, or null when it is longer than MAX_BODY bytes, whatever the headers say. */
async function readCapped(req: NextRequest): Promise<string | null> {
  const reader = req.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) { await reader.cancel().catch(() => {}); return null; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Uses the link in the form's field `t`. Anything that is not a live link goes to the sign-in page, saying nothing of why. */
export async function POST(req: NextRequest) {
  // The answer sets a session: never kept by a cache, never passed on.
  const headers = { "referrer-policy": "no-referrer", "cache-control": "no-store" };
  const failed = NextResponse.redirect(`${SITE_URL}/login?failed=1`, { status: 303, headers });
  if (demoOnly()) return failed;
  const body = await readCapped(req);
  const entry = await enterShowcase(body === null ? null : new URLSearchParams(body).get("t"));
  if (!entry) return failed;
  const secure = (req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? req.nextUrl.protocol.replace(":", "")) === "https";
  // 303 so the post is followed by a GET of the page.
  const res = NextResponse.redirect(`${SITE_URL}/`, { status: 303, headers });
  res.cookies.set(SHOWCASE_COOKIE, entry.secret, { ...visitCookieOptions(secure), expires: new Date(entry.expiresAt) });
  res.cookies.set(WORKSPACE_COOKIE, entry.workspaceId, visitCookieOptions(secure));
  // Entering a Showcase ends a demo visit: the two never overlap.
  res.cookies.delete(DEMO_COOKIE);
  return res;
}
