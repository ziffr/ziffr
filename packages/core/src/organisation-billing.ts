// The Billing Owner of an Organisation (GLOSSARY: Billing Owner, Organisation, Organisation Admin, Organisation Log; spec 0114a, ticket
// #3031): one person per Organisation, recorded in `organisation_billing`. The effective holder is the stored one while they still hold a
// role in the Organisation, else the first Organisation Admin. It moves only by consent: the holder offers, the person offered accepts or
// declines, the offer can be withdrawn; the one exception is the first buyer (an Organisation Admin who buys while nobody is named and no
// Plan is paid). Only the effective holder offers, or any Admin once a stored holder has left (`holder_left_at`); an Admin never takes billing
// from a holder who is still there, nor by offering it to themselves. Every check runs against the database (the functions of
// 20270731000000_organisation_billing.sql and its follow-ups, under a lock), never from a role the caller carries. Dormant until the Installation switch of
// spec 0114a ticket A5: nothing here changes what the gate reads. Never for a key, a made-up person or the implicit Organisation (the
// demo's). Visibility: who holds billing is shown only to the Organisation's Admins and the holder; the person offered also learns who
// offered, because that is the question they are asked.
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { assertNotMadeUp } from "./made-up-person";
import { organisationActor } from "./organisations";
import { writeOrganisationLog } from "./organisation-log";

/** The person asking: a signed-in person, never a key. */
export type BillingPerson = { personId: string; key?: undefined };

/** A person with a name, as the Organisation's Admins already see them. */
export type BillingPersonName = { id: string; name: string };

