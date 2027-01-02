import "server-only";
// Sign-in (ADR 0003, GLOSSARY: Workspace, Demo Mode): the Supabase session in cookies, and the person it belongs to.
// In Demo Mode a visitor needs no account; the "view as" cookie decides which demo person they are (see viewer.ts).
import { cookies, headers } from "next/headers";
import { applyRememberedBlocks, type SignInIdentity } from "@ziffr/core/organisation-block-memory";
import { provenEmail } from "@ziffr/core/proven-email";
import { cache } from "react";
import { trackAccountCreated } from "@ziffr/core/analytics";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { heldCookies } from "./held-cookies";
import { authSettings } from "./auth-settings";
import { adminAddress, requestSide } from "@ziffr/core/admin-address";
import { adminSessionAllows } from "@ziffr/core/admin-session";
import { db } from "./db";
import type { SignedIn } from "@ziffr/core/invitations";
import { PERSON_COLORS } from "@ziffr/core/profile";
import { linkedPerson } from "@ziffr/core/erase-person";
import { showcaseVisitOf, type ShowcaseVisit } from "@ziffr/core/showcase-visit";

import { showcaseOnly } from "@ziffr/core/showcase-switch";
import { demoEnabled, demoOnly } from "./demo-mode";
import { visitIdOf } from "./demo-visit-cookie";
export { demoEnabled, demoOnly } from "./demo-mode";

/** Set by "Try the demo" (/demo), removed by "Leave the demo" (/demo/leave). */
export const DEMO_COOKIE = "ziffr-demo";

/** Whether this request is a visit to the demo (ADR 0005): the demo is offered and the visitor chose it. It only ever
 * reaches the demo workspace and its made-up people, never a real workspace or account. */
export async function isDemo(): Promise<boolean> {
  // The cookie holds the visit's id (lib/demo-visit-cookie.ts); the "1" of before ids still counts until the middleware
  // replaces it on the same request.
  const value = (await cookies()).get(DEMO_COOKIE)?.value;
  return (value === "1" || visitIdOf(value) !== null) && (await demoEnabled());
}

/** The Showcase session's cookie (GLOSSARY: Showcase Visit): a random secret that only this app reads; the database holds its hash. */
export const SHOWCASE_COOKIE = "ziffr-showcase";

/** The Showcase visit this request is part of, or null: the cookie names a live session of one made-up person of one Showcase.
 * While there is one, nothing else counts: no real sign-in (sessionUser answers null) and no way out of the Showcase. Once per request. */
export const showcaseVisit = cache(async (): Promise<ShowcaseVisit | null> => {
  if (demoOnly()) return null;
  return showcaseVisitOf((await cookies()).get(SHOWCASE_COOKIE)?.value);
});

/** A Supabase client acting with the signed-in person's session, read from and written to cookies. */
export async function authClient() {
  const store = await cookies();
  const { url, anonKey } = authSettings();
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        // Server components cannot set cookies; the middleware refreshes the session there instead.
        try { for (const c of list) store.set(c.name, c.value, c.options); } catch { /* read-only context */ }
      },
    },
  });
}

/** The client for asking for a sign-in link: its cookies are written only on `keep` (lib/held-cookies.ts). */
export async function linkClient() {
  const { cookies: methods, keep } = heldCookies<CookieOptions>(await cookies());
  const { url, anonKey } = authSettings();
  return { auth: createServerClient(url, anonKey, { cookies: methods }).auth, keep };
}

/** The signed-in person and the address Supabase verified for them, or null when nobody is signed in. */
export async function signedIn(): Promise<SignedIn | null> {
  const user = await sessionUser();
  if (!user) return null;
  // Only a proven address counts: a provider that lets anyone set any address must not open an email invitation.
  return { personId: await personFor(user), verifiedEmail: provenEmail(user) };
}

/** The signed-in account, checked with Supabase (not just read from the cookie), or null. Asked once per request:
 * the layout, the current person and server actions all need it, and each ask is a round trip to Supabase. */
export const sessionUser = cache(async () => {
  // A demo-only Ziffr ignores any real session, e.g. one left from before it became demo-only (lib/demo-only-session.ts):
  // nobody is signed in there, so the visitor gets the demo entry and no stale session reaches a Workspace or a write.
  if (demoOnly()) return null;
  // A Showcase-only Installation takes no real sign-in either: a session an Auth call made directly (nothing sends the link, sign-up is off) counts for nothing.
  // Builders come in by the Showcase visit above (viewer.ts reads it first), the Runner by its key.
  if (showcaseOnly()) return null;
  // A Showcase visit shuts out any real sign-in the browser still holds: a made-up person's pages must never be reached with it, nor it with theirs.
  if (await showcaseVisit()) return null;
  const { data } = await (await authClient()).auth.getUser();
  const user = data.user ?? null;
  // A Blocked User is signed out whatever their browser still holds (spec 0066): the block ends their sessions, and
  // this holds even if one were left.
  if (!user || blockedNow(user)) return null;
  // With an Admin Address, a session belongs to one address only (spec 0084 B2b): made there and within its limits, or made at the
  // app's address. The session id is the signed claim of the token, checked with the service above; a token copied across does not count.
  if (!(await sessionBelongsHere(user.id))) return null;
  // Nor is a sign-in anyone's that outlived its person: erasing them stopped before it was removed.
  return (await linkedOnce(user.id))?.erased ? null : user;
});

