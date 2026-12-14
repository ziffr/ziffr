// Guest Allowance (ADR 0020; GLOSSARY: Guest Allowance, People Allowance, Guest, Contact, Organisation): the most Guests an
// Organisation (on a self-hosted Installation: the Installation) may hold. A Guest counts once however many Workspaces they are in;
// someone who is an Owner, Admin or Member anywhere in the Organisation counts in the People Allowance instead. Contacts, invitations
// not yet accepted, and the demo, Practice, Trial and cancelled Workspaces do not count. It follows the People Allowance
// (people-allowance.ts), whose helpers call these when the role is Guest, so every place that checks one checks the other; the
// database guard (trigger memberships_within_guest_allowance, ZF454) is the second line. Over the allowance only adding waits.
// Nothing here returns anything but numbers.
import { Refused } from "./actor";
import { cloudEnabled } from "./cloud-api";
import { db } from "./db";
import { eachOrganisationOnSize, organisationFeatureAccess, resolveFeature, withoutCloud } from "./feature-access";
import { freeAllowance } from "./free-allowances";

/** The database's code for a Guest refused by the Guest Allowance. */
export const GUEST_ALLOWANCE_CODE = "ZF454";

const n = (v: number): string => v.toLocaleString("en-US");

/** The plain words for a Guest refused by the allowance; the same in the app and the API. Numbers only. */
export const guestAllowanceRefusal = (count: number, allowance: number): string =>
  `This Ziffr may hold ${n(allowance)} ${allowance === 1 ? "Guest" : "Guests"} and has ${n(count)}. Nobody is removed. You can add a Guest again when it holds fewer than ${n(allowance)} or has a larger allowance.`;

/** The words shown in the invite form, before anything is sent. */
export const noRoomForGuestWords = (count: number, allowance: number): string => `No room for another Guest (${n(count)} of ${n(allowance)}).`;

/** Thrown when an Organisation holds its Guest Allowance: a Refused with the words above. */
export class GuestAllowanceReached extends Refused {
  constructor(public count: number, public allowance: number, early = false, plain = false) {
    super(plain ? "No room for another Guest here. Ask whoever invited you." : early ? noRoomForGuestWords(count, allowance) : guestAllowanceRefusal(count, allowance));
    this.name = "GuestAllowanceReached";
  }

  /** The same refusal for someone who is not a member (yet): no headcount, so a stranger holding a link learns nothing about the size. */
  asPlain(): GuestAllowanceReached { return new GuestAllowanceReached(this.count, this.allowance, false, true); }
}

/** The allowance an Organisation has now: what Ziffr Cloud pushed for it, else the Installation's allowance for an Organisation
 * that is not paying, else no limit (null). */
export async function resolveGuestAllowance(organisationId: string, now = new Date()): Promise<number | null> {
  const a = cloudEnabled()
    ? ((await organisationFeatureAccess(organisationId, "guests", now)) ?? resolveFeature("guests", { size: null, override: null }, now))
    : withoutCloud("guests", now);
  if (a.source === "default") return (await freeAllowance(organisationId, "ZIFFR_DEFAULT_GUEST_ALLOWANCE")) ?? (a.value as number | null);
  return typeof a.value === "number" ? a.value : null;
}

async function store(organisationId: string, allowance: number | null): Promise<void> {
  const { data, error: readError } = await db().from("organisations").select("guest_allowance").eq("id", organisationId).maybeSingle();
  if (readError) throw new Error("The Guest Allowance could not be saved.");
  if (data && (data.guest_allowance as number | null) === allowance) return;
  const { error } = await db().from("organisations").update({ guest_allowance: allowance }).eq("id", organisationId);
  if (error) throw new Error("The Guest Allowance could not be saved.");
}

/** Resolves the allowance again and stores the copy the database guard reads; returns it (as refreshPeopleAllowance). */
export async function refreshGuestAllowance(organisationId: string): Promise<number | null> {
  let allowance = await resolveGuestAllowance(organisationId);
  await store(organisationId, allowance);
  const again = await resolveGuestAllowance(organisationId);
  if (again !== allowance) { allowance = again; await store(organisationId, allowance); }
  return allowance;
}

