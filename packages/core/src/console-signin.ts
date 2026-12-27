// Console Sign-in (GLOSSARY: Console Sign-in, Second Factor): Ziffr vouches for a signed-in person to a management console
// that runs on the same server, so they need not sign in twice. Off unless the server names the console's address
// (ZIFFR_CONSOLE_URL) and a shared secret (ZIFFR_CONSOLE_SECRET); nothing a browser sends chooses where a code goes.
//
// The browser carries only a one-time code (256 random bits, stored as a SHA-256 hash, one minute, one use, bound to the
// console's address and to the console's PKCE S256 challenge). The console trades it server to server with the secret.
// Vouched for: an Owner or Admin of a Workspace whose session verified a code recently enough and who is not locked for wrong codes. What that lets them do is the
// console's to decide: it applies its own list of people to the address it is told.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { secondFactorLockedUntil } from "./admin-second-factor";
import { codeIsFresh, type Assurance } from "./admin-second-factor-rules";
import { DEMO_WORKSPACE_ID } from "./team";

/** How long a code can be traded, in seconds. */
export const CONSOLE_CODE_SECONDS = 60;

/** The console this server vouches to, or null while console sign-in is not set up (or set up wrongly). */
export function consoleSignIn(env: Record<string, string | undefined> = process.env): { url: string; secret: string } | null {
  const url = String(env.ZIFFR_CONSOLE_URL ?? "").trim();
  const secret = String(env.ZIFFR_CONSOLE_SECRET ?? "").trim();
  if (!url || url.length > 500 || secret.length < 32) return null;
  try {
    const at = new URL(url);
    const local = at.hostname === "localhost" || at.hostname === "127.0.0.1";
    if (!(at.protocol === "https:" || (at.protocol === "http:" && local)) || at.username || at.password || at.hash || at.search) return null;
  } catch {
    return null;
  }
  return { url, secret };
}

const sha256 = (value: string) => createHash("sha256").update(value).digest();

/** Owner or Admin of a real Workspace: not the demo, not a Practice Workspace, not the one Ziffr operations runs. */
export async function runsAWorkspace(personId: string): Promise<boolean> {
  const { data: rows, error } = await db().from("memberships").select("workspace_id").eq("user_id", personId).in("role", ["owner", "admin"]).limit(200);
  if (error) throw new Error("Memberships could not be read.");
  const ids = (rows ?? []).map((r) => r.workspace_id as string).filter((id) => id !== DEMO_WORKSPACE_ID);
  if (!ids.length) return false;
  const { data, error: failed } = await db().from("workspaces").select("id").in("id", ids).is("practice_for", null).eq("operations_workspace", false).limit(1);
  if (failed) throw new Error("Workspaces could not be read.");
  return Boolean(data?.length);
}

// The person as the console is told of them: only someone with a sign-in and a proven address.
async function signedInAddress(personId: string): Promise<string | null> {
  const { data } = await db().from("profiles").select("email, auth_user_id").eq("id", personId).maybeSingle();
  return data?.auth_user_id && data.email ? String(data.email).toLowerCase() : null;
}

/** Whom Ziffr may vouch for right now, and the address to name: an Owner or Admin with a sign-in, a fresh second factor
 * and no lock for wrong codes. The one rule for Console Sign-in and the Server Section. */
export async function vouchedFor(actor: { personId: string; assurance?: Assurance | null }): Promise<{ email: string } | { refused: "not_allowed" | "second_factor" | "locked" }> {
  const personId = String(actor?.personId ?? "").slice(0, 64);
  const email = personId && (await runsAWorkspace(personId)) ? await signedInAddress(personId) : null;
  if (!email) return { refused: "not_allowed" };
  if (!codeIsFresh(actor.assurance, "required")) return { refused: "second_factor" };
  if (await secondFactorLockedUntil(personId)) return { refused: "locked" };
  return { email };
}

/** What `issueConsoleCode` answers: where to send the browser, or why not. */
export type ConsoleCodeResult = { redirect: string } | { refused: "off" | "bad_request" | "not_allowed" | "second_factor" | "locked" };

/** Makes a one-time code for the signed-in person and says where the browser takes it. The actor's assurance comes from
 * the authentication service, never from the browser; `state` is handed back untouched for the console to match. */
export async function issueConsoleCode(actor: { personId: string; assurance?: Assurance | null }, request: { state?: unknown; codeChallenge?: unknown }, env: Record<string, string | undefined> = process.env): Promise<ConsoleCodeResult> {
  const settings = consoleSignIn(env);
  if (!settings) return { refused: "off" };
  const { state, codeChallenge } = request;
  if (typeof state !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(state) || typeof codeChallenge !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) return { refused: "bad_request" };
  const person = await vouchedFor(actor);
  if ("refused" in person) return person;
  const personId = actor.personId;
  const code = randomBytes(32).toString("base64url");
  // One code at a time per person, and nothing old is kept.
  await db().from("console_signin_codes").delete().lt("expires_at", new Date().toISOString());
  await db().from("console_signin_codes").delete().eq("person_id", personId);
  const { error } = await db().from("console_signin_codes").insert({
    code_hash: sha256(code).toString("hex"), person_id: personId, challenge: codeChallenge, audience: settings.url,
    expires_at: new Date(Date.now() + CONSOLE_CODE_SECONDS * 1000).toISOString(),
  });
  if (error) throw new Error("The sign-in code could not be stored.");
  const to = new URL(settings.url);
  to.searchParams.set("code", code);
  to.searchParams.set("state", state);
  return { redirect: to.toString() };
}

/** What the console learns about the person a code stood for. */
export type VouchedPerson = { email: string; role: "owner_or_admin"; aal: "aal2"; audience: string };

/** Trades a code, for the console alone: there is no acting person, the shared secret is the authority. Any wrong part
 * answers null and says nothing more; a code is gone once it was presented with the right secret. */
export async function exchangeConsoleCode(request: { secret?: unknown; code?: unknown; verifier?: unknown }, env: Record<string, string | undefined> = process.env): Promise<VouchedPerson | null> {
  const settings = consoleSignIn(env);
  const { secret, code, verifier } = request;
  if (!settings || typeof secret !== "string" || !timingSafeEqual(sha256(secret), sha256(settings.secret))) return null;
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(code) || typeof verifier !== "string" || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return null;
  // Deleting and reading in one statement: two trades of one code cannot both succeed.
  const { data, error } = await db().from("console_signin_codes").delete().eq("code_hash", sha256(code).toString("hex")).select("person_id, challenge, audience, expires_at").maybeSingle();
  if (error || !data) return null;
  if (new Date(data.expires_at as string).getTime() <= Date.now() || data.audience !== settings.url) return null;
  if (sha256(verifier).toString("base64url") !== data.challenge) return null;
  // Asked again, so a role taken away in between counts.
  const personId = data.person_id as string;
  const email = await signedInAddress(personId);
  if (!email || !(await runsAWorkspace(personId)) || (await secondFactorLockedUntil(personId))) return null;
  return { email, role: "owner_or_admin", aal: "aal2", audience: settings.url };
}
