// The Billing Owner (GLOSSARY: Billing Owner, Owner, Feature Access; spec 0081, ticket #1886): the one Owner whose account
// pays for a Workspace's Feature Access. It is recorded in `workspace_billing` and moves only by consent, in two steps: the
// Billing Owner offers (`offerBilling`), the Owner offered accepts (`acceptBilling`) or declines; the offer can be withdrawn.
// Transferring ownership or changing a role never gives it to anyone; a person who stops being an Owner stops being the
// Billing Owner (a database trigger clears it, and any offer to them), so promoting them again does not revive it. Stricter on purpose: when the Billing Owner is no longer an
// Owner, `billingOwnerOf` answers null and the gate says "no feature" until an Owner takes billing over by an offer to
// themselves, which they accept: billing never moves silently to whoever is next in line. An offer does not expire.
import { Forbidden, Refused, type Actor } from "./actor";
import { audit } from "./audit-log";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";

type Billing = { billing_owner_id: string | null; pending_billing_owner_id: string | null };

async function isOwner(workspaceId: string, personId: string): Promise<boolean> {
  const { data, error } = await db().from("memberships").select("role").eq("workspace_id", workspaceId).eq("user_id", personId).maybeSingle();
  if (error) throw new Error("The Owner could not be read.");
  return data?.role === "owner";
}

async function nameOf(personId: string): Promise<string> {
  const { data } = await db().from("profiles").select("name").eq("id", personId).maybeSingle();
  return (data?.name as string | undefined) ?? "someone";
}

async function read(workspaceId: string): Promise<Billing> {
  const { data, error } = await db().from("workspace_billing").select("billing_owner_id, pending_billing_owner_id").eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw new Error("Billing could not be read.");
  return { billing_owner_id: (data?.billing_owner_id as string | null | undefined) ?? null, pending_billing_owner_id: (data?.pending_billing_owner_id as string | null | undefined) ?? null };
}

/** The Workspace's Billing Owner if they are still an Owner of it, else null (internal: the gate's account, no Actor). */
export async function billingOwnerOf(workspaceId: string): Promise<string | null> {
  const { billing_owner_id: id } = await read(workspaceId);
  return id && (await isOwner(workspaceId, id)) ? id : null;
}

/** What an Owner may see of billing: who pays (a person id), whether they still are an Owner, and who was offered it. */
export type BillingState = { billingOwnerId: string | null; billingOwnerIsOwner: boolean; pendingId: string | null };

/** The Billing Owner and any open offer, for an Owner of the Workspace. Not for the demo; nobody else asks. */
export async function billingState(actor: Actor): Promise<BillingState> {
  if (actor.key || actor.role !== "owner") throw new Forbidden("Only an Owner sees billing.");
  const b = await read(actor.workspaceId);
  return { billingOwnerId: b.billing_owner_id, billingOwnerIsOwner: b.billing_owner_id ? await isOwner(actor.workspaceId, b.billing_owner_id) : false, pendingId: b.pending_billing_owner_id };
}

/** What the Billing screen shows an Owner: the names, and the Owners who could be offered billing. */
export type BillingScreen = { billingOwner: { id: string; name: string } | null; pending: { id: string; name: string } | null; owners: { id: string; name: string }[] };

/** The Billing section's data for an Owner: who pays (a name), the open offer, and this Workspace's Owners. Only names of
 * Owners of this Workspace, which an Owner already sees; nothing else leaves. */
export async function billingScreen(actor: Actor): Promise<BillingScreen> {
  const s = await billingState(actor);
  const { data, error } = await db().from("memberships").select("user_id, profiles(name)").eq("workspace_id", actor.workspaceId).eq("role", "owner");
  if (error) throw new Error("The Owners could not be read.");
  const owners = (data ?? []).map((r) => ({ id: r.user_id as string, name: ((r.profiles as unknown as { name: string | null } | null)?.name) || "Someone" })).sort((a, b) => a.name.localeCompare(b.name));
  const find = (id: string | null) => (id ? owners.find((o) => o.id === id) ?? null : null);
  return { billingOwner: s.billingOwnerIsOwner ? find(s.billingOwnerId) : null, pending: find(s.pendingId), owners };
}

