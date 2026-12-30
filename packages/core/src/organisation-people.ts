// The Organisation's people, for an Organisation Admin (GLOSSARY: Organisation, Organisation Admin, Allowance; spec 0114). Who works
// in the Organisation's Workspaces, in which role, how many Metrics each owns (a number, never a name or a value), who has been
// invited, and how much of each Allowance is used. Also appointing and stepping down, over the guards organisations.ts already has.
// Everything starts with the gate (organisation-gate.ts) and the Organisation Admin check, and nothing from another Organisation is read.
import { mailName } from "./mail-links";
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { resolveGuestAllowance } from "./guest-allowance";
import { assertInstallationAdmin, recordInstallationEventStrict, type InstallationActor } from "./installation-admins";
import { sendMail } from "./mail";
import { addOrganisationAdmin, assertCanBeOrganisationAdmin, insertOrganisationAdmin, leaveOrganisation, listOrganisationAdmins, organisationActor, type OrganisationActor } from "./organisations";
import { assertOrganisationAdminScreens } from "./organisation-gate";
import { writeOrganisationLog } from "./organisation-log";
import { organisationBlockedPerson } from "./organisation-block-state";
import { resolvePeopleAllowance } from "./people-allowance";
import { personBlocked } from "./user-block";
import { DEMO_WORKSPACE_ID } from "./team";
import { resolveWorkspaceAllowance } from "./workspace-allowance";

/** One person's place in one Workspace of the Organisation, with how many Metrics they own there (archived ones left out). */
export type OrganisationPersonWorkspace = { workspaceId: string; workspaceName: string; role: "owner" | "admin" | "member" | "guest"; metricsOwned: number };

/** One person of the Organisation as the list shows them. `blocked` is the Organisation Block (spec 0114), not the account-wide one. */
export type OrganisationPerson = { personId: string; name: string; email: string | null; blocked: boolean; isOrganisationAdmin: boolean; workspaces: OrganisationPersonWorkspace[] };

/** An invitation still waiting, with the Workspace and role it is for and who made it. */
export type OrganisationPendingInvitation = { email: string | null; workspaceId: string; workspaceName: string; role: string; invitedBy: string | null };

/** A block kept from a deleted account (spec 0114), known to the Admins by the name the person had then; `personId` is only what
 * lifting it takes. Never an address, and nothing that says whether somebody has signed up with it since. */
export type OrganisationDeletedBlock = { blockId: string; name: string; blockedAt: string; note: string | null };

/** One Allowance: `used` of `limit`; a null limit is no limit. */
export type OrganisationAllowanceUse = { used: number; limit: number | null };

/** What the people list returns: one page of people, the waiting invitations and the Allowance use. */
export type OrganisationPeopleList = {
  people: OrganisationPerson[];
  total: number;
  page: number;
  pageSize: number;
  invitations: OrganisationPendingInvitation[]; deletedBlocks: OrganisationDeletedBlock[];
  allowances: { people: OrganisationAllowanceUse; guests: OrganisationAllowanceUse; workspaces: OrganisationAllowanceUse };
};

const PAGE_SIZE = 25;
const MAX_SEARCH = 100;
const READ_PAGE = 1000; // the database's default row cap: a read of more rows has to go in pages

// A person's id: a uuid, with the short prefix some ids carry (profile ids are text; test fixtures use one). Checked on the server before
// it is used. What makes a person appointable is a sign-in, not the shape of the id (a Feed, a Contact or a made-up person has none).
const PERSON_ID = /^(?:[a-z]{1,8}-)?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads every row of a query in pages of `pageSize` (default the database's row cap), so a large Organisation is never cut short.
 * It reads on until an empty page: a deployment whose row cap is below `pageSize` returns short pages that are not the last.
 * `page` must give the same stable order each time (offset paging is not one snapshot). Throws on a read error. */
export async function readAllRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, pageSize = READ_PAGE): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; ) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw new Error("The people could not be read.");
    if (!data?.length) return rows;
    rows.push(...data);
    from += data.length; // by what came back, not by `pageSize`: a shorter page must not skip rows
  }
}

