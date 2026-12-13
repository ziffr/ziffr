// Removing a person as an Organisation Admin (GLOSSARY: Organisation Request, Removal Request, Organisation Admin, Handover; spec 0114,
// ticket 4). The Admin asks the Owners of each Workspace to remove a person (the Owners choose who takes over, or say "Not now"), or sets
// "Remove now": it runs at once through the existing `removeMember`, handing everything to the Workspace's longest-serving other Owner,
// logged in the Organisation Log and the Workspace's Audit Log, with every Owner told. Removing can never give the Admin access: the
// synthetic Owner Actor below lives for one call, is never stored and reads nothing. Counts and names only, never content.
import { type Actor, Refused } from "./actor";
import { recordAudit } from "./audit-log";
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { refuseInDemo } from "./demo";
import { removeMember, ownedBy } from "./handover";
import { assertNotMadeUp } from "./made-up-person";
import { organisationBlockedPerson } from "./organisation-block-state";
import { assertOrganisationAdminScreens } from "./organisation-gate";
import { writeOrganisationLog } from "./organisation-log";
import { organisationName, personFacts, tell } from "./organisation-people";
import { MAX_WAITING_PER_ADMIN, MAX_WAITING_PER_WORKSPACE, organisationWorkspaces } from "./organisation-requests";
import { organisationActor, organisationOfWorkspaceId } from "./organisations";

/** Most "remove now" removals (one per Workspace) one Admin may make in an hour: a runaway script stops here. */
export const MAX_REMOVE_NOW_PER_HOUR = 20;
const HOUR = 3_600_000;

/** What the Admin gets back: whether it waits for the Owners or is done, and for how many Workspaces. */
export type RemovalResult = { state: "waiting" | "removed"; workspaces: number };

/** What a leaver holds in one Workspace, as the Owner sees it before choosing who takes over: numbers only. */
export type RemovalCounts = { metrics: number; dashboards: number; decks: number; workflows: number; openTasks: number };

type Place = { id: string; name: string; role: string };

/** The Owners of a Workspace, longest-serving first, without the person and without anyone the Organisation has blocked. */
async function otherOwners(organisationId: string, workspaceId: string, personId: string): Promise<string[]> {
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner").neq("user_id", personId).order("created_at").order("user_id");
  if (error) throw new Error("The Workspace's Owners could not be read.");
  const out: string[] = [];
  for (const r of data ?? []) if (!(await organisationBlockedPerson(organisationId, r.user_id as string))) out.push(r.user_id as string);
  return out;
}

/** The synthetic Owner Actor `removeMember` needs: for this one call only, never stored, so the Admin gains nothing by it. */
const asOwner = (personId: string, workspaceId: string): Actor => ({ personId, workspaceId, role: "owner" });

