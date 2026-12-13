// Block and unblock a person for an Organisation (GLOSSARY: Organisation Block, Organisation Admin; spec 0114). The Organisation's
// Admin alone, at once and reversibly: it never touches the account, a sign-in, another Organisation or what the person made. The
// answer every way of acting asks is `personBlockedIn` (user-block.ts); this file only sets and lifts the block, tells the people it
// concerns, and writes the Workspaces' Audit Logs and the Organisation Log. Nothing here reads a Metric, a value or a name of one.
import { Refused } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { resolveGuestAllowance } from "./guest-allowance";
import { listOrganisationAdmins, organisationActor } from "./organisations";
import { assertOrganisationAdminScreens } from "./organisation-gate";
import { writeOrganisationLog } from "./organisation-log";
import { organisationName, personFacts, tell } from "./organisation-people";
import { organisationBlockedPerson } from "./organisation-block-state";
import { resolvePeopleAllowance } from "./people-allowance";
import { DEMO_WORKSPACE_ID } from "./team";
import { personBlockedIn } from "./user-block";

/** The longest note an Admin may leave with a block, in characters. */
export const BLOCK_NOTE_MAX = 300;
const ASK_AGAIN_MS = 86_400_000;

type Place = { workspaceId: string; workspaceName: string; role: string };

/** The Organisation's counted Workspaces the person is in (demo, Practice, Trial and closed ones left out, as the people list does). */
async function placesOf(organisationId: string, personId: string): Promise<Place[]> {
  const { data: ws, error } = await db().from("workspaces").select("id, name").eq("organisation_id", organisationId)
    .neq("id", DEMO_WORKSPACE_ID).is("practice_for", null).is("trial_ends_at", null).is("closed_because", null);
  if (error) throw new Error("The Workspaces could not be read.");
  const names = new Map((ws ?? []).map((w: Record<string, unknown>) => [w.id as string, w.name as string]));
  if (!names.size) return [];
  const { data: ms, error: e2 } = await db().from("memberships").select("workspace_id, role").eq("user_id", personId).in("workspace_id", [...names.keys()]);
  if (e2) throw new Error("The people could not be read.");
  return (ms ?? []).map((m) => ({ workspaceId: m.workspace_id as string, workspaceName: names.get(m.workspace_id as string) ?? "", role: m.role as string }));
}

/** The Owners of a Workspace other than `except`, who are not blocked (the account-wide block counts too). */
async function unblockedOwners(workspaceId: string, except: string): Promise<string[]> {
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner").neq("user_id", except);
  if (error) throw new Error("The Owners could not be read.");
  const out: string[] = [];
  for (const o of data ?? []) if (!(await personBlockedIn(o.user_id as string, workspaceId))) out.push(o.user_id as string);
  return out;
}

function cleanNote(note: unknown): string | null {
  if (note === undefined || note === null) return null;
  if (typeof note !== "string") throw new Refused("The note must be text.");
  const t = note.trim();
  if (t.length > BLOCK_NOTE_MAX) throw new Refused(`Keep the note under ${BLOCK_NOTE_MAX} characters.`);
  return t || null;
}

/** The Owners of the places, each with the places of theirs the person is in (never the person themself). */
async function ownersToTell(places: Place[], excludePerson: string): Promise<Map<string, Place[]>> {
  const byOwner = new Map<string, Place[]>();
  for (const p of places) {
    const { data } = await db().from("memberships").select("user_id").eq("workspace_id", p.workspaceId).eq("role", "owner").neq("user_id", excludePerson);
    for (const o of data ?? []) byOwner.set(o.user_id as string, [...(byOwner.get(o.user_id as string) ?? []), p]);
  }
  return byOwner;
}

/** A count of the live Metrics a person owns in a Workspace: a number, never a name. */
async function metricsOwnedIn(workspaceId: string, personId: string): Promise<number> {
  const { count } = await db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("owner_id", personId).is("archived_at", null);
  return count ?? 0;
}

