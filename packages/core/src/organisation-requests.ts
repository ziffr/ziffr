// Organisation Requests: add people (GLOSSARY: Organisation Request, Organisation Admin, Invitation; spec 0114, ticket 2). An
// Organisation Admin may not read a Workspace, so adding someone is never theirs alone: the Admin files a request (addresses, one
// Workspace, a role) and an Owner or Admin of that Workspace answers. Approving runs the existing `inviteByEmail` AS THE APPROVER, so
// every ordinary rule holds (roles, address checks, mail limits, Allowances, the one-time accept); declining, or no answer, sends
// nothing. Where the Admin already is Owner or Admin of that Workspace the request is approved at once, by them. The table and the
// inbox are shared with the removal kind (ticket 4), which is a reserved value for now. The Admin sees counts and Workspace names only.
import { mailName } from "./mail-links";
import { Forbidden, Refused, type Actor, type WorkspaceRoleName } from "./actor";
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { refuseInDemo } from "./demo";
import { inviteByEmail } from "./invitations";
import { isAddress, mailboxKey } from "./mail";
import { organisationActor, organisationOfWorkspaceId } from "./organisations";
import { assertOrganisationAdminScreens, organisationAdminScreensOn } from "./organisation-gate";
import { claimAutoApproval } from "./organisation-auto-approval";
import { writeOrganisationLog } from "./organisation-log";
import { DEMO_WORKSPACE_ID } from "./team";

/** The roles an Organisation Admin may ask for: never Owner, which only a Workspace Owner makes. */
export const REQUESTABLE_ROLES = ["guest", "member", "admin"] as const;
/** A role an add request may carry. */
export type RequestableRole = (typeof REQUESTABLE_ROLES)[number];

/** Most addresses in one request. */
export const MAX_ADDRESSES_PER_REQUEST = 20;
/** Most requests one Admin may have waiting at a time, and most that may wait for one Workspace: a flood stops here. */
export const MAX_WAITING_PER_ADMIN = 20;
/** Most requests that may wait for one Workspace at a time. */
export const MAX_WAITING_PER_WORKSPACE = 50;
/** Days after which the Owners and Admins are reminded once. */
export const REMINDER_AFTER_DAYS = 14;

const DAY = 86_400_000;
const ROLE_WORD: Record<string, string> = { guest: "a Guest", member: "a Member", admin: "an Admin" };

/** What the Admin gets back when filing: the same words for every address, whether it has an account or not. */
export type AddRequestResult = { state: "waiting" | "approved"; invited?: number; failed?: { email: string; reason: string }[] };


async function name(personId: string): Promise<string> {
  const { data } = await db().from("profiles").select("name").eq("id", personId).maybeSingle();
  return (data?.name as string | null) || "Someone";
}

/** The Owners and Admins of a Workspace: the people who answer its requests. */
async function approversOf(workspaceId: string): Promise<string[]> {
  const { data, error } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).in("role", ["owner", "admin"]);
  if (error) throw new Error("The Workspace's people could not be read.");
  return (data ?? []).map((r) => r.user_id as string);
}

/** Tells the approvers, best effort: an unsent notice never undoes the request it is about. */
async function tellApprovers(workspaceId: string, subject: string, text: string): Promise<void> {
  for (const id of await approversOf(workspaceId)) {
    try { await deliverNotice(workspaceId, { recipientId: id, senderId: null, subject, text, link: "/settings/organisation-requests" }); } catch { /* notices not set up or refused */ }
  }
}

/** Tells the Owners only, best effort. */
async function tellOwners(workspaceId: string, subject: string, text: string): Promise<void> {
  const { data } = await db().from("memberships").select("user_id").eq("workspace_id", workspaceId).eq("role", "owner");
  for (const m of data ?? []) {
    try { await deliverNotice(workspaceId, { recipientId: m.user_id as string, senderId: null, subject, text, link: "/settings/organisation-requests" }); } catch { /* notices not set up or refused */ }
  }
}

/** Files a request to add people to one Workspace of the Organisation, as an Organisation Admin. Never adds anyone itself: where the
 * Admin is Owner or Admin of that Workspace it is approved at once by them (the ordinary Invitation); otherwise it waits for that
 * Workspace's Owners and Admins. The answer is the same for an address with an account and one without. */
