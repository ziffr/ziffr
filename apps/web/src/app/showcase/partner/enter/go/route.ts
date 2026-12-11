// Using a Showcase Partner's one-time link (GLOSSARY: Showcase Partner; spec 0101 ticket 13, decision 35): only a post, from this
// app's own page, uses it; a GET does nothing, so a scanner cannot. Success makes a session for that one person and Partner in a cookie
// that goes to the Partner's screen only; anything else goes back to the page with one line that says nothing of why.
import { NextResponse, type NextRequest } from "next/server";
import { enterPartnerScreen } from "@ziffr/core/showcase-partner-signin";
import { demoOnly, SHOWCASE_COOKIE } from "@/lib/auth";
import { visitCookieOptions } from "@/lib/demo-visit-cookie";
import { PARTNER_COOKIE, PARTNER_COOKIE_PATH } from "@/lib/showcase-partner";
import { SITE_URL } from "@/lib/sign-in";

// The address carries no secret, but the answer sets a session: never kept by a cache, never passed on.
const HEADERS = { "referrer-policy": "no-referrer", "cache-control": "no-store" };

/** Uses the link in the form's field `t`. */
export async function POST(req: NextRequest) {
  const failed = NextResponse.redirect(`${SITE_URL}${PARTNER_COOKIE_PATH}/enter?failed=1`, { status: 303, headers: HEADERS });
  if (demoOnly() || Number(req.headers.get("content-length") ?? 0) > 1024) return failed;
  const token = await req.formData().then((f) => f.get("t"), () => null);
  const entry = await enterPartnerScreen(token);
  if (!entry) return failed;
  const secure = (req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? req.nextUrl.protocol.replace(":", "")) === "https";
  const res = NextResponse.redirect(`${SITE_URL}${PARTNER_COOKIE_PATH}`, { status: 303, headers: HEADERS });
  res.cookies.set(PARTNER_COOKIE, entry.secret, { ...visitCookieOptions(secure), path: PARTNER_COOKIE_PATH, expires: new Date(entry.expiresAt) });
  // A made-up person's visit and a Partner's screen never overlap.
  res.cookies.delete(SHOWCASE_COOKIE);
  return res;
}