/** Who is about to become a Guest: a person known by id, or an address an invitation is for. */
type GuestToAdd = { personId: string } | { email: string; inviterId: string } | null;

async function yes(fn: string, args: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await db().rpc(fn, args);
  if (error) throw new Error("The Guests could not be counted.");
  return data === true;
}

async function counted(organisationId: string): Promise<number> {
  const { data, error } = await db().rpc("organisation_guest_count", { p_org: organisationId });
  if (error || typeof data !== "number") throw new Error("The Guests could not be counted.");
  return data;
}

// Whether making this person a Guest of the Workspace takes no further place. `besides` is that Workspace: someone about to be
// changed from Member to Guest there is still a Member of it, which must not exempt them.
async function takesNoPlace(organisationId: string, who: GuestToAdd, workspaceId: string): Promise<boolean> {
  if (!who) return false;
  const p_org = organisationId;
  if ("email" in who) {
    const args = { p_org, p_email: who.email, p_inviter: who.inviterId };
    return (await yes("organisation_email_counted", args)) || (await yes("organisation_email_guest", args));
  }
  const p_person = who.personId;
  if (await yes("organisation_person_counted", { p_org, p_person, p_besides: workspaceId })) return true;
  // Already counted as a Guest: a Guest somewhere and an Owner, Admin or Member nowhere (not even here).
  return (await yes("organisation_guest_of", { p_org, p_person })) && !(await yes("organisation_person_counted", { p_org, p_person }));
}

async function assertRoom(organisationId: string, who: GuestToAdd, workspaceId: string, early: boolean): Promise<void> {
  const allowance = await refreshGuestAllowance(organisationId);
  if (allowance === null || (await takesNoPlace(organisationId, who, workspaceId))) return;
  const count = await counted(organisationId);
  if (count + 1 > allowance) throw new GuestAllowanceReached(count, allowance, early);
}

/** The Organisation a Workspace's people count towards, or null when the Workspace is not a counted one (the demo, Practice, Trial, cancelled). */
export async function countingOrganisation(workspaceId: string): Promise<string | null> {
  const { data, error } = await db().rpc("people_workspace_org", { p_workspace: workspaceId });
  if (error) throw new Error("The Workspace could not be read.");
  return (data as string | null) ?? null;
}

/** Refuses (GuestAllowanceReached) when this person becoming a Guest of the Workspace would exceed the allowance. `early` makes
 * the invite-form words. An address only earns an exemption through Workspaces the inviter is in. */
export async function assertGuestRoomInWorkspace(workspaceId: string, who: GuestToAdd, early = false): Promise<void> {
  const org = await countingOrganisation(workspaceId);
  if (org) await assertRoom(org, who, workspaceId, early);
}

/** Runs one write that makes `personId` a Guest of a Workspace behind the room check and the database guard, retrying once
 * (as withPeopleRoom). */
export async function withGuestRoom<R extends { error: { code?: string } | null }>(workspaceId: string, personId: string, write: () => PromiseLike<R>): Promise<R> {
  const org = await countingOrganisation(workspaceId);
  if (!org) return write();
  await assertRoom(org, { personId }, workspaceId, false);
  let r = await write();
  if (r.error?.code !== GUEST_ALLOWANCE_CODE) return r;
  await assertRoom(org, { personId }, workspaceId, false);
  r = await write();
  if (r.error?.code === GUEST_ALLOWANCE_CODE) throw new GuestAllowanceReached(await counted(org), (await resolveGuestAllowance(org)) ?? 0);
  return r;
}

/** Every Organisation on a plan, again, after the plan changed. */
export async function refreshGuestAllowanceForSize(size: string): Promise<void> {
  await eachOrganisationOnSize(size, async (id) => { await refreshGuestAllowance(id); });
}