async function countsOf(workspaceId: string, personId: string): Promise<{ counts: RemovalCounts; total: number }> {
  const owned = await ownedBy(asOwner(personId, workspaceId), personId);
  const { count } = await db().from("actions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("assignee_id", personId).in("status", ["open", "answered"]);
  const counts = { metrics: owned.metric.length, dashboards: owned.dashboard.length, decks: owned.deck.length, workflows: owned.workflow.length, openTasks: count ?? 0 };
  return { counts, total: Object.values(owned).reduce((n, ids) => n + ids.length, 0) };
}

const things = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Tells every Owner of the Workspace, best effort, by mail: an unsent mail never undoes the removal it is about. */
async function mailOwners(workspaceId: string, subject: string, text: string): Promise<void> {
  const { data } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner");
  for (const o of data ?? []) await tell((await personFacts(o.user_id as string)).email, subject, text);
}

/** Tells every Owner by notice in the app (the inbox link), best effort. */
async function noticeOwners(workspaceId: string, subject: string, text: string): Promise<void> {
  const { data } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner");
  for (const o of data ?? []) {
    try { await deliverNotice(workspaceId, { recipientId: o.user_id as string, senderId: null, subject, text, link: "/settings/organisation-requests" }); } catch { /* notices not set up or refused */ }
  }
}

/** Files a Removal Request for a person in some of the Organisation's Workspaces (or `"all"` they work in), as an Organisation Admin.
 * Without `removeNow` each Workspace's Owners are asked and nothing changes until one answers; with it the person is removed at once,
 * everything handed to the longest-serving other Owner. A sole Owner is refused either way; one open request per person and Workspace. */
export async function requestRemoval(actor: { personId: string; organisationId: string }, input: { personId: string; workspaces: string[] | "all"; removeNow: boolean }): Promise<RemovalResult> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  const person = typeof input.personId === "string" ? input.personId : "";
  if (!person || person.length > 64) throw new Refused("Pick a person.");
  if (person === admin.personId) throw new Refused("You cannot remove yourself here. Ask an Owner of the Workspace.");
  if (input.workspaces !== "all" && (!Array.isArray(input.workspaces) || input.workspaces.length === 0 || input.workspaces.length > 100 || input.workspaces.some((w) => typeof w !== "string" || w.length > 64))) throw new Refused("Pick at least one Workspace.");
  await assertNotMadeUp({ personId: person }, "do that in a Showcase");

  // Only Workspaces the Admin may see by name, and where the person has a role.
  const listed = await organisationWorkspaces(admin);
  const asked = input.workspaces === "all" ? null : new Set(input.workspaces);
  const { data: held, error } = await db().from("memberships").select("workspace_id, role").eq("user_id", person).in("workspace_id", listed.map((w) => w.id));
  if (error) throw new Error("The person's places could not be read.");
  const places: Place[] = (held ?? []).filter((m) => !asked || asked.has(m.workspace_id as string)).map((m) => ({ id: m.workspace_id as string, name: listed.find((w) => w.id === m.workspace_id)!.name, role: m.role as string }));
  if (places.length === 0 || (asked && places.length !== asked.size)) throw new Refused("Pick Workspaces of your Organisation where this person works.");
  const they = await personFacts(person);

  // Every Workspace is checked before anything happens, so a refusal never leaves half of it done.
  const successors = new Map<string, string>();
  for (const p of places) {
    const [first] = await otherOwners(admin.organisationId, p.id, person);
    if (!first) throw new Refused(`${they.name} is the only Owner who can look after ${p.name}. Ask an Owner there to make someone else an Owner first.`);
    successors.set(p.id, first);
  }

  if (!input.removeNow) return fileWaiting(admin.personId, admin.organisationId, person, they.name, places);
  return removeNow(admin.personId, admin.organisationId, person, they.name, places, successors);
}

async function fileWaiting(adminId: string, organisationId: string, person: string, personName: string, places: Place[]): Promise<RemovalResult> {
  const { count: mine } = await db().from("organisation_request_workspaces").select("id, organisation_requests!inner(requested_by)", { count: "exact", head: true }).eq("state", "waiting").eq("organisation_requests.requested_by", adminId);
  if ((mine ?? 0) + places.length > MAX_WAITING_PER_ADMIN) throw new Refused("You have many requests waiting. Wait for answers, or withdraw some.");
  for (const p of places) {
    const { count: there } = await db().from("organisation_request_workspaces").select("id", { count: "exact", head: true }).eq("workspace_id", p.id).eq("state", "waiting");
    if ((there ?? 0) >= MAX_WAITING_PER_WORKSPACE) throw new Refused(`${p.name} has many requests waiting. Try again once its Owners have answered.`);
    // One open request per person and Workspace.
    const { count: same } = await db().from("organisation_request_workspaces").select("id, organisation_requests!inner(subject_person_id, kind)", { count: "exact", head: true })
      .eq("workspace_id", p.id).eq("state", "waiting").eq("organisation_requests.kind", "removal").eq("organisation_requests.subject_person_id", person);
    if ((same ?? 0) > 0) throw new Refused(`There is already a request to remove ${personName} from ${p.name}. Wait for the Owners' answer, or withdraw it.`);
  }
  const { data: req, error } = await db().from("organisation_requests").insert({ organisation_id: organisationId, kind: "removal", requested_by: adminId, subject_person_id: person, remove_now: false }).select("id").single();
  if (error || !req) throw new Error("The request could not be filed.");
  const { error: rowsError } = await db().from("organisation_request_workspaces").insert(places.map((p) => ({ request_id: req.id, workspace_id: p.id })));
  if (rowsError) { await db().from("organisation_requests").delete().eq("id", req.id); throw new Error("The request could not be filed."); }
  await writeOrganisationLog({ organisationId, kind: "Removal request filed", actorId: adminId, subjectPersonId: person, details: { workspaces: places.length } });
  const [by, org] = await Promise.all([personFacts(adminId), organisationName(organisationId)]);
  for (const p of places) {
    const { total } = await countsOf(p.id, person);
    const text = `${by.name}, who looks after ${org} on Ziffr, asks you to remove ${personName} from ${p.name}. ${total > 0 ? `${personName} looks after ${things(total, "thing", "things")} there, so you choose who takes them over. ` : ""}Nothing changes until you do.`;
    await noticeOwners(p.id, `${by.name} asks to remove ${personName} from ${p.name}`, text);
  }
  return { state: "waiting", workspaces: places.length };
}

