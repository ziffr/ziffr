// "Set up Ziffr operations" for whoever holds the server, with no click (GLOSSARY: Installation, Installation Admin, Usage
// Feed, Starter Kit): the Workspace "Your Ziffr" of a named Installation Admin gets the operations Metrics and dashboard, filled
// at once and then nightly by the clock. Run inside the app container (usage-server-set-up-cli.ts); there is no HTTP route.
// The set-up itself is setUpUsage, the button's own operation, so it makes the button's checks. A server command has no sign-in
// session and so no second-factor code: where ZIFFR_ADMIN_MFA requires one, the command refuses and the button is the way.
import type { Actor } from "./actor";
import { Refused } from "./actor";
import { adminMfaSetting } from "./admin-second-factor-rules";
import { managedWorkspaces } from "./automation-setup";
import { db } from "./db";
import { isInstallationAdmin, serverAdminAddresses } from "./installation-admins";
import { usageRollupJob } from "./installation-usage";
import { createWorkspace } from "./page-data";
import { personByAddress } from "./person-by-address";
import { personBlocked, personBlockedIn } from "./user-block";
import { setUpUsage, usageSetUpCards } from "./usage-set-up";

/** The Workspace the command makes where none is named. */
export const OWN_WORKSPACE_NAME = "Your Ziffr";

/** What the command was asked to do. */
export type UsageSetUpRequest = { admin: string; workspaceName?: string };

/** What the command prints. */
export type UsageSetUpResult = {
  account?: { created: true };
  workspace?: { id: string; name: string; created: boolean };
  usage?: { dashboardId: number | null; created: boolean; lastFilledOn: string | null };
  check?: { ok: boolean; error?: string };
};

// What Auth may have switched on for the command to make an account. Only Google hands out addresses it has verified
// (PROVES_EMAIL in apps/web/src/lib/auth.ts); the others named here are Ziffr's own ways, not an outside provider.
const WAYS_WITHOUT_PROVIDER = ["email", "phone", "anonymous_users", "google"];
const SIGN_IN_FIRST = "Sign in once with that address by email link, then run this again.";

// Asks Auth itself what it has switched on, so no setting of the app has to agree with Auth's. No clear answer is a no.
async function onlyProvenProviders(): Promise<boolean> {
  try {
    const res = await fetch(`${process.env.SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "" }, signal: AbortSignal.timeout(10_000) });
    const settings = (await res.json()) as { external?: Record<string, unknown>; saml_enabled?: unknown };
    if (!res.ok || typeof settings.external?.email !== "boolean") return false;
    return !settings.saml_enabled && Object.entries(settings.external).every(([way, on]) => on === false || WAYS_WITHOUT_PROVIDER.includes(way));
  } catch {
    return false;
  }
}

// An address the server's settings name counts as an Installation Admin only once it has a sign-in (isInstallationAdmin),
// which a fresh server has none of. So the account is made here, for such an address only: no password, the address marked
// as confirmed. A later sign-in with that address joins this account, so it is made only where Auth has no provider on
// besides Google. An address the settings do not name gets nothing.
async function ensureSignIn(personId: string, email: string, out: UsageSetUpResult): Promise<void> {
  const { data: person, error } = await db().from("profiles").select("auth_user_id").eq("id", personId).maybeSingle();
  if (error || !person) throw new Error("The person could not be read.");
  if (person.auth_user_id) return;
  if (!(await onlyProvenProviders())) throw new Refused(`This command makes no account while Auth has a sign-in provider other than Google switched on, or does not say which it has. ${SIGN_IN_FIRST}`);
  const made = await db().auth.admin.createUser({ email, email_confirm: true });
  if (made.error || !made.data.user) throw new Refused("There is an account with that address that never finished signing in: sign in once, then run this again.");
  const linked = await db().from("profiles").update({ auth_user_id: made.data.user.id }).eq("id", personId).is("auth_user_id", null).select("id");
  if (linked.error || !linked.data?.length) {
    await db().auth.admin.deleteUser(made.data.user.id);
    throw new Error("The account could not be linked. Run it again.");
  }
  out.account = { created: true };
}

/** Makes what is missing (the sign-in account of an admin the server names, the Workspace, the operations set-up), filling `out`
 * step by step. Safe to run again. Returns the acting person. */
export async function setUpOwnZiffr(req: UsageSetUpRequest, out: UsageSetUpResult): Promise<Actor> {
  const name = (req.workspaceName ?? OWN_WORKSPACE_NAME).trim().slice(0, 80).trim();
  if (!name) throw new Refused("--workspace-name must not be empty.");
  if (adminMfaSetting() !== "off") throw new Refused("This Installation asks Installation Admins for a second factor, which a command cannot give. Sign in and press Set up Ziffr operations under Workspace, Settings, Usage.");
  const email = req.admin.trim().toLowerCase();
  const named = serverAdminAddresses().includes(email);
  const personId = await personByAddress(email, named);
  if (await personBlocked(personId)) throw new Refused("That person is blocked on this Installation.");
  if (named) await ensureSignIn(personId, email, out);
  if (!(await isInstallationAdmin({ personId }))) throw new Refused("That address is not an Installation Admin. Name it in ZIFFR_INSTALLATION_ADMINS, or claim the Installation with it first.");

  const found = (await managedWorkspaces(personId)).find((w) => w.role === "owner" && w.name === name);
  const id = found?.id ?? (await createWorkspace(personId, name));
  if (await personBlockedIn(personId, id)) throw new Refused("That person is blocked in this Organisation.");
  out.workspace = { id, name, created: !found };
  const actor: Actor = { personId, workspaceId: id, role: "owner" };

  const before = (await usageSetUpCards(actor)).find((c) => c.kind === "operations")?.done;
  // The first fill reads stored days, and a fresh Installation has none yet: count yesterday now, as the nightly job would.
  if (!before) await usageRollupJob();
  const { dashboardId } = await setUpUsage(actor, "operations");
  const after = (await usageSetUpCards(actor)).find((c) => c.kind === "operations")?.done;
  out.usage = { dashboardId, created: !before, lastFilledOn: after?.lastFilledOn ?? null };
  return actor;
}

/** Calls the nightly job as the clock does; answers the HTTP status. */
export type CallJob = () => Promise<number>;

/** Proves the nightly fill reaches this set-up: its last-filled day is cleared, the job is called, and the day must be back. */
export async function checkUsageFill(actor: Actor, call: CallJob): Promise<{ ok: boolean; error?: string }> {
  const mine = () => db().from("usage_set_ups").select("last_filled_on").eq("workspace_id", actor.workspaceId).eq("kind", "operations");
  const cleared = await db().from("usage_set_ups").update({ last_filled_on: null }).eq("workspace_id", actor.workspaceId).eq("kind", "operations");
  if (cleared.error) return { ok: false, error: "The set-up could not be read." };
  let status: number;
  try {
    status = await call();
  } catch (e) {
    return { ok: false, error: `The job could not be called: ${(e as Error).message}` };
  }
  if (status !== 200) return { ok: false, error: `The job answered HTTP ${status}: is ZIFFR_JOB_SECRET set for the app?` };
  const { data } = await mine().maybeSingle();
  if (!data?.last_filled_on) return { ok: false, error: "The job ran but did not fill this set-up; see the app's log." };
  return { ok: true };
}
