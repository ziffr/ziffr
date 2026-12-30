// Workspace Transfer (GLOSSARY: Workspace Transfer; spec 0114): a Workspace's Owner offers it to another Organisation, named by the
// email address of one of its Organisation Admins, and that person alone, as an Organisation Admin there, accepts or declines. Two yeses, both from a signed-in
// person, never a key or assistant. The move itself and every check that must hold together with it are one database transaction
// (accept_workspace_transfer). The Organisation Admin gains no Workspace Role and sees only the name, the people with their roles and
// how many Metrics there are. Offering answers the same whether or not the address belongs to anyone.
import { createHash } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { audit, recordAudit } from "./audit-log";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { refuseInDemo } from "./demo";
import { refreshGuestAllowance } from "./guest-allowance";
import { isAddress } from "./mail";
import { mailName } from "./mail-links";
import { assertNotMadeUp } from "./made-up-person";
import { refreshMetricLimits } from "./metric-limit-grants";
import { assertOrganisationAdminScreens, organisationAdminScreensOn, organisationScreensSwitchedOn } from "./organisation-gate";
import { writeOrganisationLog } from "./organisation-log";
import { mailFacts, mailOrganisationName, tell } from "./organisation-people";
import { organisationActor } from "./organisations";
import { personBlocked } from "./user-block";
import { refreshPeopleAllowance } from "./people-allowance";
import { openSecretRotating, sealSecret, slackOrganisationContext, whatsappOrganisationContext } from "./secrets";
import { refreshWorkspaceAllowance } from "./workspace-allowance";

/** How long an offer waits for an answer. */
export const TRANSFER_DAYS = 30;
/** Most offers one Workspace, and one person, may make in a day: each may send a mail to an address the Owner typed. */
export const MAX_OFFERS_PER_DAY = 5;
/** Most offer mails one address gets in a day. Further offers stand, without a mail: the sender is told nothing different. */
export const MAX_OFFER_MAILS_PER_ADDRESS = 3;

const UUID = /^[0-9a-f-]{36}$/i;
const NOT_ASKABLE = "Only a Workspace Owner, signed in, can offer it to another Organisation.";
const NOT_MOVABLE = "This Workspace cannot be moved to another Organisation.";
const GONE = "That offer is no longer waiting.";
const HOLDS_PLAN = "This Workspace is the only one that holds its Organisation's running Plan, so it cannot move now. An Owner has to cancel the Plan, or keep another Workspace in that Organisation, first.";

/** What the Owner sees in Workspace settings. */
export type WorkspaceTransferView = { waiting: { email: string; expiresAt: string } | null };

type Space = { id: string; name: string; organisation_id: string };

/** The Workspace, when it is one that can move at all; null otherwise. */
async function movable(workspaceId: string): Promise<Space | null> {
  if (workspaceId === DEMO_WORKSPACE_ID) return null;
  const { data, error } = await db().from("workspaces")
    .select("id, name, organisation_id, practice_for, showcase_id, closed_because, closed_by_admin_at, importing_at, deleting_at, organisations!inner(implicit)")
    .eq("id", workspaceId).maybeSingle();
  if (error) throw new Error("The Workspace could not be read.");
  if (!data) return null;
  const implicit = (data.organisations as unknown as { implicit: boolean }).implicit;
  if (implicit || data.practice_for || data.showcase_id || data.closed_because || data.closed_by_admin_at || data.importing_at || data.deleting_at) return null;
  return { id: data.id as string, name: data.name as string, organisation_id: data.organisation_id as string };
}

/** The settings' part for Workspace Transfer: null when it is not for this person or this Workspace. */
export async function workspaceTransferView(actor: Actor): Promise<WorkspaceTransferView | null> {
  if (actor.key || actor.viaKey || actor.role !== "owner" || !(await organisationScreensSwitchedOn()) || !(await movable(actor.workspaceId))) return null;
  const { data, error } = await db().from("workspace_transfers").select("to_email, expires_at").eq("workspace_id", actor.workspaceId)
    .eq("state", "waiting").gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error) throw new Error("The offer could not be read.");
  return { waiting: data ? { email: data.to_email as string, expiresAt: data.expires_at as string } : null };
}