async function removeNow(adminId: string, organisationId: string, person: string, personName: string, places: Place[], successors: Map<string, string>): Promise<RemovalResult> {
  refuseInDemo(asOwner(adminId, places[0]!.id), "organisation-removal");
  const since = new Date(Date.now() - HOUR).toISOString();
  const { count: recent } = await db().from("organisation_log").select("id", { count: "exact", head: true }).eq("organisation_id", organisationId).eq("kind", "Removed now").eq("actor_id", adminId).gte("created_at", since);
  if ((recent ?? 0) + places.length > MAX_REMOVE_NOW_PER_HOUR) throw new Refused("You have removed many people in the last hour. Try again later.");
  const [by, org] = await Promise.all([personFacts(adminId), organisationName(organisationId)]);
  const { data: req, error } = await db().from("organisation_requests").insert({ organisation_id: organisationId, kind: "removal", requested_by: adminId, subject_person_id: person, remove_now: true }).select("id").single();
  if (error || !req) throw new Error("The removal could not be recorded, so nothing was removed.");
  let done = 0;
  for (const p of places) {
    const successor = successors.get(p.id)!;
    const { data: row, error: rowError } = await db().from("organisation_request_workspaces").insert({ request_id: req.id, workspace_id: p.id, state: "approved", decided_by: adminId, decided_at: new Date().toISOString() }).select("id").single();
    if (rowError || !row) { if (done === 0) await db().from("organisation_requests").delete().eq("id", req.id); throw new Error("The removal could not be recorded, so nothing more was removed."); }
    const { counts, total } = await countsOf(p.id, person);
    try {
      await removeMember(asOwner(adminId, p.id), person, successor);
    } catch (e) {
      await db().from("organisation_request_workspaces").delete().eq("id", row.id);
      if (done === 0) await db().from("organisation_requests").delete().eq("id", req.id);
      throw new Refused(`${personName} could not be removed from ${p.name}${done ? ` (${done} earlier ${done === 1 ? "Workspace was" : "Workspaces were"} done)` : ""}: ${(e as Error).message}`);
    }
    done++;
    const to = await personFacts(successor);
    await writeOrganisationLog({ organisationId, kind: "Removed now", actorId: adminId, subjectPersonId: person, workspaceId: p.id, details: { handedOver: total, openTasks: counts.openTasks } });
    await recordAudit(p.id, adminId, { kind: "member.removed_now", object: { type: "person", id: person, name: personName }, details: { successor_id: successor, successor_name: to.name, handed_over: total, open_tasks: counts.openTasks } });
    await mailOwners(p.id, `${personName} was removed from ${p.name}`,
      `${by.name}, who looks after ${org} on Ziffr, has removed ${personName} from ${p.name}. ${personName}'s ${things(counts.metrics, "Metric", "Metrics")}${total > counts.metrics ? ", other things" : ""} and ${things(counts.openTasks, "open Task", "open Tasks")} are now with ${to.name}. You can pass them on.`);
  }
  return { state: "removed", workspaces: done };
}

