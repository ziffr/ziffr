// The Organisation (GLOSSARY: Organisation, Organisation Admin, Workspace; spec 0086 step 1, ticket #1960): who owns Workspaces
// and who administers it. An Organisation is a roster and a rule-setter, never a reader: nothing here returns a Metric, value,
// note, comment, dashboard or Thread, and being an Organisation Admin gives no Workspace Role, so every visibility rule (`visibleMetricIds`,
// Shares, Groups) still sees such a person as nobody in a Workspace they are not a member of. Invisible foundation: no screen,
// no API and no existing operation reads this yet. The tables are service role only.
import { assertNotMadeUp } from "./made-up-person";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { hostedByCloud } from "./installation-days";
import { isInstallationAdmin } from "./installation-admins";
import { personBlocked } from "./user-block";
import { recordAudit } from "./audit-log";
import { HIDDEN_CHARACTERS } from "./profile";
import { DEMO_WORKSPACE_ID } from "./team";

/** Whether this Installation is told it is hosted (installation_settings ZIFFR_HOSTED, read by the database too; absent means
 * self-hosted, which has one implicit Organisation and the operator as its Admin: spec 0086 decision 11). */
export async function installationIsHosted(): Promise<boolean> {
  const { data, error } = await db().from("installation_settings").select("value").eq("name", "ZIFFR_HOSTED").maybeSingle();
  if (error) throw new Error("The Installation could not be read.");
  return ["true", "1", "yes"].includes(String(data?.value ?? "").trim().toLowerCase());
}

/** The one implicit Organisation (the demo's, and on a self-hosted Installation everything's), made if missing. */
async function implicitOrganisation(): Promise<OrganisationSummary> {
  const { data, error } = await db().from("organisations").select("id, name").eq("implicit", true).order("created_at").order("id").limit(1).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  if (data) return { id: data.id as string, name: data.name as string };
  const made = await db().from("organisations").insert({ name: "Installation", implicit: true }).select("id, name").single();
  if (made.error || !made.data) throw new Error("The Organisation could not be made.");
  return { id: made.data.id as string, name: made.data.name as string };
}

/** A signed-in person acting for one Organisation. Made only by `organisationActor`, which has checked they administer it. */
export type OrganisationActor = { personId: string; organisationId: string };

/** The Organisation of a person: an id and a name, and nothing of what is inside its Workspaces. */
export type OrganisationSummary = { id: string; name: string };

/** One Organisation Admin as the roster shows them: who, and since when (a person id and a name, never their Workspaces). */
export type OrganisationAdminRow = { personId: string; name: string; since: string };

/** One Workspace of an Organisation as its roster lists it: id and name only, never what is inside. */
export type OrganisationWorkspaceRow = { id: string; name: string };

/** Makes a new Organisation with the person as its first Organisation Admin. */
export async function createOrganisation(person: { personId: string }, name: string): Promise<OrganisationSummary> {
  await assertNotMadeUp(person, "do that in a Showcase");
  const clean = name.trim().slice(0, 120);
  if (!clean) throw new Refused("An Organisation needs a name.");
  // A self-hosted Installation has its one implicit Organisation and no others.
  if (!(await installationIsHosted())) throw new Refused("This Installation has one Organisation; more are made only on a hosted Installation.");
  const { data, error } = await db().from("organisations").insert({ name: clean }).select("id, name").single();
  if (error || !data) throw new Error("The Organisation could not be made.");
  const { error: e2 } = await db().from("organisation_admins").insert({ organisation_id: data.id, person_id: person.personId });
  if (e2) {
    await db().from("organisations").delete().eq("id", data.id);
    throw new Error("The Organisation could not be made.");
  }
  return { id: data.id as string, name: data.name as string };
}

/** Makes an Organisation with the person as its first Admin ONLY IF they administer none to join, in one statement under a per-person
 * lock (two confirms at once make one). `id` is chosen by the caller so it can note it before the insert. Null when they already have one. */
export async function createFirstOrganisation(person: { personId: string }, name: string, id: string): Promise<OrganisationSummary | null> {
  await assertNotMadeUp(person, "do that in a Showcase");
  const clean = name.trim().slice(0, 120);
  if (!clean) throw new Refused("An Organisation needs a name.");
  if (!(await installationIsHosted())) throw new Refused("This Installation has one Organisation; more are made only on a hosted Installation.");
  const { data, error } = await db().rpc("create_first_organisation", { p_person: person.personId, p_name: clean, p_id: id });
  if (error) throw new Error("The Organisation could not be made.");
  return typeof data === "string" ? { id: data, name: clean } : null;
}