export async function requestAddPeople(actor: { personId: string; organisationId: string }, input: { emails: string[]; workspace: string; role: string }): Promise<AddRequestResult> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  if (!REQUESTABLE_ROLES.includes(input.role as RequestableRole)) throw new Refused("Pick Guest, Member or Admin. Only an Owner of a Workspace makes another Owner.");
  const role = input.role as RequestableRole;
  if (typeof input.workspace !== "string" || input.workspace.length > 64 || input.workspace === DEMO_WORKSPACE_ID) throw new Refused("Pick a Workspace of your Organisation.");
  if (!Array.isArray(input.emails)) throw new Refused("Enter at least one email address.");
  const emails = [...new Set(input.emails.map((e) => String(e ?? "").trim().toLowerCase()).filter(Boolean))];
  if (emails.length === 0) throw new Refused("Enter at least one email address.");
  if (emails.length > MAX_ADDRESSES_PER_REQUEST) throw new Refused(`Add at most ${MAX_ADDRESSES_PER_REQUEST} addresses at a time.`);
  if (!emails.every(isAddress)) throw new Refused("Enter valid email addresses.");
  const { data: ws } = await db().from("workspaces").select("id, name, practice_for, trial_ends_at, closed_because").eq("id", input.workspace).eq("organisation_id", admin.organisationId).maybeSingle();
  if (!ws || ws.practice_for || ws.trial_ends_at || ws.closed_because) throw new Refused("Pick a Workspace of your Organisation.");
  // An Admin never adds themselves (a second address of their own is the attack this design answers).
  const { data: me } = await db().from("profiles").select("email").eq("id", admin.personId).maybeSingle();
  // Compared by mailbox (plus-addresses, Gmail dots), the spelling invitations use, so another spelling of the own address is refused too.
  if (me?.email && emails.some((e) => mailboxKey(e) === mailboxKey(String(me.email)))) throw new Refused("You cannot add yourself. A Workspace's Owner invites you if you should read it.");

  const { count: mine } = await db().from("organisation_request_workspaces").select("id, organisation_requests!inner(requested_by)", { count: "exact", head: true }).eq("state", "waiting").eq("organisation_requests.requested_by", admin.personId);
  if ((mine ?? 0) >= MAX_WAITING_PER_ADMIN) throw new Refused("You have many requests waiting. Wait for answers, or withdraw some.");
  const { count: there } = await db().from("organisation_request_workspaces").select("id", { count: "exact", head: true }).eq("workspace_id", ws.id).eq("state", "waiting");
  if ((there ?? 0) >= MAX_WAITING_PER_WORKSPACE) throw new Refused("That Workspace has many requests waiting. Try again once its Owners have answered.");

  // Always filed, with the count of addresses submitted: whether an address already waits (for a colleague Admin's request) is never
  // told, by the answer or by the count. Inviting the same address twice is harmless: the ordinary invitation rules answer it.
  const { data: req, error } = await db().from("organisation_requests").insert({ organisation_id: admin.organisationId, kind: "add", requested_by: admin.personId, role, emails, address_count: emails.length }).select("id").single();
  if (error || !req) throw new Error("The request could not be filed.");
  const { data: row, error: rowError } = await db().from("organisation_request_workspaces").insert({ request_id: req.id, workspace_id: ws.id }).select("id").single();
  if (rowError || !row) { await db().from("organisation_requests").delete().eq("id", req.id); throw new Error("The request could not be filed."); }
  await writeOrganisationLog({ organisationId: admin.organisationId, kind: "Add request filed", actorId: admin.personId, workspaceId: ws.id, details: { addresses: emails.length, role } });

  // Already Owner or Admin there: the Admin is an approver of that Workspace, so it is approved at once, by them.
  const { data: held } = await db().from("memberships").select("role").eq("workspace_id", ws.id).eq("user_id", admin.personId).maybeSingle();
  if (held && (held.role === "owner" || held.role === "admin")) {
    const done = await approveRow({ personId: admin.personId, workspaceId: ws.id, role: held.role as WorkspaceRoleName }, row.id as number);
    return { state: done.invited > 0 ? "approved" : "waiting", invited: done.invited, failed: done.failed };
  }
  const who = mailName(await name(admin.personId));
  const space = mailName(ws.name as string);
  // The Owners' own advance switch (spec 0114, Auto-approval): a Member or Guest is added at once, as the Owner who switched it on. The
  // Admin hears only "approved" or "waiting", never why an address could not be invited.
  const auto = await claimAutoApproval(ws.id, admin.organisationId, role, admin.personId, row.id as number);
  if (auto) {
    // The switch has handled it: the Admin is always told "approved", the row is closed, and only the Owners hear which addresses failed.
    const done = await approveRow(auto, row.id as number, true);
    const failedWords = done.failed.length === 0 ? "" : ` ${done.failed.length === 1 ? "One address" : `${done.failed.length} addresses`} could not be invited (${done.failed.map((f) => f.email).join(", ")}). You can invite ${done.failed.length === 1 ? "it" : "them"} yourself.`;
    await tellOwners(ws.id, `${who} added people to ${space} without asking`,
      `${who} ${done.invited === 0 ? "tried to add people" : `added ${done.invited === 1 ? "one person" : `${done.invited} people`}`} to ${space} as ${ROLE_WORD[role]}, because you switched on adding people without asking${done.invitedEmails.length ? `: ${done.invitedEmails.join(", ")}` : ""}.${failedWords} You can switch it off in Organisation Requests.`);
    return { state: "approved" };
  }
  const { data: org } = await db().from("organisations").select("name").eq("id", admin.organisationId).maybeSingle();
  await tellApprovers(ws.id, `${who} asks to add people to ${space}`,
    `${who}, who looks after ${mailName(String(org?.name ?? "your Organisation"))} on Ziffr, asks to add ${emails.length === 1 ? "one person" : `${emails.length} people`} to ${space} as ${ROLE_WORD[role]}. Nothing happens until you say yes. You see the addresses and can say yes or no.`);
  return { state: "waiting" };
}