/** What an Owner sees of a waiting removal: who, the numbers and who could take over (the longest-serving other Owner is first). */
export type RemovalInbox = { subjectId: string; subjectName: string; counts: RemovalCounts; successors: { id: string; name: string }[]; defaultSuccessorId: string | null };

/** The people who could take over for a waiting removal in this Workspace: Owners, Admins and Members, never the person, a Guest or someone the Organisation blocked. */
export async function removalInbox(actor: Actor, organisationId: string, personId: string): Promise<RemovalInbox> {
  const { data, error } = await db().from("memberships").select("user_id, role, profiles!inner(name)").eq("workspace_id", actor.workspaceId).neq("role", "guest").neq("user_id", personId).order("created_at").order("user_id");
  if (error) throw new Error("The Workspace's people could not be read.");
  const successors: { id: string; name: string; role: string }[] = [];
  for (const m of data ?? []) if (!(await organisationBlockedPerson(organisationId, m.user_id as string))) successors.push({ id: m.user_id as string, name: (m.profiles as unknown as { name: string }).name || "Someone", role: m.role as string });
  const firstOwner = successors.find((s) => s.role === "owner");
  return { subjectId: personId, subjectName: (await personFacts(personId)).name, counts: (await countsOf(actor.workspaceId, personId)).counts, successors: successors.map(({ id, name }) => ({ id, name })), defaultSuccessorId: firstOwner?.id ?? successors[0]?.id ?? null };
}

/** An Owner says Remove: the person is removed through the existing `removeMember` with the chosen successor taking over. Only an Owner
 * answers. The request is claimed first, so two answers never both run; if the removal fails it waits again. */
export async function approveRemovalRequest(actor: Actor, id: number, successorId: string): Promise<void> {
  refuseInDemo(actor, "organisation-removal");
  if (actor.role !== "owner") throw new Refused("Only an Owner of this Workspace answers a request to remove someone.");
  if (!Number.isInteger(id) || typeof successorId !== "string" || !successorId || successorId.length > 64) throw new Refused("Pick a request and who takes over.");
  const org = await organisationOfWorkspaceId(actor.workspaceId);
  await assertOrganisationAdminScreens(org.id);
  if (await organisationBlockedPerson(org.id, successorId)) throw new Refused("Pick someone who is not blocked to take over.");
  const { data: claimed } = await db().from("organisation_request_workspaces").update({ state: "approved", decided_by: actor.personId, decided_at: new Date().toISOString() })
    .eq("id", id).eq("workspace_id", actor.workspaceId).eq("state", "waiting").select("organisation_requests!inner(organisation_id, kind, requested_by, subject_person_id)");
  const request = (claimed?.[0] as unknown as { organisation_requests: { organisation_id: string; kind: string; requested_by: string; subject_person_id: string | null } } | undefined)?.organisation_requests;
  if (!request || request.kind !== "removal" || request.organisation_id !== org.id || !request.subject_person_id) {
    if (request) await db().from("organisation_request_workspaces").update({ state: "waiting", decided_by: null, decided_at: null }).eq("id", id);
    throw new Refused("That request was already answered, or is not a removal for this Workspace.");
  }
  // A request by someone who has since stopped being an Organisation Admin is not carried out; the Owners can only say Not now.
  const { data: stillAdmin } = await db().from("organisation_admins").select("person_id").eq("organisation_id", org.id).eq("person_id", request.requested_by).maybeSingle();
  if (!stillAdmin) {
    await db().from("organisation_request_workspaces").update({ state: "waiting", decided_by: null, decided_at: null }).eq("id", id);
    throw new Refused("The person who asked is no longer an Organisation Admin, so this cannot be carried out. You can say Not now.");
  }
  const person = request.subject_person_id;
  const total = (await countsOf(actor.workspaceId, person).catch(() => ({ total: 0 }))).total;
  try {
    await removeMember(actor, person, successorId);
  } catch (e) {
    await db().from("organisation_request_workspaces").update({ state: "waiting", decided_by: null, decided_at: null }).eq("id", id);
    throw e;
  }
  await writeOrganisationLog({ organisationId: org.id, kind: "Removal request answered", actorId: actor.personId, subjectPersonId: person, workspaceId: actor.workspaceId, details: { removed: true, handedOver: total } });
}