async function counted(fn: "organisation_people_count" | "organisation_guest_count" | "organisation_workspace_count", organisationId: string): Promise<number> {
  const { data, error } = await db().rpc(fn, { p_org: organisationId });
  if (error || typeof data !== "number") throw new Error("The Allowance use could not be read.");
  return data;
}

/** The people of the Organisation, for one of its Organisation Admins: paged, searchable by name or address. The demo, Practice and
 * Trial Workspaces are left out as the Allowances leave them out; Contacts without a login, made-up people, Access Keys and Feeds
 * are not people here. Metric names, values and last sign-in are never read. */
export async function listOrganisationPeople(actor: { personId: string; organisationId: string }, options: { search?: string; page?: number } = {}): Promise<OrganisationPeopleList> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  const search = String(options.search ?? "").trim().slice(0, MAX_SEARCH).toLowerCase();
  const page = Number.isInteger(options.page) && (options.page as number) >= 1 && (options.page as number) <= 10_000 ? (options.page as number) : 1;

  const { data: ws, error: wsError } = await db().from("workspaces").select("id, name").eq("organisation_id", admin.organisationId)
    .neq("id", DEMO_WORKSPACE_ID).is("practice_for", null).is("trial_ends_at", null).is("closed_because", null).order("created_at");
  if (wsError) throw new Error("The Workspaces could not be read.");
  const names = new Map((ws ?? []).map((w: Record<string, unknown>) => [w.id as string, w.name as string]));
  const ids = [...names.keys()];

  const [members, adminRows, pending, usedPeople, usedGuests, usedWorkspaces, limitPeople, limitGuests, limitWorkspaces] = await Promise.all([
    ids.length ? readAllRows((from, to) => db().from("memberships").select("user_id, workspace_id, role, profiles!inner(name, email, made_up_in)").in("workspace_id", ids).order("workspace_id").order("user_id").range(from, to)).then((data) => ({ data, error: null })) : Promise.resolve({ data: [], error: null }),
    listOrganisationAdmins(admin),
    ids.length ? db().from("invitations").select("email, role, workspace_id, created_by").in("workspace_id", ids).is("revoked_at", null).is("accepted_at", null).gt("expires_at", new Date().toISOString()).order("id", { ascending: false }).limit(200) : Promise.resolve({ data: [], error: null }),
    counted("organisation_people_count", admin.organisationId),
    counted("organisation_guest_count", admin.organisationId),
    counted("organisation_workspace_count", admin.organisationId),
    resolvePeopleAllowance(admin.organisationId),
    resolveGuestAllowance(admin.organisationId),
    resolveWorkspaceAllowance(admin.organisationId),
  ]);
  if (members.error || pending.error) throw new Error("The people could not be read.");

  type Joined = { name: string | null; email: string | null; made_up_in: string | null };
  const byPerson = new Map<string, OrganisationPerson>();
  const adminIds = new Set(adminRows.map((a) => a.personId));
  for (const m of (members.data ?? []) as unknown as { user_id: string; workspace_id: string; role: OrganisationPersonWorkspace["role"]; profiles: Joined | null }[]) {
    if (!m.profiles || m.profiles.made_up_in) continue;
    const entry = byPerson.get(m.user_id) ?? { personId: m.user_id, name: m.profiles.name || "Someone", email: m.profiles.email, blocked: false, isOrganisationAdmin: adminIds.has(m.user_id), workspaces: [] };
    entry.workspaces.push({ workspaceId: m.workspace_id, workspaceName: names.get(m.workspace_id) ?? "", role: m.role, metricsOwned: 0 });
    byPerson.set(m.user_id, entry);
  }
  const all = [...byPerson.values()]
    .filter((p) => !search || p.name.toLowerCase().includes(search) || (p.email ?? "").toLowerCase().includes(search))
    .sort((a, b) => a.name.localeCompare(b.name) || a.personId.localeCompare(b.personId));
  const shown = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Counts only: the owner and the Workspace of each live Metric of the people on this page, never its name or a value.
  if (shown.length) {
    const { data: blockRows, error: blockError } = await db().from("organisation_blocks").select("person_id").eq("organisation_id", admin.organisationId).in("person_id", shown.map((p) => p.personId));
    if (blockError) throw new Error("The blocks could not be read.");
    const blocked = new Set((blockRows ?? []).map((b) => b.person_id as string));
    for (const p of shown) p.blocked = blocked.has(p.personId);
    const owned = await readAllRows((from, to) => db().from("metrics").select("owner_id, workspace_id").in("workspace_id", ids).in("owner_id", shown.map((p) => p.personId)).is("archived_at", null).order("id").range(from, to));
    const tally = new Map<string, number>();
    for (const r of owned) { const k = `${r.owner_id}|${r.workspace_id}`; tally.set(k, (tally.get(k) ?? 0) + 1); }
    for (const p of shown) for (const w of p.workspaces) w.metricsOwned = tally.get(`${p.personId}|${w.workspaceId}`) ?? 0;
  }

  // Blocks kept from deleted accounts: not people of any Workspace, so listed apart or nobody could see or lift them.
  const { data: kept, error: keptError } = await db().from("organisation_blocks").select("person_id, block_id, taken_over, former_name, created_at, note")
    .eq("organisation_id", admin.organisationId).not("former_name", "is", null).order("created_at");
  if (keptError) throw new Error("The blocks could not be read.");
  // Only a deleted account is listed: one that is gone, or one whose block a later account took over (the entry stays the same, so
  // it says nothing about that). Only the block's own id leaves the server, never a person's.
  const blocked = (kept ?? []).map((b) => b.person_id as string);
  const living = new Set<string>();
  for (let i = 0; i < blocked.length; i += 100) {
    const { data: rows, error: unread } = await db().from("profiles").select("id").in("id", blocked.slice(i, i + 100)).is("erased_at", null);
    if (unread) throw new Error("The blocks could not be read.");
    for (const r of rows ?? []) living.add(r.id as string);
  }
  const listed = (kept ?? []).filter((b) => !byPerson.has(b.person_id as string) && (b.taken_over || !living.has(b.person_id as string)) && (!search || String(b.former_name).toLowerCase().includes(search)));
  // One entry per block, however many accounts hold it.
  const deletedBlocks = [...new Map(listed.map((b) => [b.block_id as string, b])).values()]
    .map((b) => ({ blockId: b.block_id as string, name: b.former_name as string, blockedAt: b.created_at as string, note: (b.note as string | null) ?? null }));

  const inviters = [...new Set((pending.data ?? []).map((i: Record<string, unknown>) => i.created_by as string | null).filter((x): x is string => !!x))];
  const inviterNames = new Map<string, string>();
  if (inviters.length) {
    const { data: who } = await db().from("profiles").select("id, name").in("id", inviters);
    for (const w of who ?? []) inviterNames.set(w.id as string, (w.name as string) || "Someone");
  }
  const invitations = (pending.data ?? []).map((i: Record<string, unknown>) => ({
    email: (i.email as string | null) ?? null, workspaceId: i.workspace_id as string, workspaceName: names.get(i.workspace_id as string) ?? "", role: i.role as string,
    invitedBy: i.created_by ? (inviterNames.get(i.created_by as string) ?? "Someone") : null,
  }));

  return {
    people: shown, total: all.length, page, pageSize: PAGE_SIZE, invitations, deletedBlocks,
    allowances: { people: { used: usedPeople, limit: limitPeople }, guests: { used: usedGuests, limit: limitGuests }, workspaces: { used: usedWorkspaces, limit: limitWorkspaces } },
  };
}

