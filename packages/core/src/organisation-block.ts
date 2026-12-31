// Block and unblock a person for an Organisation (GLOSSARY: Organisation Block, Organisation Admin; spec 0114). The Organisation's
// Admin alone, at once and reversibly: it never touches the account, a sign-in, another Organisation or what the person made. The
// answer every way of acting asks is `personBlockedIn` (user-block.ts); this file only sets and lifts the block, tells the people it
// concerns, and writes the Workspaces' Audit Logs and the Organisation Log. Nothing here reads a Metric, a value or a name of one.
import { endFeedProposals } from "./feed-proposal-end";
import { mailName } from "./mail-links";
import { Refused } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { forgetRunSecretsOnRoleLoss } from "./feeds";
import { resolveGuestAllowance } from "./guest-allowance";
import { isInstallationAdmin } from "./installation-admins";
import { listOrganisationAdmins, organisationActor } from "./organisations";
import { assertOrganisationAdminScreens } from "./organisation-gate";
import { writeOrganisationLog } from "./organisation-log";
import { personFacts, tell, mailFacts, mailOrganisationName } from "./organisation-people";
import { organisationBlockedPerson } from "./organisation-block-state";
import { resolvePeopleAllowance } from "./people-allowance";
import { DEMO_WORKSPACE_ID } from "./team";
import { personBlockedIn } from "./user-block";

/** The longest note an Admin may leave with a block, in characters. */
export const BLOCK_NOTE_MAX = 300;
const ASK_AGAIN_MS = 86_400_000;

/** Why an Admin is not blocked: in the implicit Organisation an Installation Admin counts as one, and taking the Organisation Admin role away would not help them. */
async function adminRefusal(organisationId: string, personId: string): Promise<Refused> {
  const { data: org } = await db().from("organisations").select("implicit").eq("id", organisationId).maybeSingle();
  return new Refused(org?.implicit && (await isInstallationAdmin({ personId }))
    ? "An Installation Admin cannot be blocked. Their Installation Admin role has to be removed first."
    : "An Organisation Admin cannot be blocked. Take the role away first.");
}

type Place = { workspaceId: string; workspaceName: string; role: string };

/** Every Workspace of the Organisation the person is in, except the demo: the same set the database's `person_blocked_in` enforces
 * the block on (Practice, Trial and closed Workspaces included), so the last-Owner check, the Audit Logs and the notices reach
 * every Workspace the block touches. */
async function placesOf(organisationId: string, personId: string): Promise<Place[]> {
  const { data: ws, error } = await db().from("workspaces").select("id, name").eq("organisation_id", organisationId)
    .neq("id", DEMO_WORKSPACE_ID);
  if (error) throw new Error("The Workspaces could not be read.");
  const names = new Map((ws ?? []).map((w: Record<string, unknown>) => [w.id as string, w.name as string]));
  if (!names.size) return [];
  const { data: ms, error: e2 } = await db().from("memberships").select("workspace_id, role").eq("user_id", personId).in("workspace_id", [...names.keys()]);
  if (e2) throw new Error("The people could not be read.");
  return (ms ?? []).map((m) => ({ workspaceId: m.workspace_id as string, workspaceName: names.get(m.workspace_id as string) ?? "", role: m.role as string }));
}

function cleanNote(note: unknown): string | null {
  if (note === undefined || note === null) return null;
  if (typeof note !== "string") throw new Refused("The note must be text.");
  const t = note.trim();
  if (t.length > BLOCK_NOTE_MAX) throw new Refused(`Keep the note under ${BLOCK_NOTE_MAX} characters.`);
  return t || null;
}

/** The Owners and Admins of the places, each with the places of theirs they own or administer (never the person themself, and
 * nobody who is blocked there). Each sees only their own Workspaces. */
