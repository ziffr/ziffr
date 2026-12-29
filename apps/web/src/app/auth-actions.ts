"use server";
// Signing in and out (ADR 0003): an email with a link and a Sign-in Code, or one of the providers that are set up.
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { claimSignInCodeTry, claimSignInLink, networkAddress } from "@ziffr/core/sign-in-limits";
import { takeSignInCode } from "@ziffr/core/sign-in-codes";
import { neverRouted } from "@ziffr/core/practice";
import { showcaseOnly } from "@ziffr/core/showcase-switch";
import { forBrowser } from "@/lib/auth-settings";
import { authClient, currentSessionClaim, DEMO_COOKIE, demoOnly, sessionUser, personFor, signedIn } from "@/lib/auth";
import { atAdminAddress } from "@/lib/installation";
import { endAdminSession } from "@ziffr/core/admin-session";
import { acceptInvitation, invitationFor, requestToJoin } from "@ziffr/core/invitations";
import { removeNewAccount } from "@ziffr/core/new-account";
import { isMemberOf } from "@ziffr/core/page-data";
import { currentActor, WORKSPACE_COOKIE } from "@/lib/viewer";
import { endTrialNow as coreEndTrialNow } from "@ziffr/core/trial-end";
import { safeNext, enabledProviders, type Provider } from "@/lib/sign-in";
import { signInBase } from "@/lib/sign-in-base";
import { turnstilePassed } from "@/lib/turnstile";
import { finishSignIn } from "@/lib/finish-sign-in";
import { attempt, forPeople } from "@/lib/action-result";
import { UNEXPECTED } from "@/lib/action-error";

const TOO_MANY = "Too many links asked for. Wait a minute and try again.";
const DEMO_ONLY = "Signing in is off here: this Ziffr is a public demo.";
const SHOWCASE_ONLY_SIGN_IN = "Signing in by email or with a provider is off here: this Ziffr holds Showcases only. Use the link you were given.";
const BOT_CHECK = "The check against bots did not pass. Try it again.";
const WRONG_CODE = "That code did not work. Check it, or ask for a new email.";
const TOO_MANY_TRIES = "Too many tries. Use the link in the email, or try again later.";

// Both return what went wrong instead of throwing it: a production build replaces a thrown message with a generic
// one ("An error occurred in the Server Components render"), and the person would never learn why.

/** Sends a sign-in link to the address; the same message whether or not an account exists. */
export async function sendSignInLink(email: string, next?: string, check?: string): Promise<{ error: string } | void> {
  // The login page shows no form in a demo-only Ziffr; this holds for a call made without it. Auth refuses new
  // accounts there too (GOTRUE_DISABLE_SIGNUP, docker/init.mjs).
  if (demoOnly()) return { error: DEMO_ONLY };
  // Showcases only: no sign-up and no mailed link (spec 0101 decision 30); a Builder signs in with a one-time link.
  if (showcaseOnly()) return { error: SHOWCASE_ONLY_SIGN_IN };
  const address = String(email ?? "").trim().toLowerCase();
  // An address that can never be routed (a made-up person's, spec 0063) is refused before the auth service is asked.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || neverRouted(address)) return { error: "Enter a valid email address." };
  // The check against bots, where it is set up (spec 0021): verified with Cloudflare before anything is counted or sent.
  const place = networkAddress(await headers());
  if (!(await turnstilePassed(check, place))) return { error: BOT_CHECK };
  // Ziffr's own limit first (spec 0009), with the message a Supabase limit gives: the same whether or not the
  // address has an account.
  if (!(await claimSignInLink(address, place))) return { error: TOO_MANY };
  const { error } = await (await authClient()).auth.signInWithOtp({
    email: address,
    options: { emailRedirectTo: `${signInBase(await headers())}/auth/callback?next=${encodeURIComponent(safeNext(next))}` },
  });
  if (error) return { error: error.status === 429 ? TOO_MANY : "The link could not be sent. Try again." };
}

/** Signs in with the Sign-in Code from the email; the link of that email is used up with it. One answer for a wrong,
 * used or old code and for an address without an account. No check against bots here, as with the link: it was passed
 * when the email was asked for, and tries are counted. The code is never logged. */