/** Whether the session may be used at the address this request reached. Without an Admin Address always; with one, the database
 * says (admin_session_check), and a request that cannot be placed, a token with no session id or an answer that fails is no. */
async function sessionBelongsHere(userId: string): Promise<boolean> {
  const address = adminAddress();
  if (address.state === "off") return true;
  const side = requestSide(await headers(), address);
  if (side === "mixed") return false;
  return adminSessionAllows(await currentSessionClaim(), userId, side);
}

/** The `session_id` of the current access token, from its verified claims (null when there is none), for the Admin session checks. */
export async function currentSessionClaim(): Promise<string | null> {
  const { data } = await (await authClient()).auth.getClaims().catch(() => ({ data: null }));
  const claim = (data?.claims as { session_id?: unknown } | undefined)?.session_id;
  return typeof claim === "string" ? claim : null;
}

/** Who an account is linked to, read once per request (React cache, one render only, keyed by the account): the session
 * check and the person lookup both ask. Never used for the read-back after creating a person. */
const linkedOnce = cache(async (authUserId: string) => linkedPerson(authUserId));

/** Whether Auth says the account is banned now. */
function blockedNow(user: object): boolean {
  const until = (user as { banned_until?: string }).banned_until;
  return Boolean(until) && new Date(until as string).getTime() > Date.now();
}

/** The demo workspace (see the workspaces migration); its people are made up. */
const DEMO_WORKSPACE = "d3e00000-0000-4000-8000-000000000001";
/** The demo's made-up people (seeded with these ids), protected even while a reset is under way. */
const DEMO_PEOPLE = ["sara", "ben", "anna", "mia", "lena", "tom", "jonas", "greta", "priya"];

type SessionAccount = { id: string; email?: string | null; email_confirmed_at?: string | null; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown>; identities?: SignInIdentity[] };

/** The person an account belongs to. The first time, an existing person with the same proven email is linked;
 * otherwise a new person is created. Safe to call twice at once. Returns their id. */
export const personFor = cache(async (user: SessionAccount): Promise<string> => {
  const personId = await accountPerson(user);
  // An Organisation Block outlives a deleted account (spec 0114): whoever proves the same address, or signs in with the same provider account, takes it over, before anything
  // else is read or joined. Asked on every request, so a sign-up that was cut off cannot slip past it.
  const proven = provenEmail(user);
  await applyRememberedBlocks(personId, proven, user.identities);
  return personId;
});

async function accountPerson(user: SessionAccount): Promise<string> {
  const linked = await linkedOnce(user.id);
  if (linked?.erased) throw new Error("This account was deleted.");
  if (linked) return linked.personId;
  // Only a verified email is kept, and only a proven one may claim an existing person; otherwise anyone could sign
  // up with someone else's address and take over their place, or keep the real owner out.
  const proven = provenEmail(user);
  if (proven) {
    // Never one of the demo's made-up people: they belong to the demo, which anyone may visit.
    const { data: demoPeople } = await db.from("memberships").select("user_id").eq("workspace_id", DEMO_WORKSPACE);
    const { data: same } = await db.from("profiles").update({ auth_user_id: user.id }).eq("email", proven).is("auth_user_id", null).is("made_up_in", null).not("id", "in", `(${[...DEMO_PEOPLE, ...(demoPeople ?? []).map((m) => m.user_id)].map((id) => `"${id}"`).join(",")})`).select("id").maybeSingle();
    if (same) return same.id;
  }
  const name = String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? proven?.split("@")[0] ?? "New person").slice(0, 80);
  // The address is kept only when the way of signing in proves it, and nobody else holds it yet; otherwise none, so
  // nobody is reached at, or matched by, an address they may not own.
  const { data: taken } = proven ? await db.from("profiles").select("id").eq("email", proven).maybeSingle() : { data: null };
  const { data: made, error } = await db.from("profiles").upsert(
    { id: crypto.randomUUID(), auth_user_id: user.id, name, email: taken ? null : proven, role: "", color: PERSON_COLORS[Math.floor(Math.random() * PERSON_COLORS.length)] },
    { onConflict: "auth_user_id", ignoreDuplicates: true },
  ).select("id");
  if (error) throw new Error("Your account could not be set up. Try signing in again.");
  // Read back: when two requests raced, both get the one person that was stored.
  const person = await linkedPerson(user.id);
  if (!person || person.erased) throw new Error("Your account could not be set up. Try signing in again.");
  // Only the request that stored the person counts the account; the way of signing in is one word, no address or name.
  if (made?.length) trackAccountCreated(person.personId, user.app_metadata?.provider);
  return person.personId;
}
