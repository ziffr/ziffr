// The detail pages of the Installation panel (spec 0084 ticket B6; GLOSSARY: Installation Admin, User, Workspace, View
// Link, Feed, Webhook): for an Installation Admin, one person's account facts and one Workspace's, each with the
// Installation's audit lines about it. Account facts and counts only: never a Metric, value, note, comment, dashboard or
// deck, nor a View Link's, Feed's or Webhook's name, address or secret, and no member's name beyond a Workspace's Owners.
// The demo and Practice Workspaces are never read. Every read checks the Installation Admin first.
import { Forbidden } from "./actor";
import { db } from "./db";
import { assertInstallationAdmin, serverAdminAddresses, type InstallationActor } from "./installation-admins";
import { noRoles, rolesOfPeople, type RoleCounts, type UserStatus } from "./installation-users";
import { installationWorkspaces, type InstallationWorkspace } from "./installation-workspaces";
import { DEMO_WORKSPACE_ID } from "./team";
import { personBlocked } from "./user-block";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The most audit lines a detail page shows. */
export const DETAIL_AUDIT_LINES = 30;

/** One line of the Installation's audit about the page's subject: who (an Installation Admin's name as it was then), what, when. */
export type DetailAuditLine = { at: string; actorName: string; kind: string };

/** A person's account as an Installation Admin sees it. */
export type InstallationUserDetail = {
  userId: string; name: string | null; email: string | null; signedUpAt: string | null; lastSignInAt: string | null; status: UserStatus;
  installationAdmin: boolean; you: boolean;
  /** The Workspaces they own: name and id, never what it holds. Where they are Member or Guest no name is given (spec 0084:
   * only Owners' names are the operator's), only the counts in `roles`. */
  workspaces: { workspaceId: string; name: string; role: keyof RoleCounts }[];
  roles: RoleCounts;
  /** The Organisations they are an Organisation Admin of, with how many Workspaces and Admins each has. Empty on a
   * self-hosted Installation. */
  organisations: { organisationId: string; name: string; workspaces: number; admins: number; needsAdmin: boolean; canNameSuccessor: boolean }[];
  /** How many of each they made, over all their Workspaces; ended ones are not counted. */
  made: { viewLinks: number; webhooks: number; feeds: number };
  audit: DetailAuditLine[];
};

/** The audit lines about one subject (an account's or a Workspace's id), newest first. */
async function auditAbout(subject: string): Promise<DetailAuditLine[]> {
  const { data, error } = await db().from("installation_audit_events").select("at, actor_name, kind").like("subject", `${subject}%`).order("id", { ascending: false }).limit(DETAIL_AUDIT_LINES);
  if (error) throw new Error("The audit could not be read.");
  return (data ?? []).map((e) => ({ at: e.at as string, actorName: e.actor_name as string, kind: e.kind as string }));
}

/** The Organisations one person administers, with counts only. The implicit one of a self-hosted Installation is left out,
 * and so are Practice Workspaces in the count. */
async function organisationsAdministered(personId: string): Promise<InstallationUserDetail["organisations"]> {
  const { data, error } = await db().from("organisation_admins").select("organisations!inner(id, name, implicit)").eq("person_id", personId).eq("organisations.implicit", false);
  if (error) throw new Error("The Organisations could not be read.");
  const mine = (data ?? []).map((r) => r.organisations as unknown as { id: string; name: string }).sort((x, y) => x.name.localeCompare(y.name) || x.id.localeCompare(y.id));
  // Those where no other Admin counts (a blocked one does not), so an Installation Admin can name one.
  const { data: left, error: leftError } = await db().rpc("organisations_left_without_admin", { p_person: personId });
  if (leftError) throw new Error("The Organisations could not be read.");
  const needs = new Set(((left ?? []) as { organisation_id: string }[]).map((o) => o.organisation_id));
  // An Installation Admin names a successor only for someone who cannot act themselves.
  const blocked = needs.size > 0 && (await personBlocked(personId));
  return Promise.all(mine.map(async (o) => {
    const [ws, admins] = await Promise.all([
      db().from("workspaces").select("id", { count: "exact", head: true }).eq("organisation_id", o.id).is("practice_for", null).neq("id", DEMO_WORKSPACE_ID),
      db().from("organisation_admins").select("person_id", { count: "exact", head: true }).eq("organisation_id", o.id),
    ]);
    if (ws.error || admins.error) throw new Error("The Organisations could not be read.");
    return { organisationId: o.id, name: o.name, workspaces: ws.count ?? 0, admins: admins.count ?? 0, needsAdmin: needs.has(o.id), canNameSuccessor: blocked && needs.has(o.id) };
  }));
}

/** One account's facts, Workspaces with Roles, counts of what they made and the audit lines about them. Installation
 * Admins only; a malformed id, or an account that is gone, is "not found" (Forbidden), the same for both. */