/** A signed-in Owner of a movable Workspace, or refused. */
async function owner(actor: Actor, what: string): Promise<Space> {
  refuseInDemo(actor);
  if (actor.key || actor.viaKey || actor.role !== "owner") throw new Forbidden(NOT_ASKABLE);
  await assertNotMadeUp(actor, what);
  if (!(await organisationScreensSwitchedOn())) throw new Forbidden(NOT_MOVABLE);
  const space = await movable(actor.workspaceId);
  if (!space) throw new Refused(NOT_MOVABLE);
  if (await blockedThere(space.organisation_id, actor.personId)) throw new Forbidden(NOT_ASKABLE);
  return space;
}

/** The Organisation Admins an address names, outside the Organisation the Workspace is in, whose Organisation has the screens. */
async function adminsAt(email: string, from: string): Promise<{ organisationId: string; email: string }[]> {
  // An address is matched exactly (stored lower case), never as a pattern.
  const { data: people } = await db().from("profiles").select("id").eq("email", email).is("erased_at", null);
  if (!people?.length) return [];
  const { data: rows } = await db().from("organisation_admins").select("organisation_id").in("person_id", people.map((p) => p.id as string)).neq("organisation_id", from);
  const out: { organisationId: string; email: string }[] = [];
  for (const r of rows ?? []) if (await organisationAdminScreensOn(r.organisation_id as string)) out.push({ organisationId: r.organisation_id as string, email });
  return out;
}

/** Tells the Admin at the address, if there is one. Never awaited by the person offering: the time it takes would tell. */
async function tellAddressed(email: string, from: string, subject: string, text: (organisation: string) => string): Promise<void> {
  const found = await adminsAt(email, from);
  if (!found.length) return;
  const names = await Promise.all(found.map((f) => mailOrganisationName(f.organisationId)));
  await tell(email, subject, text(names.join(" or ")));
}

/** Mails the Admins of the Organisation the Workspace is (or was) in, and with `owners` its Owners, leaving out whoever acted
 * and anyone already told. */
async function tellBehind(space: { id: string; organisation_id: string }, except: string, owners: boolean, subject: string, text: string, told: Set<string> = new Set()): Promise<void> {
  const [admins, members] = await Promise.all([
    db().from("organisation_admins").select("person_id").eq("organisation_id", space.organisation_id),
    owners ? db().from("memberships").select("user_id").eq("workspace_id", space.id).eq("role", "owner") : Promise.resolve({ data: [] }),
  ]);
  const ids = new Set([...(admins.data ?? []).map((a) => a.person_id as string), ...(members.data ?? []).map((m) => m.user_id as string)]);
  for (const id of ids) {
    if (id === except || told.has(id)) continue;
    await tell((await mailFacts(id)).email, subject, text);
  }
}

/** The daily job: an offer nobody answered in time ends and its address goes; the address hash goes a day after the offer.
 * Returns how many offers ended. */
export async function expireWorkspaceTransfers(now = new Date()): Promise<number> {
  const { data, error } = await db().from("workspace_transfers").update({ state: "withdrawn", to_email: null, answered_at: now.toISOString() })
    .eq("state", "waiting").lte("expires_at", now.toISOString()).select("id");
  if (error) throw new Error("The old offers could not be ended.");
  await db().from("workspace_transfers").update({ to_hash: null }).neq("state", "waiting")
    .lt("created_at", new Date(now.getTime() - 86_400_000).toISOString()).not("to_hash", "is", null).throwOnError();
  return data?.length ?? 0;
}

