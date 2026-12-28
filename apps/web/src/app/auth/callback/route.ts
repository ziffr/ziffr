// Where a sign-in link or provider sends the browser back to (ADR 0003): turn the code into a session, then go on.
import { NextResponse, type NextRequest } from "next/server";
import { authClient, DEMO_COOKIE, demoOnly } from "@/lib/auth";
import { showcaseOnly } from "@ziffr/core/showcase-switch";
import { finishSignIn } from "@/lib/finish-sign-in";
import { safeNext, SITE_URL } from "@/lib/sign-in";
import { signInBase } from "@/lib/sign-in-base";

export async function GET(req: NextRequest) {
  // A demo-only Ziffr takes no sign-in: a link asked of Supabase Auth directly must not make or link a person or write the Audit Log. No query string is carried.
  if (demoOnly() || showcaseOnly()) return NextResponse.redirect(`${SITE_URL}/login`);
  // Back to the address that was signed in at: the session's cookies belong to it.
  const base = signInBase(req.headers);
  const code = req.nextUrl.searchParams.get("code");
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  if (code) {
    const { data, error } = await (await authClient()).auth.exchangeCodeForSession(code);
    if (!error) {
      if (!(await finishSignIn(req.headers, data.session?.access_token, data.user))) {
        await (await authClient()).auth.signOut().catch(() => {});
        return NextResponse.redirect(`${base}/login?failed=1`);
      }
      // Signing in ends a demo visit: from here on the person works in their own workspaces.
      const res = NextResponse.redirect(`${base}${next}`);
      res.cookies.delete(DEMO_COOKIE);
      return res;
    }
  }
  return NextResponse.redirect(`${base}/login?failed=1`);
}