export async function installationUserDetail(actor: InstallationActor, userId: string): Promise<InstallationUserDetail> {
  await assertInstallationAdmin(actor);
  if (typeof userId !== "string" || !UUID.test(userId)) throw new Forbidden();
  const { data: found, error } = await db().auth.admin.getUserById(userId);
  const u = found?.user;
  if (error || !u || u.is_anonymous) throw new Forbidden();
  const { data: person, error: personError } = await db().from("profiles").select("id, name, contact_workspace").eq("auth_user_id", userId).is("contact_workspace", null).maybeSingle();
  if (personError) throw new Error("The person could not be read.");
  const personId = (person?.id as string | undefined) ?? null;
  const blocked = Boolean(u.banned_until && new Date(u.banned_until).getTime() > Date.now());
  const named = serverAdminAddresses();
  let admin = Boolean(u.email && named.includes(u.email.toLowerCase()));
  let workspaces: InstallationUserDetail["workspaces"] = [];
  const made = { viewLinks: 0, webhooks: 0, feeds: 0 };
  if (personId) {
    const { data: a } = await db().from("installation_admins").select("person_id").eq("person_id", personId).maybeSingle();
    admin = admin || Boolean(a);
    const { data: member, error: memberError } = await db().from("memberships").select("workspace_id, role, workspaces!inner(name, practice_for)").eq("user_id", personId).is("workspaces.practice_for", null).neq("workspace_id", DEMO_WORKSPACE_ID);
    if (memberError) throw new Error("The Workspaces could not be read.");
    const all = (member ?? []).map((m) => ({ workspaceId: m.workspace_id as string, name: (m.workspaces as unknown as { name: string }).name, role: m.role as keyof RoleCounts }))
      .sort((x, y) => x.name.localeCompare(y.name) || x.workspaceId.localeCompare(y.workspaceId));
    workspaces = all.filter((w) => w.role === "owner");
    const ids = all.map((w) => w.workspaceId);
    if (ids.length) {
      const [links, hooks, feeds] = await Promise.all([
        db().from("view_links").select("id", { count: "exact", head: true }).eq("created_by", personId).is("revoked_at", null).in("workspace_id", ids),
        db().from("webhooks").select("id", { count: "exact", head: true }).eq("created_by", personId).is("owner_id", null).in("workspace_id", ids),
        db().from("feeds").select("person_id", { count: "exact", head: true }).eq("created_by", personId).is("deleted_at", null).in("workspace_id", ids),
      ]);
      if (links.error || hooks.error || feeds.error) throw new Error("The counts could not be read.");
      made.viewLinks = links.count ?? 0; made.webhooks = hooks.count ?? 0; made.feeds = feeds.count ?? 0;
    }
  }
  const roles = (personId && (await rolesOfPeople([personId])).get(personId)) || noRoles();
  return {
    userId, name: (person?.name as string | undefined) || null, email: u.email ?? null, signedUpAt: u.created_at ?? null, lastSignInAt: u.last_sign_in_at ?? null,
    status: blocked ? "blocked" : u.last_sign_in_at ? "active" : "never_signed_in", installationAdmin: admin, you: personId === actor.personId,
    workspaces, roles, organisations: personId ? await organisationsAdministered(personId) : [], made, audit: await auditAbout(userId),
  };
}

/** A Workspace as an Installation Admin sees it: its row of the list, with the audit lines about it. */
export type InstallationWorkspaceDetail = {
  workspace: InstallationWorkspace; limitsPinned: boolean; audit: DetailAuditLine[];
  /** Who administers its Organisation: name and address, account facts. Empty where there is no Organisation to show. */
  organisationAdmins: { name: string; email: string | null }[];
};

async function adminsOf(organisationId: string): Promise<InstallationWorkspaceDetail["organisationAdmins"]> {
  const { data, error } = await db().from("organisation_admins").select("profiles!inner(name, email)").eq("organisation_id", organisationId).order("created_at").order("person_id");
  if (error) throw new Error("The Organisation Admins could not be read.");
  return (data ?? []).map((r) => r.profiles as unknown as { name: string; email: string | null });
}

/** One Workspace's facts (as the list gives them) and the audit lines about it. Installation Admins only; a malformed id,
 * the demo, a Practice Workspace or a Workspace that is gone are all "not found" (Forbidden). */
export async function installationWorkspaceDetail(actor: InstallationActor, workspaceId: string): Promise<InstallationWorkspaceDetail> {
  await assertInstallationAdmin(actor);
  if (typeof workspaceId !== "string" || !UUID.test(workspaceId) || workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden();
  const { data: ws, error } = await db().from("workspaces").select("name, practice_for").eq("id", workspaceId).maybeSingle();
  if (error) throw new Error("The Workspace could not be read.");
  if (!ws || ws.practice_for) throw new Forbidden();
  const list = await installationWorkspaces(actor, { workspaceId });
  const row = list.rows[0];
  if (!row) throw new Forbidden();
  const [organisationAdmins, audit] = await Promise.all([row.organisation ? adminsOf(row.organisation.organisationId) : [], auditAbout(workspaceId)]);
  return { workspace: row, limitsPinned: list.limitsPinned, organisationAdmins, audit };
}