/** Pauses the person's access to every Workspace of the Organisation, at once. Refused for an Organisation Admin, for oneself, for
 * someone who does not work in the Organisation, and for the last Owner of a Workspace who is not blocked (the Workspace is named). */
export async function blockPerson(actor: { personId: string; organisationId: string }, personId: string, note?: string | null): Promise<void> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  if (typeof personId !== "string" || !personId || personId.length > 64) throw new Refused("Pick a person.");
  const reason = cleanNote(note);
  if (personId === admin.personId) throw new Refused("You cannot block yourself.");
  const admins = await listOrganisationAdmins(admin);
  if (admins.some((a) => a.personId === personId)) throw new Refused("An Organisation Admin cannot be blocked. Take the role away first.");
  const places = await placesOf(admin.organisationId, personId);
  if (!places.length) throw new Refused("This person does not work in the Organisation.");
  if (await organisationBlockedPerson(admin.organisationId, personId)) return; // already blocked: nothing changed, nothing to write or tell
  for (const p of places.filter((x) => x.role === "owner")) {
    if (!(await unblockedOwners(p.workspaceId, personId)).length) throw new Refused(`${p.workspaceName} would be left without an Owner who is not blocked. Make another Owner there first.`);
  }
  const { error } = await db().from("organisation_blocks").insert({ organisation_id: admin.organisationId, person_id: personId, blocked_by: admin.personId, note: reason });
  if (error) {
    if ((error as { code?: string }).code === "23505") return; // blocked at the same moment by another Admin
    throw new Error("The block could not be saved.");
  }
  const [by, they, org] = await Promise.all([personFacts(admin.personId), personFacts(personId), organisationName(admin.organisationId)]);
  for (const p of places) await recordAudit(p.workspaceId, admin.personId, { kind: "person.organisation_blocked", object: { type: "person", id: personId, name: they.name } });
  await writeOrganisationLog({ organisationId: admin.organisationId, kind: "Person blocked", actorId: admin.personId, subjectPersonId: personId, details: { workspaces: places.length, note: reason !== null } });
  const askNames = admins.map((a) => a.name).slice(0, 3);
  const ask = askNames.length ? ` If you think this is a mistake, ask ${askNames.join(" or ")}, who look after ${org} on Ziffr.` : "";
  await tell(they.email, `${org} has paused your access to its Workspaces`,
    `${org} has paused your access to its Workspaces on Ziffr. Your Ziffr account is fine and your other places are as they were. What you made at ${org} stays where it is.${ask}`);
  const when = new Date().toUTCString().slice(5, 16);
  for (const [ownerId, spaces] of await ownersToTell(places, personId)) {
    const owner = await personFacts(ownerId);
    const lines: string[] = [];
    for (const s of spaces) lines.push(`${s.workspaceName}: ${await metricsOwnedIn(s.workspaceId, personId)} Metrics owned by ${they.name}`);
    await tell(owner.email, `${they.name} was blocked in ${org}`,
      `${by.name} blocked ${they.name} for all of ${org}'s Workspaces on ${when}.${reason ? ` The reason given: ${reason}` : ""}\n\n${lines.join("\n")}\n\nWhat ${they.name} made stays where it is, and nothing is handed over. Only ${org}'s Organisation Admins can lift the block.`);
  }
}

/** Lifts the block: access, keys and Personal Webhooks work again. Unblocking is an addition, so it is refused, with nobody removed,
 * when the People or Guest Allowance has no room. */