function assertSignedInOwner(actor: Actor): void {
  if (actor.workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden("Billing is not changed in the demo.");
  if (actor.key || actor.role !== "owner") throw new Forbidden("Only an Owner handles billing.");
}

/** Offers billing to an Owner (spec 0081). Allowed to the Billing Owner, or to any Owner while the Workspace has no Billing
 * Owner (none recorded, or they are no longer an Owner). The person offered must be an Owner of this Workspace; nothing
 * changes until they accept. A second offer replaces the first. */
export async function offerBilling(actor: Actor, personId: string): Promise<void> {
  assertSignedInOwner(actor);
  const to = String(personId);
  const b = await read(actor.workspaceId);
  const current = b.billing_owner_id && (await isOwner(actor.workspaceId, b.billing_owner_id)) ? b.billing_owner_id : null;
  if (current && current !== actor.personId) throw new Forbidden("Only the Billing Owner offers billing.");
  if (!(await isOwner(actor.workspaceId, to))) throw new Forbidden("Billing goes to an Owner of this Workspace.");
  // Writes only the offer, and only while the Billing Owner is still the one read: an accept in between is not undone.
  const { data, error } = await db().rpc("workspace_billing_offer", { p_workspace: actor.workspaceId, p_expected: b.billing_owner_id, p_pending: to });
  if (error) throw new Error("The offer could not be saved.");
  if (data !== true) throw new Refused("Billing changed meanwhile. Reload and try again.");
  await audit(actor, { kind: "billing.offered", object: { type: "person", id: to, name: await nameOf(to) }, details: {} });
}

/** The person offered takes billing over: they must still be an Owner and be the one offered. Written only over the
 * offer that was read, so two answers at once cannot both stand. */
export async function acceptBilling(actor: Actor): Promise<void> {
  assertSignedInOwner(actor);
  if (!(await isOwner(actor.workspaceId, actor.personId))) throw new Forbidden("Billing was not offered to you.");
  const { data, error } = await db().from("workspace_billing").update({ billing_owner_id: actor.personId, pending_billing_owner_id: null, updated_at: new Date().toISOString() })
    .eq("workspace_id", actor.workspaceId).eq("pending_billing_owner_id", actor.personId).select("workspace_id");
  if (error) throw new Error("Billing could not be taken over.");
  if (!data?.length) throw new Forbidden("Billing was not offered to you.");
  await audit(actor, { kind: "billing.accepted", object: { type: "person", id: actor.personId, name: await nameOf(actor.personId) }, details: {} });
}

/** The person offered says no: the offer is cleared and the Billing Owner stays. */
export async function declineBilling(actor: Actor): Promise<void> {
  if (actor.key || actor.workspaceId === DEMO_WORKSPACE_ID) throw new Forbidden("Billing was not offered to you.");
  const { data, error } = await db().from("workspace_billing").update({ pending_billing_owner_id: null, updated_at: new Date().toISOString() })
    .eq("workspace_id", actor.workspaceId).eq("pending_billing_owner_id", actor.personId).select("workspace_id");
  if (error) throw new Error("The offer could not be declined.");
  if (!data?.length) throw new Forbidden("Billing was not offered to you.");
  await audit(actor, { kind: "billing.declined", object: { type: "person", id: actor.personId, name: await nameOf(actor.personId) }, details: {} });
}

/** The Billing Owner (or any Owner while there is none) withdraws an open offer. */
export async function cancelBillingOffer(actor: Actor): Promise<void> {
  assertSignedInOwner(actor);
  const b = await read(actor.workspaceId);
  const current = b.billing_owner_id && (await isOwner(actor.workspaceId, b.billing_owner_id)) ? b.billing_owner_id : null;
  if (current && current !== actor.personId) throw new Forbidden("Only the Billing Owner withdraws an offer.");
  if (!b.pending_billing_owner_id) return;
  // Cleared only while it is still the offer that was read: an offer made meanwhile to someone else stands.
  const { data: cleared, error } = await db().from("workspace_billing").update({ pending_billing_owner_id: null, updated_at: new Date().toISOString() })
    .eq("workspace_id", actor.workspaceId).eq("pending_billing_owner_id", b.pending_billing_owner_id).select("workspace_id");
  if (error) throw new Error("The offer could not be withdrawn.");
  if (!cleared?.length) throw new Refused("Billing changed meanwhile. Reload and try again.");
  await audit(actor, { kind: "billing.cancelled", object: { type: "person", id: b.pending_billing_owner_id, name: await nameOf(b.pending_billing_owner_id) }, details: {} });
}
