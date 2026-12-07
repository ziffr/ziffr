import "server-only";
// What the signed-in session proved about a second factor (spec 0084 ticket B3; GLOSSARY: Second Factor, Installation Admin).
// Read from the authentication service, never from anything a browser sends: the account is checked with the service
// (getUser, which lists its verified factors) and the assurance level, the time of the sign-in and of the last code come from the
// session's signed token (getClaims verifies its signature). A token of another account than the checked one proves nothing.
import { cache } from "react";
import { signedInAtOf, type Assurance } from "@ziffr/core/admin-second-factor-rules";
import { authClient, sessionUser } from "./auth";

/** The assurance of the current session, or null when nobody is signed in. Asked once per request. */
export const sessionAssurance = cache(async (): Promise<Assurance | null> => {
  const user = await sessionUser();
  if (!user) return null;
  const hasFactor = (user.factors ?? []).some((f) => f.status === "verified" && f.factor_type === "totp");
  const { data } = await (await authClient()).auth.getClaims().catch(() => ({ data: null }));
  const claims = data?.claims as { sub?: string; aal?: string; amr?: { method?: string; timestamp?: number }[] } | undefined;
  if (!claims || claims.sub !== user.id) return { level: "aal1", hasFactor, lastVerifiedAt: null, signedInAt: null };
  const times = (claims.amr ?? []).filter((a) => a?.method === "totp" && typeof a.timestamp === "number").map((a) => a.timestamp as number);
  return { level: claims.aal === "aal2" && hasFactor ? "aal2" : "aal1", hasFactor, lastVerifiedAt: times.length ? new Date(Math.max(...times) * 1000).toISOString() : null, signedInAt: signedInAtOf(claims.amr) };
});