export async function unblockPerson(actor: { personId: string; organisationId: string }, personId: string): Promise<void> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  if (typeof personId !== "string" || !personId || personId.length > 64) throw new Refused("Pick a person.");
  const { data: row, error } = await db().from("organisation_blocks").select("*").eq("organisation_id", admin.organisationId).eq("person_id", personId).maybeSingle();
  if (error) throw new Error("The block could not be read.");
  if (!row) return; // not blocked: nothing to do
  const count = async (fn: "organisation_people_count" | "organisation_guest_count") => {
    const { data, error: e } = await db().rpc(fn, { p_org: admin.organisationId });
    if (e || typeof data !== "number") throw new Error("The Allowance use could not be read.");
    return data;
  };
  const [peopleBefore, guestsBefore, peopleLimit, guestLimit] = await Promise.all([count("organisation_people_count"), count("organisation_guest_count"), resolvePeopleAllowance(admin.organisationId), resolveGuestAllowance(admin.organisationId)]);
  const { error: del } = await db().from("organisation_blocks").delete().eq("organisation_id", admin.organisationId).eq("person_id", personId);
  if (del) throw new Error("The block could not be lifted.");
  const [peopleAfter, guestsAfter] = await Promise.all([count("organisation_people_count"), count("organisation_guest_count")]);
  const noPeople = peopleLimit !== null && peopleAfter > peopleLimit && peopleAfter > peopleBefore;
  const noGuests = guestLimit !== null && guestsAfter > guestLimit && guestsAfter > guestsBefore;
  if (noPeople || noGuests) {
    await db().from("organisation_blocks").insert(row); // put it back as it was: nobody is removed to make room
    throw new Refused(noPeople ? `There is no room for another person (${peopleBefore} of ${peopleLimit}). Make room first or raise the Plan.` : `There is no room for another Guest (${guestsBefore} of ${guestLimit}). Make room first or raise the Plan.`);
  }
  const places = await placesOf(admin.organisationId, personId);
  const [by, they, org] = await Promise.all([personFacts(admin.personId), personFacts(personId), organisationName(admin.organisationId)]);
  for (const p of places) await recordAudit(p.workspaceId, admin.personId, { kind: "person.organisation_unblocked", object: { type: "person", id: personId, name: they.name } });
  await writeOrganisationLog({ organisationId: admin.organisationId, kind: "Person unblocked", actorId: admin.personId, subjectPersonId: personId, details: { workspaces: places.length } });
  await tell(they.email, `Your access to ${org} is back`, `Your access to ${org}'s Workspaces is back.`);
  for (const [ownerId] of await ownersToTell(places, personId)) {
    const owner = await personFacts(ownerId);
    await tell(owner.email, `${they.name} was unblocked in ${org}`, `${by.name} lifted the block on ${they.name} for ${org}'s Workspaces on ${new Date().toUTCString().slice(5, 16)}. Their access is back.`);
  }
}

/** A blocked person asks the Organisation's Admins to look again: one message to the Admins, at most one a day, with no content.
 * Refused for someone who is not blocked in the Organisation. */
export async function askAdminsToLookAgain(person: { personId: string }, organisationId: string): Promise<void> {
  const org = String(organisationId);
  await assertOrganisationAdminScreens(org);
  if (!(await organisationBlockedPerson(org, person.personId))) throw new Refused("Your access here is not paused.");
  const since = new Date(Date.now() - ASK_AGAIN_MS).toISOString();
  // One conditional update: two taps at once send one message.
  const { data: won, error } = await db().from("organisation_blocks").update({ last_asked_at: new Date().toISOString() })
    .eq("organisation_id", org).eq("person_id", person.personId).or(`last_asked_at.is.null,last_asked_at.lt.${since}`).select("person_id");
  if (error) throw new Error("Your message could not be sent. Try again in a moment.");
  if (!won?.length) throw new Refused("You asked already today. The Organisation Admins have your message.");
  const [they, name] = await Promise.all([personFacts(person.personId), organisationName(org)]);
  const { data: admins } = await db().from("organisation_admins").select("person_id").eq("organisation_id", org);
  for (const a of admins ?? []) {
    const other = await personFacts(a.person_id as string);
    await tell(other.email, `${they.name} asks you to look again`, `${they.name} asks you to look again at the pause of their access to ${name}'s Workspaces on Ziffr. You can lift it on the People page of your Organisation.`);
  }
}