export async function verifySignInCode(email: string, code: string, next?: string): Promise<{ error: string } | { to: string }> {
  if (demoOnly()) return { error: DEMO_ONLY };
  if (showcaseOnly()) return { error: SHOWCASE_ONLY_SIGN_IN };
  const address = String(email ?? "").trim().toLowerCase().slice(0, 254);
  const token = String(code ?? "").slice(0, 20).replace(/\s/g, "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || !/^\d{6}$/.test(token)) return { error: WRONG_CODE };
  const head = await headers();
  if (!(await claimSignInCodeTry(address, networkAddress(head)))) return { error: TOO_MANY_TRIES };
  const auth = (await authClient()).auth;
  // The code is Ziffr's own; what it stands for is the token of the link in the same email, taken once.
  const taken = await takeSignInCode(address, token);
  if (!taken) return { error: WRONG_CODE };
  const { data, error } = await auth.verifyOtp({ token_hash: taken.tokenHash, type: taken.type });
  if (error || !data.session) return { error: error?.status === 429 ? TOO_MANY_TRIES : WRONG_CODE };
  if (!(await finishSignIn(head, data.session.access_token, data.user))) {
    await auth.signOut().catch(() => {});
    return { error: "Signing in did not work. Ask for a new email." };
  }
  // Signing in ends a demo visit.
  (await cookies()).delete(DEMO_COOKIE);
  return { to: safeNext(next) };
}

/** Starts signing in with a provider; only providers that are set up are accepted. */
export async function signInWith(provider: Provider, next?: string, check?: string): Promise<{ error: string } | void> {
  if (demoOnly()) return { error: DEMO_ONLY };
  if (showcaseOnly()) return { error: SHOWCASE_ONLY_SIGN_IN };
  // The same check against bots as for a link (spec 0021): a provider account makes a trial too.
  if (!(await turnstilePassed(check, networkAddress(await headers())))) return { error: BOT_CHECK };
  if (!enabledProviders().includes(provider)) return { error: "This way of signing in is not set up." };
  const { data, error } = await (await authClient()).auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${signInBase(await headers())}/auth/callback?next=${encodeURIComponent(safeNext(next))}` },
  });
  if (error || !data.url) return { error: "Could not start signing in. Try again." };
  redirect(forBrowser(data.url));
}

/** Ends this browser's sign-in; where it leads afterwards is the caller's. */
async function endSignIn() {
  // At the Admin Address the Admin session ends in our table too, with a line in the audit (spec 0084 B2b).
  const user = await sessionUser();
  if (user && (await atAdminAddress())) await endAdminSession(await currentSessionClaim(), user.id).catch(() => {});
  await (await authClient()).auth.signOut();
  (await cookies()).delete(WORKSPACE_COOKIE);
}

export async function signOut() {
  await endSignIn();
  redirect("/login");
}

/** Carries the invited address over to the sign-in page, for one reading there. It holds the address itself, so a
 * cookie somebody forges shows nothing they did not write themselves. */
const INVITED_COOKIE = "ziffr_invited";

/** "Sign in as the invited address": signs out and comes back to this Invitation. The token is the only thing taken
 * from the browser, and only in its own shape, so the way back is never somewhere else. The address is carried over only
 * for someone who is signed in with another one; the link alone never tells it on the sign-in page. */
export async function signInAsInvited(token: string) {
  const invite = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? token : null;
  const who = invite ? await signedIn() : null;
  const info = invite && who ? await invitationFor(invite, who.verifiedEmail) : null;
  await endSignIn();
  if (info?.usable && info.forEmail && info.forEmail !== who?.verifiedEmail) {
    (await cookies()).set(INVITED_COOKIE, JSON.stringify([invite, info.forEmail]), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 300 });
  }
  redirect(invite ? `/login?next=${encodeURIComponent(`/invite/${invite}`)}` : "/login");
}

/** The address carried over for this Invitation, once: reading it removes it. Empty for a plain visit. */
export async function takeInvitedAddress(next: string): Promise<string> {
  const jar = await cookies();
  const value = jar.get(INVITED_COOKIE)?.value;
  if (!value) return "";
  jar.delete(INVITED_COOKIE);
  try {
    const [token, address] = JSON.parse(value) as unknown[];
    return next === `/invite/${String(token)}` && typeof address === "string" ? address.slice(0, 254) : "";
  } catch {
    return "";
  }
}

/** "No, delete this account": only the account this very sign-in made, and only while it is empty (the core decides).
 * Whose it is comes from the verified sign-in; the browser sends nothing. */
export async function deleteNewAccount() {
  return attempt(async () => {
    if (demoOnly() || showcaseOnly()) redirect("/login");
    const who = await signedIn();
    if (!who) redirect("/login");
    await removeNewAccount({ personId: who.personId }, await currentSessionClaim());
    await endSignIn();
    redirect("/login");
  });
}

/** Signs the person out and back to the sign-in page, which returns them to the Server Section: it asks for a sign-in from
 * the last 8 hours. */
export async function signInAgainForServer() {
  const user = await sessionUser();
  if (user && (await atAdminAddress())) await endAdminSession(await currentSessionClaim(), user.id).catch(() => {});
  await (await authClient()).auth.signOut();
  redirect("/login?next=%2Fserver");
}

/** Signs the person out and back to the sign-in page, which returns them to the Installation page they asked for: without
 * an Admin Address those pages ask for a sign-in from the last 8 hours. `path` is from the browser: only a panel path. */
export async function signInAgainForInstallation(path: string) {
  await (await authClient()).auth.signOut();
  const next = typeof path === "string" && /^\/installation(\/[A-Za-z0-9_%/-]*)?$/.test(path) ? path : "/installation";
  redirect(`/login?next=${encodeURIComponent(next)}`);
}

/** Signs the person out and back to the sign-in page, which returns them to the Feed Proposal: confirming it asks for a
 * sign-in from the last 8 hours. */
export async function signInAgainForFeedProposal(id: number) {
  await (await authClient()).auth.signOut();
  redirect(`/login?next=${encodeURIComponent(`/actions/feed/${Math.trunc(Number(id)) || 0}`)}`);
}

/** Signs the Owner out and back to the sign-in page, which returns them to the Workspace Export page: a Workspace
 * Export asks for a sign-in from the last 10 minutes (spec 0040), and signing in is what makes one. */
export async function signInAgainForExport() {
  await (await authClient()).auth.signOut();
  redirect(`/login?next=${encodeURIComponent("/settings/export")}`);
}

/** Signs the person out and back to the sign-in page, which returns them to Download my data: it asks for a sign-in from
 * the last 10 minutes. */
export async function signInAgainForMyData() {
  await (await authClient()).auth.signOut();
  redirect(`/login?next=${encodeURIComponent("/my-data")}`);
}

/** Signs an Organisation Admin out and back to the sign-in page, which returns them to the Where used tab of the Metric:
 * the structure view asks for a sign-in from the last 10 minutes. */
export async function signInAgainForStructure(slug: string) {
  await (await authClient()).auth.signOut();
  redirect(`/login?next=${encodeURIComponent(`/metrics/${encodeURIComponent(String(slug))}?tab=where-used`)}`);
}

/** Switches to another of the person's workspaces. `promotion` returns to Promotions with that comparison asked for: the
 * path is fixed here and the browser only gives its query. */
export async function switchWorkspace(id: string, promotion?: { to?: string; kind?: string; part?: string }) {
  return attempt(async () => {
    const user = await sessionUser();
    if (!user) redirect("/login");
    const person = await personFor(user);
    if (!(await isMemberOf(person, String(id)))) throw new Error("You are not in that workspace.");
    const jar = await cookies();
    jar.set(WORKSPACE_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
    jar.delete(DEMO_COOKIE);
    const query = new URLSearchParams();
    for (const key of ["to", "kind", "part"] as const) if (promotion?.[key]) query.set(key, String(promotion[key]));
    redirect(promotion ? `/settings/promotions?${query}` : "/");
  });
}

/** The signed-in person accepts an invitation and opens the workspace. */
export async function acceptInvite(token: string) {
  return attempt(async () => {
    const who = await signedIn();
    if (!who) redirect("/login");
    const ws = await acceptInvitation(who, String(token ?? ""));
    const jar = await cookies();
    jar.set(WORKSPACE_COOKIE, ws, { httpOnly: true, sameSite: "lax", path: "/" });
    jar.delete(DEMO_COOKIE);
    redirect("/");
  });
}

/** Asks to join a workspace of the person's company domain; an Owner or Admin decides. */
export async function askToJoin(workspaceId: string) {
  return attempt(async () => {
    const who = await signedIn();
    if (!who) redirect("/login");
    await requestToJoin(who, String(workspaceId ?? ""));
  });
}

/** The Owner ends this Trial Workspace now (spec 0021): it is deleted with everything in it. They are signed out when
 * their account went with it, and go Home when they belong to another Workspace (spec 0072). */
export async function endMyTrial(): Promise<{ error: string } | void> {
  let accountKept = false;
  try {
    ({ accountKept } = await coreEndTrialNow(await currentActor()));
  } catch (e) {
    // Only the core's refusals say why; a database or programming error is logged and answered with one line.
    const words = forPeople(e);
    if (words === null) console.error("Ending a trial failed:", e);
    return { error: words ?? UNEXPECTED };
  }
  if (!accountKept) await (await authClient()).auth.signOut();
  (await cookies()).delete(WORKSPACE_COOKIE);
  redirect(accountKept ? "/" : "/login");
}