/** The Owner offers the Workspace. The answer is the same whether or not the address is an Organisation Admin's. */
export async function offerWorkspaceTransfer(actor: Actor, input: { email: string }): Promise<{ expiresAt: string }> {
  const space = await owner(actor, "offer a Workspace to another Organisation");
  const email = String(input?.email ?? "").trim().toLowerCase();
  if (email.length > 320 || !isAddress(email)) throw new Refused("Enter a valid email address.");
  const now = new Date();
  await db().from("workspace_transfers").update({ state: "withdrawn", to_email: null, answered_at: now.toISOString() })
    .eq("workspace_id", space.id).eq("state", "waiting").lte("expires_at", now.toISOString()).throwOnError();
  const { data: holds, error: holdsError } = await db().rpc("workspace_holds_paid_plan", { p_workspace: space.id });
  if (holdsError) throw new Error("The Plan could not be read.");
  if (holds) throw new Refused(HOLDS_PLAN);
  const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
  for (const [column, value] of [["workspace_id", space.id], ["offered_by", actor.personId]] as const) {
    const { count, error } = await db().from("workspace_transfers").select("id", { count: "exact", head: true }).eq(column, value).gt("created_at", dayAgo);
    if (error || count === null) throw new Error("The offers could not be counted.");
    if (count >= MAX_OFFERS_PER_DAY) throw new Refused("That is enough offers for one day. Try again tomorrow.");
  }
  const expiresAt = new Date(now.getTime() + TRANSFER_DAYS * 86_400_000).toISOString();
  const hash = createHash("sha256").update(email).digest("hex");
  const { data: made, error } = await db().from("workspace_transfers").insert({ workspace_id: space.id, from_organisation_id: space.organisation_id, offered_by: actor.personId, to_email: email, to_hash: hash, expires_at: expiresAt }).select("id, created_at").single();
  if (error?.code === "23505") throw new Refused("An offer is already waiting. Withdraw it first.");
  if (error || !made) throw new Error("The offer could not be made.");
  // Counted after the insert, up to this offer, so offers made at once from several Workspaces cannot all count themselves first.
  const { count: toThem, error: toError } = await db().from("workspace_transfers").select("id", { count: "exact", head: true })
    .eq("to_hash", hash).gt("created_at", dayAgo).lte("created_at", made.created_at as string);
  const mail = !toError && toThem !== null && toThem <= MAX_OFFER_MAILS_PER_ADDRESS;
  if (mail) await db().from("workspace_transfers").update({ mailed: true }).eq("id", made.id).throwOnError();
  await audit(actor, { kind: "workspace.move_offered", object: { type: "workspace", id: space.id, name: space.name }, details: { to: email } });
  await writeOrganisationLog({ organisationId: space.organisation_id, kind: "Workspace move offered", actorId: actor.personId, details: { workspaceName: space.name } });
  const who = (await mailFacts(actor.personId)).name;
  const name = mailName(space.name);
  await tellBehind(space, actor.personId, true, `${who} offers the Workspace ${name} to another Organisation`,
    `${who} offered to move the Workspace ${name} out of your Organisation into another one. Nothing moves until an Organisation Admin there says yes. If it should not move, an Owner of the Workspace can withdraw the offer in Workspace settings.`);
  if (mail) void tellAddressed(email, space.organisation_id, `${who} offers you the Workspace ${name}`,
    (org) => `${who} offers to move the Workspace ${name} into ${org}, which you look after on Ziffr. Nothing happens until you say yes. To see who is in it and answer, sign in to Ziffr, open Workspace settings and choose Workspace moves. The offer waits for ${TRANSFER_DAYS} days.`)
    .catch(() => undefined);
  return { expiresAt };
}

/** The Owner takes the waiting offer back. */
export async function withdrawWorkspaceTransfer(actor: Actor): Promise<void> {
  const space = await owner(actor, "withdraw an offer of a Workspace");
  const { data: was } = await db().from("workspace_transfers").select("id, to_email, mailed").eq("workspace_id", space.id).eq("state", "waiting").maybeSingle();
  if (!was) throw new Refused(GONE);
  const { data: done, error } = await db().from("workspace_transfers").update({ state: "withdrawn", to_email: null, answered_by: actor.personId, answered_at: new Date().toISOString() })
    .eq("id", was.id).eq("state", "waiting").select("id");
  if (error) throw new Error("The offer could not be withdrawn.");
  if (!done?.length) throw new Refused(GONE);
  await audit(actor, { kind: "workspace.move_withdrawn", object: { type: "workspace", id: space.id, name: space.name } });
  await writeOrganisationLog({ organisationId: space.organisation_id, kind: "Workspace move withdrawn", actorId: actor.personId, details: { workspaceName: space.name } });
  const who = (await mailFacts(actor.personId)).name;
  const name = mailName(space.name);
  if (was.mailed) void tellAddressed(was.to_email as string, space.organisation_id, `The offer of the Workspace ${name} was withdrawn`,
    () => `${who} took back the offer to move the Workspace ${name} into your Organisation. There is nothing for you to do.`)
    .catch(() => undefined);
}