async function ownersToTell(places: Place[], excludePerson: string): Promise<Map<string, Place[]>> {
  const byOwner = new Map<string, Place[]>();
  for (const p of places) {
    const { data } = await db().from("memberships").select("user_id").eq("workspace_id", p.workspaceId).in("role", ["owner", "admin"]).neq("user_id", excludePerson);
    for (const o of data ?? []) {
      if (await personBlockedIn(o.user_id as string, p.workspaceId)) continue;
      byOwner.set(o.user_id as string, [...(byOwner.get(o.user_id as string) ?? []), p]);
    }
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
  if (admins.some((a) => a.personId === personId)) throw await adminRefusal(admin.organisationId, personId);
  const places = await placesOf(admin.organisationId, personId);
  if (!places.length) throw new Refused("This person does not work in the Organisation.");
  // Whoever is blocked as Owner or Admin may hold a downloaded Feed automation: its secret ends first, in those Workspaces of
  // this Organisation only (spec 0149, fail closed).
  const forget = async () => {
    if (!places.some((p) => p.role === "owner" || p.role === "admin")) return;
    const name = (await personFacts(personId)).name;
    for (const p of places) if (p.role === "owner" || p.role === "admin") await forgetRunSecretsOnRoleLoss({ personId: admin.personId, workspaceId: p.workspaceId }, { id: personId, name });
  };
  await forget();
  // One database step under the Organisation's lock: it re-checks "not an Organisation Admin", "already blocked" and the last
  // Owner of each Workspace, then inserts, so two Admins blocking at once or a block racing an appointment cannot both pass.
  const { data: result, error } = await db().rpc("block_organisation_person", { p_org: admin.organisationId, p_person: personId, p_by: admin.personId, p_note: reason });
  if (error || typeof result !== "string") throw new Error("The block could not be saved.");
  if (result === "already") return; // blocked at the same moment by another Admin: nothing changed, nothing to write or tell
  if (result === "admin") throw await adminRefusal(admin.organisationId, personId);
  if (result === "none") throw new Refused("This person does not work in the Organisation.");
  if (result.startsWith("last:")) throw new Refused(`${result.slice(5)} would be left without an Owner who is not blocked. Make another Owner there first.`);
  if (result !== "blocked") throw new Error("The block could not be saved.");
  // Again: one downloaded while the block was saved. The block is in place by now, so a failure is only logged.
  await forget().catch((e) => console.error("Run secrets could not be forgotten after a block:", e instanceof Error ? e.message : e));
  await endFeedProposals({ personId, workspaceIds: places.map((p) => p.workspaceId) }, "blocked");
  const [by, person, org] = await Promise.all([mailFacts(admin.personId), personFacts(personId), mailOrganisationName(admin.organisationId)]);
  // The record keeps the name as it is; the emails below carry it cleaned.
  const they = { name: mailName(person.name), email: person.email };
  for (const p of places) await recordAudit(p.workspaceId, admin.personId, { kind: "person.organisation_blocked", object: { type: "person", id: personId, name: person.name } });
  await writeOrganisationLog({ organisationId: admin.organisationId, kind: "Person blocked", actorId: admin.personId, subjectPersonId: personId, details: { workspaces: places.length, note: reason !== null } });
  const askNames = admins.map((a) => mailName(a.name)).slice(0, 3);
  const ask = askNames.length ? ` If you think this is a mistake, ask ${askNames.join(" or ")}, who look after ${org} on Ziffr.` : "";
  await tell(they.email, `${org} has paused your access to its Workspaces`,
    `${org} has paused your access to its Workspaces on Ziffr. Your Ziffr account is fine and your other places are as they were. What you made at ${org} stays where it is.${ask}`);
  const when = new Date().toUTCString().slice(5, 16);
  for (const [ownerId, spaces] of await ownersToTell(places, personId)) {
    const owner = await personFacts(ownerId);
    const lines: string[] = [];
    for (const s of spaces) lines.push(`${mailName(s.workspaceName)}: ${await metricsOwnedIn(s.workspaceId, personId)} Metrics owned by ${they.name}`);
    await tell(owner.email, `${they.name} was blocked in ${org}`,
      `${by.name} blocked ${they.name} for all of ${org}'s Workspaces on ${when}.${reason ? `\n\nThe reason given:\n> ${mailName(reason, BLOCK_NOTE_MAX * 2)}` : ""}\n\n${lines.join("\n")}\n\nWhat ${they.name} made stays where it is, and nothing is handed over. Only ${org}'s Organisation Admins can lift the block.`);
  }
}

/** Lifts the block: access, keys and Personal Webhooks work again. Unblocking is an addition, so it is refused, with nobody removed,
 * when the People or Guest Allowance has no room. */
export async function unblockPerson(actor: { personId: string; organisationId: string }, personId: string): Promise<void> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  if (typeof personId !== "string" || !personId || personId.length > 64) throw new Refused("Pick a person.");
  // An Admin cannot be blocked, but the rule is kept here too: nobody lifts a block on themself.
  if (personId === admin.personId) throw new Refused("You cannot lift a block on yourself. Another Organisation Admin does that.");
  const { data: row, error } = await db().from("organisation_blocks").select("block_id, former_name").eq("organisation_id", admin.organisationId).eq("person_id", personId).maybeSingle();
  if (error) throw new Error("The block could not be read.");
  if (row) await liftBlock(admin, row.block_id as string, row.former_name !== null, personId);
}