/** A person's name and email for a notice (the name falls back to "Someone"). */
export async function personFacts(id: string): Promise<{ name: string; email: string | null }> {
  const { data } = await db().from("profiles").select("name, email").eq("id", id).maybeSingle();
  return { name: (data?.name as string | null) || "Someone", email: (data?.email as string | null) ?? null };
}

/** The Organisation's name, for a notice. */
export async function organisationName(id: string): Promise<string> {
  const { data } = await db().from("organisations").select("name").eq("id", id).maybeSingle();
  return (data?.name as string | null) || "your Organisation";
}

/** `personFacts` for the words of an email: the name cleaned (mailName). Records keep the name as it is. */
export async function mailFacts(id: string): Promise<{ name: string; email: string | null }> {
  const facts = await personFacts(id);
  return { ...facts, name: mailName(facts.name) };
}

/** The Organisation's name for the words of an email, cleaned (mailName). */
export const mailOrganisationName = async (id: string): Promise<string> => mailName(await organisationName(id));

/** Tells a person by mail, best effort: an unsent mail never undoes the change it is about. */
export async function tell(to: string | null, subject: string, text: string): Promise<void> {
  if (!to) return;
  try { await sendMail({ to, subject, text }, null); } catch { /* mail not set up or refused: the log line still stands */ }
}