/** One waiting offer as an Organisation Admin sees it: what they would see afterwards, and no more. */
export type IncomingWorkspaceTransfer = {
  id: string; workspaceName: string; offeredBy: string; expiresAt: string; metrics: number;
  people: { name: string; email: string | null; role: string }[];
};

type Waiting = { id: string; workspaceId: string; from: string; offeredBy: string; expiresAt: string };

/** The offers this Admin may answer for this Organisation: addressed to their own address, nobody else's. The one check behind list, accept and decline. */
async function waitingFor(organisationId: string, personId: string): Promise<Waiting[]> {
  const { data: me, error } = await db().from("profiles").select("email").eq("id", personId).is("erased_at", null).maybeSingle();
  if (error) throw new Error("The offers could not be read.");
  if (!me?.email) return [];
  const { data, error: e3 } = await db().from("workspace_transfers").select("id, workspace_id, from_organisation_id, offered_by, expires_at")
    .eq("state", "waiting").eq("to_email", String(me.email).toLowerCase()).neq("from_organisation_id", organisationId).gt("expires_at", new Date().toISOString()).order("created_at").limit(100);
  if (e3) throw new Error("The offers could not be read.");
  const offers: Waiting[] = [];
  // An offer whose maker may no longer make it is as if it were not there: checked before anything about the Workspace is read.
  for (const r of data ?? []) {
    const offer = { id: r.id as string, workspaceId: r.workspace_id as string, from: r.from_organisation_id as string, offeredBy: r.offered_by as string, expiresAt: r.expires_at as string };
    if (await mayStillOffer(offer)) offers.push(offer);
  }
  return offers;
}

/** Whether the person who made the offer is still an Owner of the Workspace and not blocked, there or anywhere. */
async function mayStillOffer(offer: Waiting): Promise<boolean> {
  const { data, error } = await db().from("memberships").select("role").eq("workspace_id", offer.workspaceId).eq("user_id", offer.offeredBy).maybeSingle();
  if (error) throw new Error("The offers could not be read.");
  return data?.role === "owner" && !(await blockedThere(offer.from, offer.offeredBy));
}

/** Whether the person is blocked on the Installation or in this Organisation. */
async function blockedThere(organisationId: string, personId: string): Promise<boolean> {
  if (await personBlocked(personId)) return true;
  const { data, error } = await db().from("organisation_blocks").select("person_id").eq("organisation_id", organisationId).eq("person_id", personId).maybeSingle();
  if (error) throw new Error("The offers could not be read.");
  return !!data;
}

/** The acting Organisation Admin, behind the screens' gate. */
async function admin(actor: { personId: string; organisationId: string }) {
  const a = await organisationActor(actor, actor.organisationId);
  await assertOrganisationAdminScreens(a.organisationId);
  return a;
}

/** The offers an Organisation Admin can answer. */
export async function incomingWorkspaceTransfers(actor: { personId: string; organisationId: string }): Promise<IncomingWorkspaceTransfer[]> {
  const a = await admin(actor);
  const out: IncomingWorkspaceTransfer[] = [];
  for (const offer of await waitingFor(a.organisationId, a.personId)) {
    const [space, members, metrics] = await Promise.all([
      movable(offer.workspaceId),
      db().from("memberships").select("role, profiles!inner(name, email)").eq("workspace_id", offer.workspaceId),
      db().from("metrics").select("id", { count: "exact", head: true }).eq("workspace_id", offer.workspaceId),
    ]);
    if (members.error || metrics.error) throw new Error("The offers could not be read.");
    const people = (members.data ?? []).map((m) => {
      const p = m.profiles as unknown as { name: string | null; email: string | null };
      return { name: p.name || p.email || "Someone", email: p.email, role: m.role as string };
    }).sort((x, y) => x.name.localeCompare(y.name));
    if (!space || space.organisation_id !== offer.from) continue;
    out.push({ id: offer.id, workspaceName: space.name, offeredBy: (await mailFacts(offer.offeredBy)).name, expiresAt: offer.expiresAt, metrics: metrics.count ?? 0, people });
  }
  return out;
}

