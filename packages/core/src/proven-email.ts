// Which address of a signed-in account counts as theirs (GLOSSARY: Invitation, Domain Joining): the one rule for claiming
// a person, accepting an email Invitation and Domain Joining, for the app and for a call with an Access Key alike.
import { db } from "./db";
import { ServerFault } from "./server-fault";

/** Ways of signing in whose email Ziffr trusts to claim an existing person: the email link proves the address,
 * Google only hands out addresses it verified. Others (Microsoft's multi-tenant sign-in above all) may not. */
const PROVES_EMAIL = new Set(["email", "google"]);

/** The account's address if it is proven: confirmed, and from a way of signing in that proves it; null otherwise. */
export function provenEmail(user: { email?: string | null; email_confirmed_at?: string | null; app_metadata?: Record<string, unknown> }): string | null {
  const provider = String(user.app_metadata?.provider ?? "");
  return user.email && user.email_confirmed_at && PROVES_EMAIL.has(provider) ? user.email.toLowerCase() : null;
}

/** The proven address of a person's own account now, or null. Never the one a profile merely says. */
export async function provenSignInAddress(personId: string): Promise<string | null> {
  const { data: profile, error } = await db().from("profiles").select("auth_user_id").eq("id", personId).maybeSingle();
  if (error) throw new ServerFault("The sign-in address could not be read, so nothing was changed.");
  if (!profile?.auth_user_id) return null;
  const { data, error: failed } = await db().auth.admin.getUserById(profile.auth_user_id as string);
  if (failed) throw new ServerFault("The sign-in address could not be read, so nothing was changed.");
  return data?.user ? provenEmail(data.user) : null;
}
