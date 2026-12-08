// People Allowance (spec 0087 ticket 1c, D9 and A4; GLOSSARY: People Allowance, Organisation, Guest, Workspace Allowance): the most
// people an Organisation (on a self-hosted Installation: the Installation) may hold. A person counts once however many Workspaces they
// are in, as Owner, Admin or Member of a counted Workspace; a Guest, an invitation not yet accepted, the demo and Practice, Trial and
// cancelled Workspaces do not count (the database functions organisation_people_count and people_workspace_org say it once).
// The helpers here run at every place a person is added (acceptInvitation, setRole from Guest, deciding a join request, the Owner of a
// new or imported Workspace) and early when inviting; the database guard (trigger memberships_within_people_allowance, ZF453) is the
// second line. Making a Trial Workspace ordinary or reopening a cancelled one counts its people but is never refused, so it calls
// nothing here. What it never does: remove, lock or sign out anyone; over the allowance only adding waits. Nothing here returns
// anything but numbers. While the allowance is "no limit" nothing is ever refused. Asked about the role Guest, the helpers below
// check the Guest Allowance instead (guest-allowance.ts, ADR 0020), so every way in is checked against one of the two.
import { Refused } from "./actor";
import { db } from "./db";
import { freeAllowance } from "./free-allowances";
import { assertGuestRoomInWorkspace, withGuestRoom } from "./guest-allowance";
import { eachOrganisationOnSize, organisationFeatureAccess, resolveFeature, withoutCloud } from "./feature-access";
import { cloudEnabled } from "./cloud-api";

/** The database's code for a person refused by the People Allowance (trigger memberships_within_people_allowance). */
export const PEOPLE_ALLOWANCE_CODE = "ZF453";

const n = (v: number): string => v.toLocaleString("en-US");

/** The plain words for a person refused by the allowance; the same in the app and the API. Numbers only. */
export const peopleAllowanceRefusal = (count: number, allowance: number): string =>
  `This Ziffr may hold ${n(allowance)} ${allowance === 1 ? "person" : "people"} and has ${n(count)}. Nobody is removed. You can add someone again when it holds fewer than ${n(allowance)} or has a larger allowance.`;

/** The words shown in the invite form, before anything is sent. */
export const noRoomToInviteWords = (count: number, allowance: number): string => `No room for another person (${n(count)} of ${n(allowance)}).`;

/** Thrown when an Organisation holds its People Allowance: a Refused with the words above, which every screen already shows. */
export class PeopleAllowanceReached extends Refused {
  constructor(public count: number, public allowance: number, early = false, plain = false) {
    super(plain ? "No room for another person here. Ask whoever invited you." : early ? noRoomToInviteWords(count, allowance) : peopleAllowanceRefusal(count, allowance));
    this.name = "PeopleAllowanceReached";
  }

  /** The same refusal for someone who is not a member (yet): no headcount, so a stranger holding a link learns nothing about the size. */
  asPlain(): PeopleAllowanceReached { return new PeopleAllowanceReached(this.count, this.allowance, false, true); }
}

/** Whether a role is one that counts: Owner, Admin or Member. A Guest never does. */
export const countsAsPerson = (role: string): boolean => role === "owner" || role === "admin" || role === "member";

/** The allowance an Organisation has now, resolved from what Ziffr Cloud pushed for it, else the Installation's allowance
 * for an Organisation that is not paying (or no limit): null is no limit. */
export async function resolvePeopleAllowance(organisationId: string, now = new Date()): Promise<number | null> {
  const a = cloudEnabled()
    ? ((await organisationFeatureAccess(organisationId, "people", now)) ?? resolveFeature("people", { size: null, override: null }, now))
    : withoutCloud("people", now);
  // Nothing granted: the Installation's number for an Organisation that is not paying, if it set one (free-allowances.ts).
  if (a.source === "default") return (await freeAllowance(organisationId, "ZIFFR_DEFAULT_PEOPLE_ALLOWANCE")) ?? (a.value as number | null);
  return typeof a.value === "number" ? a.value : null;
}

async function store(organisationId: string, allowance: number | null): Promise<void> {
  // Written only when it differs, so a refresh before every check does not rewrite the row each time.
  const { data, error: readError } = await db().from("organisations").select("people_allowance").eq("id", organisationId).maybeSingle();
  if (readError) throw new Error("The People Allowance could not be saved.");
  if (data && (data.people_allowance as number | null) === allowance) return;
  const { error } = await db().from("organisations").update({ people_allowance: allowance }).eq("id", organisationId);
  if (error) throw new Error("The People Allowance could not be saved.");
}

