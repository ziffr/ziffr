// What follows every proven sign-in by link, provider or Sign-in Code (GLOSSARY: Sign-in Code), before the person goes on.
import { after } from "next/server";
import { offerPracticeWorkspaceAtSignIn } from "@ziffr/core/practice-workspace";
import { adminAddress, requestSide } from "@ziffr/core/admin-address";
import { beginAdminSession } from "@ziffr/core/admin-session";
import { recordSignIn } from "@ziffr/core/audit-log";
import { personFor } from "@/lib/auth";

type User = Parameters<typeof personFor>[0];

/** Finishes a sign-in the sign-in service just made. False when the person may not be let in: the caller ends the
 * session again. */
export async function finishSignIn(headers: { get(name: string): string | null }, accessToken: string | undefined, user: User | null | undefined): Promise<boolean> {
  // A sign-in at the Admin Address makes an Admin session (spec 0084 B2b): registered by the id the service put in the token it
  // just gave us. If that cannot be done the person is not let in.
  if (requestSide(headers, adminAddress()) === "admin" && !(await registerAdminSession(accessToken, user?.id))) return false;
  if (!user) return true;
  // The sign-in goes into the Audit Log of each workspace the person is in. Best effort: it never stops a sign-in.
  await personFor(user).then(recordSignIn).catch(() => {});
  // Every person's own Practice Workspace is made once, after the response has gone (spec 0063): sign-in never waits for it,
  // never fails because of it, and the core makes it once however many sign-ins arrive. Not for a Guest only (checked there).
  after(async () => { await personFor(user).then((personId) => offerPracticeWorkspaceAtSignIn({ personId })).catch((e) => console.error("Nordwind Workspace at sign-in:", (e as Error).message)); });
  return true;
}

/** Registers the session of an access token the sign-in service just issued to this server. The payload is read, not trusted from a
 * browser: the token came from the sign-in just made. */
async function registerAdminSession(accessToken: string | undefined, userId: string | undefined): Promise<boolean> {
  try {
    const payload = JSON.parse(Buffer.from(String(accessToken).split(".")[1] ?? "", "base64url").toString("utf8")) as { session_id?: unknown };
    return userId ? await beginAdminSession(payload.session_id, userId) : false;
  } catch {
    return false;
  }
}