/** An Organisation Admin declines: nothing moves. */
export async function declineWorkspaceTransfer(actor: { personId: string; organisationId: string }, transferId: string): Promise<void> {
  const a = await admin(actor);
  await assertNotMadeUp(a, "answer an offer of a Workspace");
  const offer = UUID.test(String(transferId)) ? (await waitingFor(a.organisationId, a.personId)).find((o) => o.id === transferId) : undefined;
  if (!offer) throw new Refused(GONE);
  const { data: done, error } = await db().from("workspace_transfers").update({ state: "declined", to_email: null, to_organisation_id: a.organisationId, answered_by: a.personId, answered_at: new Date().toISOString() })
    .eq("id", offer.id).eq("state", "waiting").select("id");
  if (error) throw new Error("The offer could not be declined.");
  if (!done?.length) throw new Refused(GONE);
  const { data: space } = await db().from("workspaces").select("name").eq("id", offer.workspaceId).maybeSingle();
  const name = String(space?.name ?? "a Workspace");
  await recordAudit(offer.workspaceId, a.personId, { kind: "workspace.move_declined", object: { type: "workspace", id: offer.workspaceId, name } });
  for (const organisationId of [offer.from, a.organisationId])
    await writeOrganisationLog({ organisationId, kind: "Workspace move declined", actorId: a.personId, details: { workspaceName: name } });
  const [to, org] = await Promise.all([mailFacts(offer.offeredBy), mailOrganisationName(a.organisationId)]);
  await tell(to.email, `${org} did not take in the Workspace ${mailName(name)}`, `The offer to move the Workspace ${mailName(name)} into ${org} was declined. Nothing changed.`);
}

/** The words for each refusal of the database's accept. */
const REFUSALS: Record<string, string> = {
  gone: GONE,
  owner_gone: "The person who offered it is no longer an Owner of that Workspace. Ask an Owner to offer it again.",
  not_movable: NOT_MOVABLE,
  paid_plan: "This Workspace cannot move right now. Ask its Owner.",
  blocked: "Someone in that Workspace is blocked in your Organisation. Unblock them, or ask the Owner to remove them, then accept again.",
  slack_shared: "Its Slack connection is also used by other Workspaces of its Organisation. An Owner has to disconnect Slack first.",
  slack_taken: "Your Organisation already has Slack connected. An Owner of that Workspace has to disconnect its Slack first.",
  whatsapp_shared: "Its WhatsApp connection is also used by other Workspaces of its Organisation. An Owner has to disconnect WhatsApp first.",
  whatsapp_taken: "Your Organisation already has WhatsApp connected. An Owner of that Workspace has to disconnect its WhatsApp first.",
  workspace_allowance: "Your Organisation has no room for another Workspace.",
  people_allowance: "Your Organisation has no room for the people in that Workspace.",
  guest_allowance: "Your Organisation has no room for the Guests in that Workspace.",
  metric_pool: "Your Organisation's plan has no room for the Metrics in that Workspace.",
  retry: "A chat connection changed while you were accepting. Try again.",
};

/** The chat apps' secrets that are sealed for the old Organisation, sealed for the new one. A value that cannot be opened is left
 * out, and the database then refuses the move rather than leave a connection that no longer opens. */
async function resealed(workspaceId: string, from: string, to: string) {
  const out: Record<string, string> = {};
  const again = (key: string, value: string, oldContext: string, newContext: string) => {
    const opened = openSecretRotating(value, oldContext);
    if (opened) Object.assign(out, { [`${key}_old`]: value, [`${key}_new`]: sealSecret(opened.plain, newContext) });
  };
  const [slack, whatsapp] = await Promise.all([
    db().from("slack_installations").select("bot_token").eq("workspace_id", workspaceId).eq("token_sealed_by", "organisation").is("revoked_at", null).maybeSingle(),
    db().from("whatsapp_connections").select("app_secret, token").eq("workspace_id", workspaceId).eq("secrets_sealed_by", "organisation").maybeSingle(),
  ]);
  if (slack.error || whatsapp.error) throw new Error("The connections could not be read.");
  if (slack.data) again("p_slack", slack.data.bot_token as string, slackOrganisationContext(from), slackOrganisationContext(to));
  if (whatsapp.data) {
    again("p_wa_secret", whatsapp.data.app_secret as string, whatsappOrganisationContext(from, "app_secret"), whatsappOrganisationContext(to, "app_secret"));
    again("p_wa_token", whatsapp.data.token as string, whatsappOrganisationContext(from, "token"), whatsappOrganisationContext(to, "token"));
  }
  return out;
}