/** Deletes an Organisation (and its Admin rows) only while it holds no Workspace: used to take back one an import made. Never throws on "not empty". */
export async function deleteOrganisationIfEmpty(id: string): Promise<boolean> {
  const { count, error } = await db().from("workspaces").select("id", { count: "exact", head: true }).eq("organisation_id", id);
  if (error) throw new Error("The Organisation could not be read.");
  if (count) return false;
  await db().from("organisation_admins").delete().eq("organisation_id", id);
  const { error: e2 } = await db().from("organisations").delete().eq("id", id).eq("implicit", false);
  if (e2) throw new Error("The Organisation could not be deleted.");
  return true;
}

/** The person as an Organisation Admin of the Organisation, or Forbidden: the one check every Organisation operation starts with. */
export async function organisationActor(person: { personId: string }, organisationId: string): Promise<OrganisationActor> {
  // A blocked account is stopped here by a check, not only by the sign-in ban, whether it is an Admin by its own row or as the operator.
  if (await personBlocked(person.personId)) throw new Forbidden("Only an Organisation Admin may do that.");
  const { data, error } = await db().from("organisation_admins").select("person_id").eq("organisation_id", organisationId).eq("person_id", person.personId).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  if (!data) {
    // The operator (an Installation Admin) administers the implicit Organisation by being the operator: derived, nothing stored.
    // It gives them no Workspace Role, so they read no Workspace content through it either.
    const { data: org, error: e2 } = await db().from("organisations").select("implicit").eq("id", organisationId).maybeSingle();
    if (e2) throw new Error("The Organisation could not be read.");
    if (!org?.implicit || !(await isInstallationAdmin(person))) throw new Forbidden("Only an Organisation Admin may do that.");
    // An Organisation Block in this Organisation stops the operator too (blocked first, made an Installation Admin later, or a race with the
    // block). Fails closed: a read that fails refuses.
    const { data: blockRow, error: e3 } = await db().from("organisation_blocks").select("person_id").eq("organisation_id", organisationId).eq("person_id", person.personId).maybeSingle();
    if (e3) throw new Forbidden("Only an Organisation Admin may do that.");
    if (blockRow) throw new Forbidden("Only an Organisation Admin may do that.");
  }
  return { personId: person.personId, organisationId };
}

/** The Organisations a person administers, oldest first. Names only. */
export async function organisationsAdministeredBy(person: { personId: string }): Promise<OrganisationSummary[]> {
  const { data, error } = await db().from("organisation_admins").select("created_at, organisations(id, name)").eq("person_id", person.personId).order("created_at");
  if (error) throw new Error("The Organisations could not be read.");
  return (data ?? []).flatMap((r: Record<string, unknown>) => { const o = r.organisations as unknown as { id: string; name: string } | null; return o ? [{ id: o.id, name: o.name }] : []; });
}

/** The Organisation a new Workspace made by this person goes to: on a self-hosted Installation the implicit one; on a hosted one the one they chose when they administer it, else the oldest
 * they administer, else a new one made on the spot (named `fallbackName`). Does not make the Workspace; pass the id to it. */
export async function organisationForNewWorkspace(person: { personId: string }, fallbackName: string, chosenId?: string): Promise<string> {
  const hosted = await installationIsHosted();
  // The two signals must agree: a Ziffr Cloud deployment whose stored flag is missing would put customers into the implicit Organisation for good.
  if (!hosted && hostedByCloud(process.env as Record<string, string | undefined>)) throw new Error("This is a hosted Installation but ZIFFR_HOSTED is not set; write it first.");
  // Self-hosted: there is only the implicit Organisation, whoever creates the Workspace.
  if (!hosted) {
    const implicit = await implicitOrganisation();
    if (chosenId && chosenId !== implicit.id) throw new Forbidden("You do not administer that Organisation.");
    return implicit.id;
  }
  const mine = await organisationsAdministeredBy(person);
  if (chosenId) {
    if (!mine.some((o) => o.id === chosenId)) throw new Forbidden("You do not administer that Organisation.");
    return chosenId;
  }
  if (mine.length) return mine[0].id;
  return (await createOrganisation(person, fallbackName || "Organisation")).id;
}

/** The Organisation a Workspace belongs to, for a member of that Workspace who is not a Guest: id and name only. */
export async function organisationOfWorkspace(actor: { personId: string; workspaceId: string; role: "owner" | "admin" | "member" | "guest"; key?: undefined }): Promise<OrganisationSummary> {
  if (actor.key || actor.role === "guest") throw new Forbidden("A Guest does not see the Organisation.");
  return organisationOfWorkspaceId(actor.workspaceId);
}

/** The Organisation a Workspace belongs to, by Workspace id, no actor: the caller has already decided who may ask. Id and name only. */
export async function organisationOfWorkspaceId(workspaceId: string): Promise<OrganisationSummary> {
  const { data, error } = await db().from("workspaces").select("organisations(id, name)").eq("id", workspaceId).single();
  const o = (data?.organisations ?? null) as unknown as { id: string; name: string } | null;
  if (error || !o) throw new Error("The Organisation could not be read.");
  return { id: o.id, name: o.name };
}