/** What the Organisation's Admins and its Billing Owner see of billing. */
export type OrganisationBillingState = {
  billingOwner: BillingPersonName | null;
  /** True while nobody is named (or the named person left): the first Organisation Admin holds it by default. */
  isDefault: boolean;
  pending: BillingPersonName | null;
  /** What the person asking may do: offer or withdraw (the holder; any Admin only once a named holder has left). */
  mayOffer: boolean;
  isBillingOwner: boolean;
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const NOT_HANDLED = "You cannot handle billing for this Organisation.";
const cleanId = (v: unknown): string => { if (typeof v !== "string" || !ID.test(v)) throw new Refused("That person was not found."); return v; };

async function nameOf(personId: string): Promise<string> {
  const { data } = await db().from("profiles").select("name").eq("id", personId).maybeSingle();
  return (data?.name as string | null | undefined) || "Someone";
}

async function rpc<T>(fn: string, args: Record<string, unknown>, what: string): Promise<T> {
  const { data, error } = await db().rpc(fn, args);
  if (error) throw new Error(what);
  return data as T;
}

// Every operation starts here: a person, not a key, not made up, and an Organisation that may hold a Plan (the implicit one, the demo's, may not).
async function start(person: BillingPerson, organisationId: string): Promise<string> {
  if (person.key) throw new Forbidden("Only a signed-in person handles billing.");
  await assertNotMadeUp(person, "do that in a Showcase");
  // One answer for a malformed id, an unknown Organisation and the implicit one, so the answer does not tell which exist.
  if (typeof organisationId !== "string" || !/^[0-9a-f-]{36}$/i.test(organisationId)) throw new Forbidden(NOT_HANDLED);
  const { data, error } = await db().from("organisations").select("implicit").eq("id", organisationId).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  if (!data || data.implicit) throw new Forbidden(NOT_HANDLED);
  return organisationId;
}

/** The Organisation's effective Billing Owner (a person id), or null for the implicit Organisation or one without an Admin. Internal: no Actor, the caller decides who may ask. */
export async function effectiveBillingOwnerOf(organisationId: string): Promise<string | null> {
  return rpc<string | null>("organisation_effective_billing_owner", { p_org: organisationId }, "Billing could not be read.");
}

async function isAdmin(person: BillingPerson, organisationId: string): Promise<boolean> {
  try { await organisationActor(person, organisationId); return true; } catch (e) { if (e instanceof Forbidden) return false; throw e; }
}

/** Who holds billing and any open offer, for an Organisation Admin or the Billing Owner; Forbidden for anyone else. */
export async function organisationBillingState(person: BillingPerson, organisationId: string): Promise<OrganisationBillingState> {
  await start(person, organisationId);
  const holder = await effectiveBillingOwnerOf(organisationId);
  const admin = await isAdmin(person, organisationId);
  if (!admin && holder !== person.personId) throw new Forbidden(NOT_HANDLED);
  const stored = await rpc<string | null>("organisation_billing_stored_holder", { p_org: organisationId }, "Billing could not be read.");
  const { data, error } = await db().from("organisation_billing").select("pending_billing_owner_id").eq("organisation_id", organisationId).maybeSingle();
  if (error) throw new Error("Billing could not be read.");
  const pendingId = (data?.pending_billing_owner_id as string | null | undefined) ?? null;
  const mayOffer = await rpc<boolean>("organisation_billing_may_offer", { p_org: organisationId, p_person: person.personId }, "Billing could not be read.");
  return {
    billingOwner: holder ? { id: holder, name: await nameOf(holder) } : null,
    isDefault: stored === null,
    pending: pendingId ? { id: pendingId, name: await nameOf(pendingId) } : null,
    mayOffer,
    isBillingOwner: holder === person.personId,
  };
}

/** The holder offers billing to a person who holds a role in the Organisation (or, while none is named, any Admin offers). Nothing changes until they accept. A second offer replaces the first. */
export async function offerOrganisationBilling(person: BillingPerson, organisationId: string, toPersonId: unknown): Promise<void> {
  await start(person, organisationId);
  const to = cleanId(toPersonId);
  const result = await rpc<string>("organisation_billing_offer", { p_org: organisationId, p_from: person.personId, p_to: to }, "The offer could not be saved.");
  if (result === "not_holder") throw new Forbidden("Only the Billing Owner offers billing.");
  if (result === "not_eligible") throw new Refused("Billing goes to a person who holds a role in this Organisation.");
  if (result !== "ok") throw new Forbidden(NOT_HANDLED);
  await writeOrganisationLog({ organisationId, kind: "Billing offered", actorId: person.personId, subjectPersonId: to });
}

/** The person offered takes billing over: they must still hold a role, not be blocked, and be the one offered. */
export async function acceptOrganisationBilling(person: BillingPerson, organisationId: string): Promise<void> {
  await start(person, organisationId);
  const before = await effectiveBillingOwnerOf(organisationId);
  const wrote = await rpc<boolean>("organisation_billing_accept", { p_org: organisationId, p_person: person.personId }, "Billing could not be taken over.");
  if (!wrote) throw new Forbidden("Billing was not offered to you.");
  await writeOrganisationLog({ organisationId, kind: "Billing accepted", actorId: person.personId, subjectPersonId: person.personId });
  // The old holder hears that billing moved (only while billing is at the Organisation); never throws.
  await (await import("./organisation-billing-mail")).announceBillingMoved(organisationId, before);
}

/** The person offered says no: the offer is cleared and the holder stays. */
export async function declineOrganisationBilling(person: BillingPerson, organisationId: string): Promise<void> {
  await start(person, organisationId);
  const { data, error } = await db().from("organisation_billing").update({ pending_billing_owner_id: null, updated_at: new Date().toISOString() })
    .eq("organisation_id", organisationId).eq("pending_billing_owner_id", person.personId).select("organisation_id");
  if (error) throw new Error("The offer could not be declined.");
  if (!data?.length) throw new Forbidden("Billing was not offered to you.");
  await writeOrganisationLog({ organisationId, kind: "Billing declined", actorId: person.personId, subjectPersonId: person.personId });
}

/** Whoever may offer withdraws an open offer. Nothing else changes. */
export async function withdrawOrganisationBillingOffer(person: BillingPerson, organisationId: string): Promise<void> {
  await start(person, organisationId);
  const { data, error } = await db().rpc("organisation_billing_withdraw", { p_org: organisationId, p_person: person.personId });
  if (error) {
    if (String(error.message).includes("not_holder")) throw new Forbidden("Only the Billing Owner withdraws an offer.");
    throw new Error("The offer could not be withdrawn.");
  }
  if (typeof data === "string") await writeOrganisationLog({ organisationId, kind: "Billing offer withdrawn", actorId: person.personId, subjectPersonId: data });
}

/** The first buyer: an Organisation Admin who buys while nobody is named and no Plan is paid becomes the Billing Owner. True when it took effect (so the other Admins can be told); false changes nothing. */
export async function takeBillingAsFirstBuyer(person: BillingPerson, organisationId: string): Promise<boolean> {
  await start(person, organisationId);
  const before = await effectiveBillingOwnerOf(organisationId);
  const took = await rpc<boolean>("organisation_billing_first_buyer", { p_org: organisationId, p_person: person.personId }, "Billing could not be taken over.");
  if (took) {
    await writeOrganisationLog({ organisationId, kind: "Billing taken by first buyer", actorId: person.personId, subjectPersonId: person.personId });
    await (await import("./organisation-billing-mail")).announceBillingMoved(organisationId, before);
  }
  return took;
}

/** An offer waiting for a person. */
export type BillingOffer = { organisationId: string; organisationName: string; offeredBy: string | null };

/** The offers of billing made to this person, across Organisations (their own, no one else's), for the entry on Home. Only offers they can still accept. */
export async function billingOffersFor(person: BillingPerson): Promise<BillingOffer[]> {
  if (person.key) throw new Forbidden("Only a signed-in person handles billing.");
  const { data, error } = await db().from("organisation_billing").select("organisation_id, offered_by, organisations(name, implicit)").eq("pending_billing_owner_id", person.personId);
  if (error) throw new Error("Billing could not be read.");
  const out: BillingOffer[] = [];
  for (const r of (data ?? []) as unknown as { organisation_id: string; offered_by: string | null; organisations: { name: string; implicit: boolean } | null }[]) {
    if (!r.organisations || r.organisations.implicit) continue;
    if (!(await rpc<boolean>("organisation_person_holds_role", { p_org: r.organisation_id, p_person: person.personId }, "Billing could not be read."))) continue;
    // Only an offer whose offerer may still offer can be accepted (same rule as accept), and it names who made it.
    if (!r.offered_by || !(await rpc<boolean>("organisation_billing_may_offer", { p_org: r.organisation_id, p_person: r.offered_by }, "Billing could not be read."))) continue;
    out.push({ organisationId: r.organisation_id, organisationName: r.organisations.name, offeredBy: await nameOf(r.offered_by) });
  }
  return out;
}
