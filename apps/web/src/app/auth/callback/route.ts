// Where a sign-in link or provider sends the browser back to (ADR 0003): turn the code into a session, then go on.
import { NextResponse, type NextRequest } from "next/server";
import { authClient, DEMO_COOKIE, demoOnly, personFor } from "@/lib/auth";
import { showcaseOnly } from "@ziffr/core/showcase-switch";
import { adminAddress, requestSide } from "@ziffr/core/admin-address";
import { beginAdminSession } from "@ziffr/core/admin-session";
import { makePracticeWorkspace } from "@ziffr/core/practice-workspace"; // SCRATCH: owner's dev environment, not for main
import { recordSignIn } from "@ziffr/core/audit-log";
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
      // A sign-in at the Admin Address makes an Admin session (spec 0084 B2b): registered by the id the service put in the token it
      // just gave us. If that cannot be done the person is not let in: the session is ended again and nothing is kept.
      if (requestSide(req.headers, adminAddress()) === "admin" && !(await registerAdminSession(data.session?.access_token, data.user?.id))) {
        await (await authClient()).auth.signOut().catch(() => {});
        return NextResponse.redirect(`${base}/login?failed=1`);
      }
      // The sign-in goes into the Audit Log of each workspace the person is in. Best effort: it never stops a sign-in.
      if (data.user) await personFor(data.user).then(recordSignIn).catch(() => {});
      // SCRATCH: owner's dev environment, not for main. First sign-in: make the person's Practice Workspace in the background if they have none.
      if (data.user) void personFor(data.user).then((personId) => makePracticeWorkspace({ personId }, null)).catch(() => {});
      // Signing in ends a demo visit: from here on the person works in their own workspaces.
      const res = NextResponse.redirect(`${base}${next}`);
      res.cookies.delete(DEMO_COOKIE);
      return res;
    }
  }
  return NextResponse.redirect(`${base}/login?failed=1`);
}

/** Registers the session of an access token the sign-in service just issued to this server. The payload is read, not trusted from a
 * browser: the token came from the exchange above. */
async function registerAdminSession(accessToken: string | undefined, userId: string | undefined): Promise<boolean> {
  try {
    const payload = JSON.parse(Buffer.from(String(accessToken).split(".")[1] ?? "", "base64url").toString("utf8")) as { session_id?: unknown };
    return userId ? await beginAdminSession(payload.session_id, userId) : false;
  } catch {
    return false;
  }
}