/** Resolves the allowance again and stores the copy the database guard reads; returns it. Called on a Cloud push and before every
 * check, so a stale low stored value never refuses what the push allows. It resolves once more after writing: a push that landed
 * between the first resolve and the write would otherwise be overwritten by the older number. */
export async function refreshPeopleAllowance(organisationId: string): Promise<number | null> {
  let allowance = await resolvePeopleAllowance(organisationId);
  await store(organisationId, allowance);
  const again = await resolvePeopleAllowance(organisationId);
  if (again !== allowance) { allowance = again; await store(organisationId, allowance); }
  return allowance;
}

/** Who is about to be added: a person known by id, or an address an invitation is for (no person yet). */
export type PersonToAdd = { personId: string } | { email: string; inviterId: string } | null;

async function counted(organisationId: string): Promise<number> {
  const { data, error } = await db().rpc("organisation_people_count", { p_org: organisationId });
  if (error || typeof data !== "number") throw new Error("The people could not be counted.");
  return data;
}

/** Refuses (PeopleAllowanceReached) when one more person would exceed the Organisation's allowance. A person already counted in the
 * Organisation (through another Workspace) takes no further place and is never refused. `early` makes the invite-form words. */
export async function assertPeopleRoom(organisationId: string, who: PersonToAdd = null, early = false): Promise<void> {
  const allowance = await refreshPeopleAllowance(organisationId);
  if (allowance === null) return;
  if (who && "personId" in who) {
    const { data } = await db().rpc("organisation_person_counted", { p_org: organisationId, p_person: who.personId });
    if (data === true) return;
  } else if (who && "email" in who) {
    const { data } = await db().rpc("organisation_email_counted", { p_org: organisationId, p_email: who.email, p_inviter: who.inviterId });
    if (data === true) return;
  }
  const count = await counted(organisationId);
  if (count + 1 > allowance) throw new PeopleAllowanceReached(count, allowance, early);
}

/** The Organisation a Workspace's people count towards, or null when the Workspace is not a counted one (the demo, Practice, Trial, cancelled). */
async function countingOrganisation(workspaceId: string): Promise<string | null> {
  const { data, error } = await db().rpc("people_workspace_org", { p_workspace: workspaceId });
  if (error) throw new Error("The Workspace could not be read.");
  return (data as string | null) ?? null;
}

/** assertPeopleRoom for a person about to join a Workspace in `role` (for a Guest: the Guest Allowance); nothing for a Workspace that is not counted. */
export async function assertPeopleRoomInWorkspace(workspaceId: string, who: PersonToAdd, role: string, early = false): Promise<void> {
  if (role === "guest") return assertGuestRoomInWorkspace(workspaceId, who, early);
  if (!countsAsPerson(role)) return;
  const org = await countingOrganisation(workspaceId);
  if (org) await assertPeopleRoom(org, who, early);
}

/** Before an invitation or an invite link is made: refuses early, so the Owner is told before sending. The accept checks again. */
export async function assertRoomToInvite(workspaceId: string, role: string, email: string | null, inviterId: string): Promise<void> {
  // The address only earns the "already counted" exemption when the inviter shares a Workspace with that person: otherwise the
  // answer would tell whether an address is a member of a Workspace the inviter cannot see. The accept step exempts by person id.
  await assertPeopleRoomInWorkspace(workspaceId, email ? { email, inviterId } : null, role, true);
}

/** Runs one write that makes `personId` an Owner, Admin, Member or Guest of a Workspace (a PostgREST or rpc call returning
 * `{ error }`) behind the room check and the database guard. If the guard refuses, the allowance is resolved again and the write retried once;
 * a second refusal is the plain words. Other errors are returned as they came. */
export async function withPeopleRoom<R extends { error: { code?: string } | null }>(workspaceId: string, personId: string, role: string, write: () => PromiseLike<R>): Promise<R> {
  if (role === "guest") return withGuestRoom(workspaceId, personId, write);
  if (!countsAsPerson(role)) return write();
  const org = await countingOrganisation(workspaceId);
  if (!org) return write();
  await assertPeopleRoom(org, { personId });
  let r = await write();
  if (r.error?.code !== PEOPLE_ALLOWANCE_CODE) return r;
  await assertPeopleRoom(org, { personId });
  r = await write();
  if (r.error?.code === PEOPLE_ALLOWANCE_CODE) throw new PeopleAllowanceReached(await counted(org), (await resolvePeopleAllowance(org)) ?? 0);
  return r;
}

/** Every Organisation on a plan, again, after the plan changed (their grants have new numbers). */
export async function refreshPeopleAllowanceForSize(size: string): Promise<void> {
  await eachOrganisationOnSize(size, async (id) => { await refreshPeopleAllowance(id); });
}