/** Makes a person an Organisation Admin (over addOrganisationAdmin's own rules), writes the Organisation Log, tells them and the other Admins. */
export async function appointOrganisationAdmin(actor: { personId: string; organisationId: string }, personId: string): Promise<void> {
  const admin: OrganisationActor = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  await makeAdmin(admin, personId);
}

/** A person who can be named at all: a sign-in of their own and not blocked in the Organisation. */
async function assertAppointable(organisationId: string, personId: string): Promise<void> {
  if (typeof personId !== "string" || !PERSON_ID.test(personId)) throw new Refused("Pick a person.");
  // Only a person with a sign-in can be appointed: a made-up person, a Contact, a Feed or any other pseudo-person has none. An unknown
  // id and one outside the Organisation get the same answer as someone holding no role here, so nobody learns who exists.
  const { data: target, error: targetError } = await db().from("profiles").select("auth_user_id, made_up_in").eq("id", personId).maybeSingle();
  if (targetError) throw new Error("The person could not be read.");
  if (!target || !target.auth_user_id || target.made_up_in) throw new Refused("That person holds no role in this Organisation's Workspaces.");
  if (await organisationBlockedPerson(organisationId, personId)) throw new Refused("This person is blocked in the Organisation. Unblock them first.");
}

/** The appointment itself, after the caller has decided that this Admin may make one here. */
async function makeAdmin(admin: OrganisationActor, personId: string): Promise<void> {
  await assertAppointable(admin.organisationId, personId);
  const before = (await listOrganisationAdmins(admin)).map((a) => a.personId);
  await addOrganisationAdmin(admin, personId);
  if (before.includes(personId)) return; // already an Admin: nothing changed, nothing to write or tell
  await announceAdmin(admin.organisationId, admin.personId, personId, before.filter((id) => id !== admin.personId));
}

/** Writes the Organisation Log line and tells the new Admin and the others. */
async function announceAdmin(organisationId: string, byPersonId: string, personId: string, others: string[]): Promise<void> {
  await writeOrganisationLog({ organisationId, kind: "Admin added", actorId: byPersonId, subjectPersonId: personId });
  const [by, they, org] = await Promise.all([mailFacts(byPersonId), mailFacts(personId), mailOrganisationName(organisationId)]);
  await tell(they.email, `${by.name} made you an Organisation Admin of ${org}`,
    `${by.name} has made you an Organisation Admin of ${org} on Ziffr. You can see who works in ${org}'s Workspaces and ask for people to be added or removed. You cannot read what is in them.`);
  for (const id of others) {
    const other = await personFacts(id);
    await tell(other.email, `${they.name} is now an Organisation Admin of ${org}`, `${by.name} has made ${they.name} an Organisation Admin of ${org} on Ziffr.`);
  }
}

/** The signed-in person as such, with no Workspace needed: someone removed from their last one can still name a successor. */
export type SelfActor = Pick<Actor, "personId" | "workspaceId" | "key">;

/** The person themself, signed in and not blocked: a key never learns who works in an Organisation. */
async function assertSelf(actor: SelfActor): Promise<void> {
  if (!actor?.personId || actor.key || (await personBlocked(actor.personId))) throw new Forbidden("Only you can delete your account.");
}