/** Runs the invitations of one waiting row as the approver, after claiming it. When nobody could be invited the row waits again and
 * the reasons come back; the approver sees them, as they would on any invitation. */
async function approveRow(approver: Actor, id: number, viaSetting = false): Promise<{ invited: number; invitedEmails: string[]; failed: { email: string; reason: string }[] }> {
  // Via the Owners' switch the row was claimed already (claimAutoApproval, with the limits); otherwise it is claimed here.
  const base = db().from("organisation_request_workspaces");
  const { data: claimed } = await (viaSetting ? base.select("id, request_id, organisation_requests!inner(organisation_id, kind, requested_by, role, emails)").eq("id", id).eq("workspace_id", approver.workspaceId).eq("state", "approved")
    : base.update({ state: "approved", decided_by: approver.personId, decided_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", approver.workspaceId).eq("state", "waiting").select("id, request_id, organisation_requests!inner(organisation_id, kind, requested_by, role, emails)"));
  const row = claimed?.[0] as unknown as { id: number; request_id: number; organisation_requests: { organisation_id: string; kind: string; requested_by: string; role: string; emails: string[] } } | undefined;
  if (!row) throw new Refused("That request was already answered, or is not for this Workspace.");
  const request = row.organisation_requests;
  const failed: { email: string; reason: string }[] = [];
  const invitedEmails: string[] = [];
  const settle = async (state: "waiting") => { await db().from("organisation_request_workspaces").update({ state, decided_by: null, decided_at: null }).eq("id", id); };
  try {
    if (request.kind !== "add") throw new Refused("That kind of request is not answered here yet.");
    for (const email of request.emails) {
      try { await inviteByEmail(approver, { email, role: request.role as WorkspaceRoleName }); invitedEmails.push(email); } catch (e) { failed.push({ email, reason: viaSetting ? "could not be invited" : (e as Error).message }); }
    }
  } catch (e) {
    if (!viaSetting) await settle("waiting");
    throw e;
  }
  const invited = invitedEmails.length;
  // By the Owners' switch the row is always closed (the Admin hears "approved" whatever happened to an address); an Owner's own answer
  // that invited nobody keeps waiting, so they can try again.
  if (invited === 0 && !viaSetting) {
    await settle("waiting");
    return { invited, invitedEmails, failed };
  }
  await db().from("organisation_requests").update({ emails: [] }).eq("id", row.request_id);
  await writeOrganisationLog({ organisationId: request.organisation_id, kind: "Add request approved", actorId: approver.personId, subjectPersonId: request.requested_by, workspaceId: approver.workspaceId, // Either way the log says only how many addresses were asked for: an Admin reading it must not learn that one was already a member, blocked or could not be sent.
    details: viaSetting ? { addresses: request.emails.length, role: request.role, by_setting: true } : { addresses: request.emails.length, role: request.role } });
  return { invited, invitedEmails, failed };
}

function assertApprover(actor: Actor): void {
  refuseInDemo(actor, "organisation-requests");
  if (actor.role !== "owner" && actor.role !== "admin") throw new Forbidden("Only an Owner or Admin of this Workspace answers these requests.");
}

/** An Owner or Admin of the Workspace says yes: the invitations are made by them, under every ordinary rule. Returns how many were made
 * and which were not, with the reason. When none could be made the request keeps waiting. */
export async function approveOrganisationRequest(actor: Actor, id: number): Promise<{ invited: number; failed: { email: string; reason: string }[] }> {
  assertApprover(actor);
  if (!Number.isInteger(id)) throw new Refused("Pick a request.");
  const org = await organisationOfWorkspaceId(actor.workspaceId);
  await assertOrganisationAdminScreens(org.id);
  // The Admin who asked must still be one: a request of someone who stepped down is not run.
  const { data: row } = await db().from("organisation_request_workspaces").select("state, organisation_requests!inner(organisation_id, requested_by, kind)").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  const request = (row as unknown as { organisation_requests: { organisation_id: string; requested_by: string; kind: string } } | null)?.organisation_requests;
  if (request?.kind === "removal") throw new Refused("That is a request to remove someone: an Owner answers it with Remove or Not now.");
  if (!row || row.state !== "waiting" || !request || request.organisation_id !== org.id) throw new Refused("That request was already answered, or is not for this Workspace.");
  const { data: stillAdmin } = await db().from("organisation_admins").select("person_id").eq("organisation_id", org.id).eq("person_id", request.requested_by).maybeSingle();
  if (!stillAdmin) throw new Refused("The person who asked is no longer an Organisation Admin, so this request cannot be approved. You can decline it.");
  const done = await approveRow(actor, id);
  return { invited: done.invited, failed: done.failed };
}

/** The person a removal request is about. */
async function subjectOf(requestId: number): Promise<string | null> {
  const { data } = await db().from("organisation_requests").select("subject_person_id").eq("id", requestId).maybeSingle();
  return (data?.subject_person_id as string | null) ?? null;
}

/** An Owner or Admin of the Workspace says no: nothing is sent, and the addresses are dropped. */
export async function declineOrganisationRequest(actor: Actor, id: number): Promise<void> {
  assertApprover(actor);
  if (!Number.isInteger(id)) throw new Refused("Pick a request.");
  // A request to remove someone is the Owners' alone ("Not now"); an Admin of the Workspace answers add requests only.
  const { data: peek } = await db().from("organisation_request_workspaces").select("organisation_requests!inner(kind)").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  const removal = (peek as unknown as { organisation_requests: { kind: string } } | null)?.organisation_requests.kind === "removal";
  if (removal && actor.role !== "owner") throw new Forbidden("Only an Owner of this Workspace answers a request to remove someone.");
  const { data } = await db().from("organisation_request_workspaces")
    .update({ state: "declined", decided_by: actor.personId, decided_at: new Date().toISOString() })
    .eq("id", id).eq("workspace_id", actor.workspaceId).eq("state", "waiting").select("request_id, organisation_requests!inner(organisation_id, requested_by)");
  const row = data?.[0] as unknown as { request_id: number; organisation_requests: { organisation_id: string; requested_by: string } } | undefined;
  if (!row) throw new Refused("That request was already answered, or is not for this Workspace.");
  await db().from("organisation_requests").update({ emails: [] }).eq("id", row.request_id);
  await writeOrganisationLog(removal
    ? { organisationId: row.organisation_requests.organisation_id, kind: "Removal request answered", actorId: actor.personId, subjectPersonId: await subjectOf(row.request_id), workspaceId: actor.workspaceId, details: { removed: false } }
    : { organisationId: row.organisation_requests.organisation_id, kind: "Add request declined", actorId: actor.personId, subjectPersonId: row.organisation_requests.requested_by, workspaceId: actor.workspaceId });
}

/** The requester takes a waiting request back. */
export async function withdrawOrganisationRequest(actor: { personId: string; organisationId: string }, id: number): Promise<void> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  if (!Number.isInteger(id)) throw new Refused("Pick a request.");
  const { data: mine } = await db().from("organisation_request_workspaces").select("id, request_id, workspace_id, organisation_requests!inner(organisation_id, requested_by, kind, subject_person_id)").eq("id", id).eq("state", "waiting").maybeSingle();
  const request = (mine as unknown as { organisation_requests: { organisation_id: string; requested_by: string; kind: string; subject_person_id: string | null } } | null)?.organisation_requests;
  if (!mine || !request || request.organisation_id !== admin.organisationId || request.requested_by !== admin.personId) throw new Refused("That request is not waiting, or is not yours.");
  const { data: done } = await db().from("organisation_request_workspaces").update({ state: "withdrawn", decided_at: new Date().toISOString() }).eq("id", id).eq("state", "waiting").select("id");
  if (!done?.length) throw new Refused("That request was answered just now.");
  await db().from("organisation_requests").update({ emails: [] }).eq("id", mine.request_id);
  await writeOrganisationLog({ organisationId: admin.organisationId, kind: request.kind === "removal" ? "Removal request withdrawn" : "Add request withdrawn", actorId: admin.personId, subjectPersonId: request.subject_person_id, workspaceId: mine.workspace_id as string });
}

/** One of the Admin's own requests: Workspace name, role, how many addresses and where it stands. Never an address. */
export type OwnRequest = { id: number; kind: string; workspaceName: string; role: string | null; addresses: number; state: string; filedAt: string; subjectName: string | null; removeNow: boolean };
/** What an Organisation Admin sees of their requests: counts and Workspace names only. */
export type OwnRequests = { waiting: number; approved: number; declined: number; requests: OwnRequest[] };

/** The Admin's own requests (all Admins of the Organisation see theirs, not each other's), newest first, at most 100. */
export async function listOwnOrganisationRequests(actor: { personId: string; organisationId: string }): Promise<OwnRequests> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  const { data, error } = await db().from("organisation_request_workspaces")
    .select("id, state, created_at, workspaces!inner(name, organisation_id), organisation_requests!inner(kind, role, address_count, organisation_id, requested_by, subject_person_id, remove_now)")
    .eq("organisation_requests.organisation_id", admin.organisationId).eq("organisation_requests.requested_by", admin.personId).order("id", { ascending: false }).limit(100);
  if (error) throw new Error("The requests could not be read.");
  const requests = (data ?? []).map((r) => {
    const x = r as unknown as { id: number; state: string; created_at: string; workspaces: { name: string; organisation_id: string }; organisation_requests: { kind: string; role: string | null; address_count: number; subject_person_id: string | null; remove_now: boolean } };
    return { id: x.id, kind: x.organisation_requests.kind, // A Workspace that moved away keeps its line, but its name is no longer this Organisation's to see.
      workspaceName: x.workspaces.organisation_id === admin.organisationId ? x.workspaces.name : "a Workspace that has left", role: x.organisation_requests.role, addresses: x.organisation_requests.address_count, state: x.state, filedAt: x.created_at, subjectName: x.organisation_requests.subject_person_id, removeNow: x.organisation_requests.remove_now };
  });
  const subjects = [...new Set(requests.map((r) => r.subjectName).filter((x): x is string => !!x))];
  if (subjects.length) {
    const { data: people } = await db().from("profiles").select("id, name, erased_at").in("id", subjects);
    const named = new Map((people ?? []).map((p) => [p.id as string, p.erased_at ? "a former person" : ((p.name as string) || "Someone")]));
    for (const r of requests) if (r.subjectName) r.subjectName = named.get(r.subjectName) ?? "a former person";
  }
  const n = (s: string) => requests.filter((r) => r.state === s).length;
  return { waiting: n("waiting"), approved: n("approved"), declined: n("declined"), requests };
}

/** A waiting request as its Workspace's Owners and Admins see it in the inbox. */
export type InboxRequest = { id: number; kind: string; role: string | null; emails: string[]; requestedBy: string; filedAt: string; subjectId: string | null };

/** The inbox of one Workspace: what waits for its Owners and Admins. Empty where the Organisation screens are off. */
export async function openOrganisationRequests(actor: Actor): Promise<InboxRequest[]> {
  assertApprover(actor);
  const org = await organisationOfWorkspaceId(actor.workspaceId);
  if (!(await organisationAdminScreensOn(org.id))) return [];
  const { data, error } = await db().from("organisation_request_workspaces")
    .select("id, created_at, organisation_requests!inner(kind, role, emails, requested_by, organisation_id, subject_person_id)").eq("workspace_id", actor.workspaceId).eq("state", "waiting").order("id").limit(100);
  if (error) throw new Error("The requests could not be read.");
  const rows = (data ?? []).map((r) => r as unknown as { id: number; created_at: string; organisation_requests: { kind: string; role: string | null; emails: string[]; requested_by: string; organisation_id: string; subject_person_id: string | null } })
    // A request to remove someone is for the Owners; an Admin of the Workspace cannot answer it, so does not see it.
    .filter((r) => r.organisation_requests.organisation_id === org.id && (r.organisation_requests.kind !== "removal" || actor.role === "owner"));
  const names = new Map<string, string>();
  for (const r of rows) if (!names.has(r.organisation_requests.requested_by)) names.set(r.organisation_requests.requested_by, await name(r.organisation_requests.requested_by));
  return rows.map((r) => ({ id: r.id, kind: r.organisation_requests.kind, role: r.organisation_requests.role, emails: r.organisation_requests.emails, requestedBy: names.get(r.organisation_requests.requested_by) ?? "Someone", filedAt: r.created_at, subjectId: r.organisation_requests.subject_person_id }));
}

/** The daily job: an Owner or Admin who has not answered after 14 days is reminded once. Claims the rows first, so two runs never
 * remind twice. Returns how many requests were reminded. */
export async function remindOrganisationRequests(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - REMINDER_AFTER_DAYS * DAY).toISOString();
  const { data } = await db().from("organisation_request_workspaces").update({ reminded_at: now.toISOString() })
    .eq("state", "waiting").is("reminded_at", null).lte("created_at", before).select("workspace_id, organisation_requests!inner(kind, role, address_count, requested_by)");
  let n = 0;
  for (const r of data ?? []) {
    const x = r as unknown as { workspace_id: string; organisation_requests: { kind: string; role: string | null; address_count: number; requested_by: string } };
    const who = mailName(await name(x.organisation_requests.requested_by));
    await tellApprovers(x.workspace_id, "A request to add people is still waiting",
      `${who} asked you two weeks ago to ${x.organisation_requests.kind === "add" ? "add people to this Workspace" : "remove a person from this Workspace"}. It is still waiting for your answer. Nothing happens until you say yes or no.`);
    n++;
  }
  return n;
}

/** The Workspaces an add request may name: id and name only (the Demo, Practice, Trial and closed Workspaces are left out). */
export async function organisationWorkspaces(actor: { personId: string; organisationId: string }): Promise<{ id: string; name: string }[]> {
  const admin = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(admin.organisationId);
  const { data, error } = await db().from("workspaces").select("id, name").eq("organisation_id", admin.organisationId)
    .neq("id", DEMO_WORKSPACE_ID).is("practice_for", null).is("trial_ends_at", null).is("closed_because", null).order("created_at");
  if (error) throw new Error("The Workspaces could not be read.");
  return (data ?? []).map((w) => ({ id: w.id as string, name: w.name as string }));
}