/** The Organisation's Admins, for one of them. */
export async function listOrganisationAdmins(actor: OrganisationActor): Promise<OrganisationAdminRow[]> {
  await organisationActor(actor, actor.organisationId);
  const { data, error } = await db().from("organisation_admins").select("person_id, created_at, profiles(name)").eq("organisation_id", actor.organisationId).order("created_at");
  if (error) throw new Error("The Admins could not be read.");
  const rows = (data ?? []).map((r: Record<string, unknown>) => ({ personId: r.person_id as string, name: ((r.profiles as unknown as { name: string | null } | null)?.name) || "Someone", since: r.created_at as string }));
  const { data: org } = await db().from("organisations").select("implicit").eq("id", actor.organisationId).maybeSingle();
  if (!org?.implicit) return rows;
  // The implicit Organisation's Admins also include the operators (Installation Admins who have an account), by derivation.
  const { data: ops, error: e2 } = await db().from("installation_admins").select("person_id, added_at, profiles(name)").order("added_at");
  if (e2) throw new Error("The Admins could not be read.");
  const have = new Set(rows.map((r) => r.personId));
  for (const r of ops ?? []) if (!have.has(r.person_id as string)) rows.push({ personId: r.person_id as string, name: ((r.profiles as unknown as { name: string | null } | null)?.name) || "Someone", since: r.added_at as string });
  return rows;
}

/** The Organisation's Workspaces, for an Admin: id and name, nothing of what is inside (counts come with the roster screen, step 4). */
export async function listOrganisationWorkspaces(actor: OrganisationActor): Promise<OrganisationWorkspaceRow[]> {
  await organisationActor(actor, actor.organisationId);
  const { data, error } = await db().from("workspaces").select("id, name").eq("organisation_id", actor.organisationId).order("created_at");
  if (error) throw new Error("The Workspaces could not be read.");
  return (data ?? []).map((w: Record<string, unknown>) => ({ id: w.id as string, name: w.name as string }));
}

/** Makes another person an Organisation Admin. They must already hold a role (not Guest) in one of the Organisation's Workspaces:
 * an Admin never pulls an arbitrary person in. It gives them no Workspace Role and shows them no content. */
export async function addOrganisationAdmin(actor: OrganisationActor, personId: string): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  await organisationActor(actor, actor.organisationId);
  await assertCanBeOrganisationAdmin(actor.organisationId, personId);
  await insertOrganisationAdmin(actor.organisationId, personId);
}

/** Who may be made an Organisation Admin: a role (not Guest) in one of the Organisation's Workspaces, and an account that is not
 * blocked. Checks the person only: the caller has decided who may make one. */
export async function assertCanBeOrganisationAdmin(organisationId: string, personId: string): Promise<void> {
  // Practice Workspaces and the demo give nobody a place in the Organisation.
  const { data: ws, error } = await db().from("workspaces").select("id").eq("organisation_id", organisationId).is("practice_for", null).neq("id", DEMO_WORKSPACE_ID);
  if (error) throw new Error("The Workspaces could not be read.");
  const ids = (ws ?? []).map((w: Record<string, unknown>) => w.id as string);
  const { data: m, error: e2 } = ids.length
    ? await db().from("memberships").select("role").eq("user_id", personId).in("workspace_id", ids).in("role", ["owner", "admin", "member"]).limit(1)
    : { data: [], error: null };
  if (e2) throw new Error("The people could not be read.");
  if (!m?.length) throw new Refused("That person holds no role in this Organisation's Workspaces.");
  if (await personBlocked(personId)) throw new Refused("That person cannot be made an Admin at the moment.");
}

/** Writes the Admin row, after `assertCanBeOrganisationAdmin` and after the caller has decided that they may. */
export async function insertOrganisationAdmin(organisationId: string, personId: string): Promise<void> {
  // Under the Organisation's block lock: a person who is blocked (or blocked meanwhile) is never made an Admin.
  const { data: added, error: e3 } = await db().rpc("add_organisation_admin_unblocked", { p_org: organisationId, p_person: personId });
  if (e3) throw new Error("The Admin could not be added.");
  if (added !== true) throw new Refused("This person is blocked in the Organisation. Unblock them first.");
}

/** An Organisation Admin steps down. The last one cannot: another has to be made first. */
export async function leaveOrganisation(actor: OrganisationActor): Promise<void> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  const { data, error } = await db().rpc("organisation_admin_leave", { p_organisation: actor.organisationId, p_person: actor.personId });
  if (error) throw new Error("The Organisation could not be left.");
  if (data === "not_admin") throw new Forbidden("Only an Organisation Admin may do that.");
  if (data === "last") throw new Refused("You are the last Admin of this Organisation. Make someone else an Admin first.");
}