/** The Organisations (names only) the acting person is the last Admin of, though they still have Workspaces. */
export async function myOrganisationsNeedingAdmin(actor: SelfActor): Promise<{ organisationId: string; name: string }[]> {
  await assertSelf(actor);
  return organisationsLeftWithoutAdmin(actor.personId);
}

/** Who could be made an Organisation Admin of one Organisation: people with a sign-in, not blocked, who are an Owner, Admin or
 * Member of one of its Workspaces. Names; an address only where two names are the same, to tell them apart. */
async function successorCandidates(organisationId: string, notPersonIds: string[]): Promise<AdminSuccessors["people"]> {
  const rows = await readAllRows((from, to) => db().from("memberships").select("user_id, profiles!inner(name, email, auth_user_id, made_up_in), workspaces!inner(organisation_id, practice_for)")
    .eq("workspaces.organisation_id", organisationId).is("workspaces.practice_for", null).neq("workspace_id", DEMO_WORKSPACE_ID)
    .in("role", ["owner", "admin", "member"]).order("workspace_id").order("user_id").range(from, to));
  const { data: blocks, error } = await db().from("organisation_blocks").select("person_id").eq("organisation_id", organisationId);
  if (error) throw new Error("The blocks could not be read.");
  const blocked = new Set((blocks ?? []).map((b) => b.person_id as string));
  const found = new Map<string, { personId: string; name: string; email: string | null }>();
  for (const r of rows as unknown as { user_id: string; profiles: { name: string | null; email: string | null; auth_user_id: string | null; made_up_in: string | null } }[]) {
    if (!r.profiles.auth_user_id || r.profiles.made_up_in || blocked.has(r.user_id) || notPersonIds.includes(r.user_id)) continue;
    found.set(r.user_id, { personId: r.user_id, name: r.profiles.name || "Someone", email: r.profiles.email });
  }
  const ids = [...found.keys()];
  for (let i = 0; i < ids.length; i += 20) {
    const batch = ids.slice(i, i + 20);
    const out = await Promise.all(batch.map((id) => personBlocked(id)));
    batch.forEach((id, n) => { if (out[n]) found.delete(id); });
  }
  const names = new Map<string, number>();
  for (const p of found.values()) names.set(p.name, (names.get(p.name) ?? 0) + 1);
  return [...found.values()].map((p) => ({ ...p, email: names.get(p.name)! > 1 ? p.email : null })).sort((a, b) => a.name.localeCompare(b.name) || a.personId.localeCompare(b.personId));
}

/** Who the acting person could make an Organisation Admin before deleting their account, per Organisation they are the last
 * Admin of. Read only when they ask to name one. No Admin screens are needed: without this, an Organisation that has none
 * could never let its last Admin go (spec 0086 decision 12). */
export async function adminSuccessors(actor: SelfActor): Promise<AdminSuccessors[]> {
  const found: AdminSuccessors[] = [];
  for (const org of await myOrganisationsNeedingAdmin(actor)) found.push({ ...org, people: await successorCandidates(org.organisationId, [actor.personId]) });
  return found;
}

/** Makes `personId` an Organisation Admin beside the acting person, only where the acting person is the last one of an
 * Organisation that still has Workspaces (`adminSuccessors`). Same rules, Log entry and emails as appointing. */
export async function appointAdminSuccessor(actor: SelfActor, organisationId: string, personId: string): Promise<void> {
  await assertSelf(actor);
  refuseInDemo(actor);
  const org = (await organisationsLeftWithoutAdmin(actor.personId)).find((o) => o.organisationId === organisationId);
  if (!org) throw new Refused("You are not the only Admin of that Organisation any more. Reload the page.");
  await makeAdmin(await organisationActor({ personId: actor.personId }, org.organisationId), personId);
}

/** The person behind an account on the Installation user page, and the Organisation of theirs that has no other Admin. Only
 * where that person cannot act (blocked): one who can names a successor themselves (spec 0086 decision 12). */