/** Lifts a block kept from a deleted account, named by the block's own id within the Admin's Organisation. */
export async function unblockDeletedAccount(actor: { personId: string; organisationId: string }, blockId: string): Promise<void> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  if (typeof blockId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(blockId)) throw new Refused("Pick a block.");
  const { data: rows, error } = await db().from("organisation_blocks").select("block_id").eq("organisation_id", admin.organisationId).eq("block_id", blockId).not("former_name", "is", null).limit(1);
  if (error) throw new Error("The block could not be read.");
  if (rows.length) await liftBlock(admin, blockId, true, null);
}

/** Lifts one block from every account that holds it, then tells them and writes the logs. `asked` is the person the Admin named. */
async function liftBlock(admin: { personId: string; organisationId: string }, blockId: string, kept: boolean, asked: string | null): Promise<void> {
  const [peopleLimit, guestLimit] = await Promise.all([resolvePeopleAllowance(admin.organisationId), resolveGuestAllowance(admin.organisationId)]);
  // One database step: it checks the room with the people counted again and deletes the rows only if there is room (else it
  // raises and nothing changes), so the lift is never in place without room and never re-inserted afterwards.
  const { data, error } = await db().rpc("lift_organisation_block_entry", { p_org: admin.organisationId, p_block: blockId, p_people_limit: peopleLimit, p_guest_limit: guestLimit });
  if (error) {
    const m = String(error.message ?? "");
    if (m.includes("no_room_people")) throw new Refused(`There is no room for another person (limit ${peopleLimit}). Make room first or raise the Plan.`);
    if (m.includes("no_room_guests")) throw new Refused(`There is no room for another Guest (limit ${guestLimit}). Make room first or raise the Plan.`);
    throw new Error("The block could not be lifted.");
  }
  const holders = (data ?? []) as string[];
  if (!holders.length) return; // lifted at the same moment by another Admin: nothing more to write or tell
  const lifted = await Promise.all(holders.map(async (id) => ({ id, places: await placesOf(admin.organisationId, id) })));
  // A block kept from a deleted account names nobody in the log unless they are in a Workspace: whoever holds it must not be shown to the Admins.
  const inPlaces = lifted.filter((h) => h.places.length);
  const subject = inPlaces.find((h) => h.id === asked) ?? inPlaces[0] ?? (kept ? null : lifted[0]);
  await writeOrganisationLog({ organisationId: admin.organisationId, kind: "Person unblocked", actorId: admin.personId, subjectPersonId: subject?.id ?? null, details: { workspaces: subject?.places.length ?? 0 } });
  const [by, org] = await Promise.all([mailFacts(admin.personId), mailOrganisationName(admin.organisationId)]);
  for (const { id, places } of lifted) {
    const person = await personFacts(id);
    const they = { name: mailName(person.name), email: person.email };
    for (const p of places) await recordAudit(p.workspaceId, admin.personId, { kind: "person.organisation_unblocked", object: { type: "person", id, name: person.name } });
    await tell(they.email, `Your access to ${org} is back`, `Your access to ${org}'s Workspaces is back.`);
    for (const [ownerId] of await ownersToTell(places, id)) {
      const owner = await personFacts(ownerId);
      await tell(owner.email, `${they.name} was unblocked in ${org}`, `${by.name} lifted the block on ${they.name} for ${org}'s Workspaces on ${new Date().toUTCString().slice(5, 16)}. Their access is back.`);
    }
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
  const [they, name] = await Promise.all([mailFacts(person.personId), mailOrganisationName(org)]);
  const { data: admins } = await db().from("organisation_admins").select("person_id").eq("organisation_id", org);
  for (const a of admins ?? []) {
    const other = await personFacts(a.person_id as string);
    await tell(other.email, `${they.name} asks you to look again`, `${they.name} asks you to look again at the pause of their access to ${name}'s Workspaces on Ziffr. You can lift it on the People page of your Organisation.`);
  }
}
