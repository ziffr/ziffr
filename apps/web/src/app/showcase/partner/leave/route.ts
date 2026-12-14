// Signing out of a Showcase Partner's screen (GLOSSARY: Showcase Partner): ends the session in the database and drops its cookie.
// A post only, so another site's link cannot sign anyone out.
import { NextResponse, type NextRequest } from "next/server";
import { leavePartnerScreen } from "@ziffr/core/showcase-partner-signin";
import { PARTNER_COOKIE, PARTNER_COOKIE_PATH } from "@/lib/showcase-partner";
import { SITE_URL } from "@/lib/sign-in";

/** Ends the session and goes to the page that asks for a new link. */
export async function POST(req: NextRequest) {
  await leavePartnerScreen(req.cookies.get(PARTNER_COOKIE)?.value).catch(() => {});
  const res = NextResponse.redirect(`${SITE_URL}${PARTNER_COOKIE_PATH}/enter`, { status: 303, headers: { "cache-control": "no-store" } });
  res.cookies.delete({ name: PARTNER_COOKIE, path: PARTNER_COOKIE_PATH });
  return res;
}