async function installationSuccessorContext(actor: InstallationActor, userId: string, organisationId: string): Promise<{ personId: string; organisationId: string }> {
  await assertInstallationAdmin(actor);
  if (typeof userId !== "string" || !UUID.test(userId) || typeof organisationId !== "string" || !UUID.test(organisationId)) throw new Forbidden();
  const { data: person, error } = await db().from("profiles").select("id").eq("auth_user_id", userId).is("contact_workspace", null).maybeSingle();
  if (error) throw new Error("The person could not be read.");
  if (!person) throw new Forbidden();
  const org = (await organisationsLeftWithoutAdmin(person.id as string)).find((o) => o.organisationId === organisationId);
  if (!org) throw new Refused("That Organisation has another Admin, or no Workspaces that need one. Reload the page.");
  if (!(await personBlocked(person.id as string))) throw new Refused("They can still name another Organisation Admin themselves.");
  return { personId: person.id as string, organisationId: org.organisationId };
}

/** Who an Installation Admin may name as Organisation Admin in place of a sole one: names only, no content. */
export async function installationSuccessorCandidates(actor: InstallationActor, userId: string, organisationId: string): Promise<AdminSuccessors["people"]> {
  const at = await installationSuccessorContext(actor, userId, organisationId);
  return successorCandidates(at.organisationId, [at.personId, actor.personId]); // never the Installation Admin themselves
}

/** An Installation Admin names another Organisation Admin where the User is the only one left who counts (they are blocked, or
 * cannot do it themselves), and never themselves. Audited; same eligibility rules, Organisation Log entry and emails as
 * appointing. */
export async function installationNameSuccessor(actor: InstallationActor, userId: string, organisationId: string, personId: string): Promise<void> {
  const at = await installationSuccessorContext(actor, userId, organisationId);
  if (personId === actor.personId) throw new Refused("You cannot name yourself. Pick another person.");
  await assertAppointable(at.organisationId, personId);
  await assertCanBeOrganisationAdmin(at.organisationId, personId);
  // The line first: nobody is made an Admin from here without one.
  // Ids only, in this order: the account it was done for, the Organisation, the new Admin's account (no name stays behind a deletion).
  const { data: named, error: unread } = await db().from("profiles").select("auth_user_id").eq("id", personId).single();
  if (unread) throw new Error("The person could not be read.");
  await recordInstallationEventStrict(actor.personId, "organisation.admin_named", `${userId} ${at.organisationId} ${named.auth_user_id as string}`);
  await insertOrganisationAdmin(at.organisationId, personId);
  const { data: admins, error } = await db().from("organisation_admins").select("person_id").eq("organisation_id", at.organisationId);
  if (error) throw new Error("The Admins could not be read.");
  await announceAdmin(at.organisationId, actor.personId, personId, (admins ?? []).map((a) => a.person_id as string).filter((id) => id !== personId));
}

async function organisationsLeftWithoutAdmin(personId: string): Promise<{ organisationId: string; name: string }[]> {
  const { data, error } = await db().rpc("organisations_left_without_admin", { p_person: personId });
  if (error) throw new Error("Your Organisations could not be read.");
  return ((data ?? []) as { organisation_id: string; name: string }[]).map((o) => ({ organisationId: o.organisation_id, name: o.name }));
}

/** One Organisation that needs another Admin, and the people who could be one. */
export type AdminSuccessors = { organisationId: string; name: string; people: { personId: string; name: string; email: string | null }[] };

/** The person steps down as Organisation Admin (the last one cannot), writes the Organisation Log and tells the other Admins. */
export async function stepDownOrganisationAdmin(actor: { personId: string; organisationId: string }): Promise<void> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  const others = (await listOrganisationAdmins(admin)).filter((a) => a.personId !== admin.personId);
  await leaveOrganisation(admin);
  await writeOrganisationLog({ organisationId: admin.organisationId, kind: "Admin left", actorId: admin.personId, subjectPersonId: admin.personId });
  const [me, org] = await Promise.all([mailFacts(admin.personId), mailOrganisationName(admin.organisationId)]);
  for (const o of others) {
    const other = await personFacts(o.personId);
    await tell(other.email, `${me.name} stepped down as Organisation Admin of ${org}`, `${me.name} has stepped down as an Organisation Admin of ${org} on Ziffr.`);
  }
}

