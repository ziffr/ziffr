// Showcase Visit (GLOSSARY: Showcase Visit; spec 0098, #2400): where a one-time sign-in link, printed on the server, comes back to. The
// token is used once and turned into a session of one made-up person of one Showcase, in a cookie only this app reads. No sign-in
// account is made or touched, and a real session is not read: the visit shuts it out while it lasts (lib/auth.ts).
import { NextResponse, type NextRequest } from "next/server";
import { enterShowcase } from "@ziffr/core/showcase-visit";
import { DEMO_COOKIE, demoOnly, SHOWCASE_COOKIE } from "@/lib/auth";
import { visitCookieOptions } from "@/lib/demo-visit-cookie";
import { SITE_URL } from "@/lib/sign-in";
import { WORKSPACE_COOKIE } from "@/lib/viewer";

/** Uses the link in `?t=`. Anything that is not a live link goes to the sign-in page, saying nothing of why. */
export async function GET(req: NextRequest) {
  // The address carries a secret: never sent on as a referrer, never kept by a cache.
  const headers = { "referrer-policy": "no-referrer", "cache-control": "no-store" };
  if (demoOnly()) return NextResponse.redirect(`${SITE_URL}/login`, { headers });
  const entry = await enterShowcase(req.nextUrl.searchParams.get("t"));
  if (!entry) return NextResponse.redirect(`${SITE_URL}/login?failed=1`, { headers });
  const secure = (req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? req.nextUrl.protocol.replace(":", "")) === "https";
  const res = NextResponse.redirect(`${SITE_URL}/`, { headers });
  res.cookies.set(SHOWCASE_COOKIE, entry.secret, { ...visitCookieOptions(secure), expires: new Date(entry.expiresAt) });
  res.cookies.set(WORKSPACE_COOKIE, entry.workspaceId, visitCookieOptions(secure));
  // Entering a Showcase ends a demo visit: the two never overlap.
  res.cookies.delete(DEMO_COOKIE);
  return res;
}
