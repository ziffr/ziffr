// Showcase Visit (GLOSSARY: Showcase Visit): leaving ends the session in the database and drops its cookie. It signs nobody in to anything.
import { NextResponse, type NextRequest } from "next/server";
import { leaveShowcase } from "@ziffr/core/showcase-visit";
import { SHOWCASE_COOKIE } from "@/lib/auth";
import { SITE_URL } from "@/lib/sign-in";
import { WORKSPACE_COOKIE } from "@/lib/viewer";

/** Ends the visit and goes to the sign-in page. */
export async function GET(req: NextRequest) {
  await leaveShowcase(req.cookies.get(SHOWCASE_COOKIE)?.value).catch(() => {});
  const res = NextResponse.redirect(`${SITE_URL}/login`, { headers: { "cache-control": "no-store" } });
  res.cookies.delete(SHOWCASE_COOKIE);
  res.cookies.delete(WORKSPACE_COOKIE);
  return res;
}