/** The most characters an Organisation's name may have. */
export const MAX_ORGANISATION_NAME = 80;

/** The name a new Organisation gets when it is made for a person: "<their name>'s Organisation", else "Your Organisation": also when
 * the name holds control or format characters (Cc, Cf), or is only the local part of their email address (what sign-in stores
 * when the provider gave no display name). The database applies the same rule when the first Owner joins
 * (organisation_default_name in the migrations) and marks whose name it used; this is the words the New-Workspace step shows before it. */
export function defaultOrganisationName(displayName: string | null | undefined, email?: string | null): string {
  const clean = String(displayName ?? "").trim();
  const fallback = "Your Organisation";
  if (!clean || /[\p{Cc}\p{Cf}]/u.test(clean) || clean.toLowerCase() === "new person") return fallback;
  if (email && clean.toLowerCase() === email.split("@")[0]!.trim().toLowerCase()) return fallback;
  return `${[...clean].slice(0, 60).join("")}'s Organisation`;
}

/** The last rename of an Organisation: the Admin's name and when. Only the Organisation's Admins are given it. */
export type OrganisationRename = { by: string; at: string };

/** The Organisation to show a rename card for: the Workspace's own, when the person may rename it (see `renameOrganisation`), else
 * null. Id, name and who renamed it last (null when nobody did, or that person was erased since). */
export async function organisationToRename(actor: { personId: string; workspaceId: string; key?: undefined }): Promise<(OrganisationSummary & { lastRename: OrganisationRename | null }) | null> {
  const org = await organisationOfWorkspaceId(actor.workspaceId);
  try { await mayRename(actor, org.id); } catch (e) { if (e instanceof Forbidden) return null; throw e; }
  // Read only after the check above: who renamed it is for the Organisation's Admins, never for a Workspace's members.
  const { data, error } = await db().from("organisations").select("renamed_at, profiles!organisations_renamed_by_fkey(name)").eq("id", org.id).single();
  if (error) throw new Error("The Organisation could not be read.");
  const by = (data.profiles as unknown as { name: string | null } | null)?.name;
  return { ...org, lastRename: by && data.renamed_at ? { by, at: String(data.renamed_at) } : null };
}

/** Who may rename: on a hosted Installation a person stored in the Organisation's organisation_admins (an Owner of a Workspace is
 * not thereby one) and never the implicit Organisation; on a self-hosted one only its single implicit Organisation, by its Admins,
 * which includes the Installation Admin (organisationActor). An Access Key never. */
async function mayRename(actor: { personId: string; key?: undefined }, organisationId: string): Promise<{ name: string }> {
  const no = () => new Forbidden("Only an Organisation Admin may do that.");
  if (actor.key || typeof organisationId !== "string" || organisationId.length > 64) throw no();
  const { data: org, error } = await db().from("organisations").select("name, implicit").eq("id", organisationId).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  if (!org) throw no();
  if ((await installationIsHosted()) === Boolean(org.implicit)) throw no();
  await organisationActor(actor, organisationId);
  return { name: String(org.name) };
}

/** Renames an Organisation. Allowed to its Organisation Admins, as `mayRename` says; the implicit Organisation only on a
 * self-hosted Installation. The name is trimmed, 1 to 80 characters, with no hidden characters. Recorded in the Audit Log of each
 * of its Workspaces (the Organisation has none of its own), without a person (an Admin of the Organisation may not be a member
 * there). Who did it is kept on the Organisation, for its Admins only; the database ends the name's being a default. */
export async function renameOrganisation(actor: { personId: string; key?: undefined }, organisationId: string, name: unknown): Promise<OrganisationSummary> {
  await assertNotMadeUp(actor, "do that in a Showcase");
  const org = await mayRename(actor, organisationId);
  if (typeof name !== "string" || HIDDEN_CHARACTERS.test(name)) throw new Refused("Give the Organisation a name without hidden characters.");
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) throw new Refused("Give the Organisation a name.");
  if ([...clean].length > MAX_ORGANISATION_NAME) throw new Refused(`Keep the name to ${MAX_ORGANISATION_NAME} characters.`);
  const before = String(org.name);
  if (before === clean) return { id: organisationId, name: clean };
  const { error: e2 } = await db().from("organisations").update({ name: clean, renamed_by: actor.personId, renamed_at: new Date().toISOString() }).eq("id", organisationId);
  if (e2) throw new Error("The name could not be saved.");
  const { data: ws } = await db().from("workspaces").select("id").eq("organisation_id", organisationId);
  for (const w of ws ?? []) await recordAudit(w.id as string, null, { kind: "organisation.renamed", object: { type: "workspace", id: w.id as string }, details: { from: before, to: clean } }, "An Organisation Admin");
  return { id: organisationId, name: clean };
}