/** What accept_workspace_transfer answers. */
type Moved = { workspaceId: string; from: string; offeredBy: string; slack: string | null; whatsapp: string | null; offers: { workspaceId: string; offers: number }[]; requestsWithdrawn: number; addWithoutAskingOff: boolean };

/** An Organisation Admin accepts: the Workspace now belongs to their Organisation. They gain no Role in it. */
export async function acceptWorkspaceTransfer(actor: { personId: string; organisationId: string }, transferId: string): Promise<void> {
  const a = await admin(actor);
  await assertNotMadeUp(a, "answer an offer of a Workspace");
  const offer = UUID.test(String(transferId)) ? (await waitingFor(a.organisationId, a.personId)).find((o) => o.id === transferId) : undefined;
  if (!offer) throw new Refused(GONE);
  // The stored limits the database checks against, resolved again first.
  await Promise.all([refreshWorkspaceAllowance(a.organisationId), refreshPeopleAllowance(a.organisationId), refreshGuestAllowance(a.organisationId), refreshMetricLimits(a.organisationId)]);
  const secrets = await resealed(offer.workspaceId, offer.from, a.organisationId);
  const { data, error } = await db().rpc("accept_workspace_transfer", { p_transfer: offer.id, p_org: a.organisationId, p_admin: a.personId, ...secrets });
  if (error?.code === "ZF0O2") throw new Refused(REFUSALS[error.message] ?? GONE);
  if (error) throw new Error("The Workspace could not be moved.");
  const moved = data as Moved;
  // The move stands from here on. What follows is brought up to date again by the next reading if it fails now.
  await Promise.all([refreshMetricLimits(moved.from), refreshMetricLimits(a.organisationId)]).catch(() => console.error("Workspace Transfer: the Metric limits were not refreshed."));
  const { data: space } = await db().from("workspaces").select("name").eq("id", moved.workspaceId).maybeSingle();
  const name = String(space?.name ?? "a Workspace");
  await recordAudit(moved.workspaceId, a.personId, { kind: "workspace.moved", object: { type: "workspace", id: moved.workspaceId, name } });
  if (moved.addWithoutAskingOff) await recordAudit(moved.workspaceId, a.personId, { kind: "org_add.off", object: { type: "workspace", id: moved.workspaceId, name } });
  for (const other of moved.offers) {
    await recordAudit(moved.workspaceId, a.personId, { kind: "offer.ended_by_move", object: { type: "workspace", id: moved.workspaceId, name }, details: { count: other.offers } });
    await recordAudit(other.workspaceId, null, { kind: "offer.ended_by_move", object: { type: "workspace", id: moved.workspaceId, name }, details: { count: other.offers } });
  }
  const [org, owners, admins] = await Promise.all([
    mailOrganisationName(a.organisationId),
    db().from("memberships").select("user_id").eq("workspace_id", moved.workspaceId).eq("role", "owner"),
    db().from("organisation_admins").select("person_id").eq("organisation_id", a.organisationId),
  ]);
  const subject = `The Workspace ${mailName(name)} now belongs to ${org}`;
  const ownerIds = new Set((owners.data ?? []).map((o) => o.user_id as string));
  const adminIds = new Set((admins.data ?? []).map((o) => o.person_id as string));
  await tellBehind({ id: moved.workspaceId, organisation_id: moved.from }, a.personId, false, `The Workspace ${mailName(name)} has left your Organisation`,
    `The Workspace ${mailName(name)} now belongs to another Organisation: one of its Owners offered it and it was accepted there. It no longer counts towards yours.`,
    new Set([...ownerIds, ...adminIds]));
  for (const id of new Set([...ownerIds, ...adminIds])) {
    const facts = await mailFacts(id);
    await tell(facts.email, subject, ownerIds.has(id)
      ? `The Workspace ${mailName(name)} now belongs to ${org}. Nothing inside it changed: Metrics, values, people, roles, Feeds, Connections and keys are as before. ${org}'s rules apply from now on. To move it back, offer it again in Workspace settings.`
      : `The Workspace ${mailName(name)} now belongs to ${org}, which you look after. You have no role in it: its Owners decide who reads it.`);
  }
}
