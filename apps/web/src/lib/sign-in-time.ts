import "server-only";
// When the signed-in session was signed in (GLOSSARY: Installation Admin). Read from the session's signed token (getClaims
// verifies its signature), never from anything a browser sends. A token of another account than the one the authentication
// service confirms proves nothing.
import { cache } from "react";
import { signedInAtOf } from "@ziffr/core/admin-session-rules";
import { authClient, sessionUser } from "./auth";

/** When the current session was signed in, or null when nobody is signed in or the token does not say. Asked once per request. */
export const sessionSignedInAt = cache(async (): Promise<string | null> => {
  const user = await sessionUser();
  if (!user) return null;
  const { data } = await (await authClient()).auth.getClaims().catch(() => ({ data: null }));
  const claims = data?.claims as { sub?: string; amr?: unknown } | undefined;
  return claims?.sub === user.id ? signedInAtOf(claims.amr) : null;
});
