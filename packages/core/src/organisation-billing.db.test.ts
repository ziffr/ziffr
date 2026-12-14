// The Billing Owner of an Organisation against the real database (GLOSSARY: Billing Owner; spec 0114a, ticket #3031): the default holder,
// first buyer, offer and accept by consent, leaving, blocking, and who may see or change it.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { Forbidden, Refused } from "./actor";
import {
  acceptOrganisationBilling, billingOffersFor, declineOrganisationBilling, effectiveBillingOwnerOf, offerOrganisationBilling,
  organisationBillingState, takeBillingAsFirstBuyer, withdrawOrganisationBillingOffer,
} from "./organisation-billing";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { implicitOrganisationId, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const setup = async () => {
  const s = await adminSetup({ setting: false, feature: false });
  cleanups.push(s.cleanup);
  const member = await s.w.person("member");
  const admin2 = await s.w.person("admin");
  await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: admin2 }).throwOnError();
  const stored = async () => (await db().from("organisation_billing").select("billing_owner_id, pending_billing_owner_id").eq("organisation_id", s.organisation).maybeSingle()).data;
  const log = async (kind: string) => ((await db().from("organisation_log").select("id").eq("organisation_id", s.organisation).eq("kind", kind)).data ?? []).length;
  return { ...s, member, admin2, stored, log, me: { personId: s.owner } };
};

describe("the Billing Owner of an Organisation", () => {
  it("is the first Organisation Admin by default and shown only to Admins and the holder", async () => {
    const s = await setup();
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    const st = await organisationBillingState({ personId: s.admin2 }, s.organisation);
    expect(st).toMatchObject({ isDefault: true, billingOwner: { id: s.owner }, mayOffer: false, isBillingOwner: false });
    await expect(organisationBillingState({ personId: s.member }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    const stranger = await workspace("Elsewhere"); cleanups.push(stranger.cleanup);
    await expect(organisationBillingState({ personId: await stranger.person("owner") }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    await expect(organisationBillingState({ personId: s.owner, key: undefined, ...({ key: { id: 1 } } as object) } as never, s.organisation)).rejects.toBeInstanceOf(Forbidden);
  });

  it("refuses the implicit Organisation", async () => {
    const s = await setup();
    await expect(organisationBillingState(s.me, await implicitOrganisationId())).rejects.toBeInstanceOf(Forbidden);
    await expect(takeBillingAsFirstBuyer(s.me, await implicitOrganisationId())).rejects.toBeInstanceOf(Forbidden);
  });

  it("goes to the first buyer once, never over a holder who is there, never after a paid Plan", async () => {
    const s = await setup();
    expect(await takeBillingAsFirstBuyer({ personId: s.admin2 }, s.organisation)).toBe(true);
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.admin2);
    expect(await takeBillingAsFirstBuyer(s.me, s.organisation)).toBe(false);
    expect((await s.stored())!.billing_owner_id).toBe(s.admin2);
    expect(await s.log("Billing taken by first buyer")).toBe(1);
    await db().from("organisation_billing").delete().eq("organisation_id", s.organisation);
    await db().from("organisations").update({ paid_plan: true }).eq("id", s.organisation).throwOnError();
    expect(await takeBillingAsFirstBuyer(s.me, s.organisation)).toBe(false);
    await db().from("organisations").update({ paid_plan: false }).eq("id", s.organisation).throwOnError();
    expect(await takeBillingAsFirstBuyer({ personId: s.member }, s.organisation)).toBe(false);
  });

  it("moves only by consent: offer, accept, decline, withdraw", async () => {
    const s = await setup();
    await takeBillingAsFirstBuyer(s.me, s.organisation);
    // An Admin cannot take billing from a holder who is still there, nor offer it.
    await expect(offerOrganisationBilling({ personId: s.admin2 }, s.organisation, s.admin2)).rejects.toBeInstanceOf(Forbidden);
    await expect(withdrawOrganisationBillingOffer({ personId: s.admin2 }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    // A person without a role in the Organisation cannot be offered billing; malformed ids are refused.
    const stranger = await workspace("Elsewhere"); cleanups.push(stranger.cleanup);
    await expect(offerOrganisationBilling(s.me, s.organisation, await stranger.person("owner"))).rejects.toBeInstanceOf(Refused);
    await expect(offerOrganisationBilling(s.me, s.organisation, "x'; drop")).rejects.toBeInstanceOf(Refused);
    await offerOrganisationBilling(s.me, s.organisation, s.member);
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    expect(await billingOffersFor({ personId: s.member })).toEqual([expect.objectContaining({ organisationId: s.organisation, offeredBy: expect.any(String) })]);
    // Only the person named accepts.
    await expect(acceptOrganisationBilling({ personId: s.admin2 }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    await expect(acceptOrganisationBilling(s.me, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    // Decline changes nothing; so does withdraw.
    await declineOrganisationBilling({ personId: s.member }, s.organisation);
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    await expect(acceptOrganisationBilling({ personId: s.member }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    await offerOrganisationBilling(s.me, s.organisation, s.member);
    await withdrawOrganisationBillingOffer(s.me, s.organisation);
    expect((await s.stored())!.pending_billing_owner_id).toBeNull();
    await expect(acceptOrganisationBilling({ personId: s.member }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    await offerOrganisationBilling(s.me, s.organisation, s.member);
    await acceptOrganisationBilling({ personId: s.member }, s.organisation);
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.member);
    // The holder who is not an Admin sees billing but the Admins cannot take it back.
    expect(await organisationBillingState({ personId: s.member }, s.organisation)).toMatchObject({ isBillingOwner: true, isDefault: false });
    await expect(offerOrganisationBilling(s.me, s.organisation, s.owner)).rejects.toBeInstanceOf(Forbidden);
    for (const k of ["Billing offered", "Billing accepted", "Billing declined", "Billing offer withdrawn"]) expect(await s.log(k), k).toBeGreaterThan(0);
  });

  it("falls back to the first Admin when the holder leaves, and leaving does not come back with a new role", async () => {
    const s = await setup();
    await takeBillingAsFirstBuyer(s.me, s.organisation);
    await offerOrganisationBilling(s.me, s.organisation, s.member);
    await acceptOrganisationBilling({ personId: s.member }, s.organisation);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.member).throwOnError();
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    expect((await s.stored())!.billing_owner_id).toBeNull();
    expect(await s.log("Billing default changed")).toBe(1);
    await db().from("memberships").insert({ workspace_id: s.w.id, user_id: s.member, role: "member" }).throwOnError();
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    // A holder was named and has left: any Admin may offer, but not to themselves.
    await expect(offerOrganisationBilling({ personId: s.admin2 }, s.organisation, s.admin2)).rejects.toBeInstanceOf(Forbidden);
    await offerOrganisationBilling({ personId: s.admin2 }, s.organisation, s.member);
    await acceptOrganisationBilling({ personId: s.member }, s.organisation);
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.member);
  });

  it("does not let a second Admin take billing from the default holder, who was never asked", async () => {
    const s = await setup();
    const b = { personId: s.admin2 };
    await expect(offerOrganisationBilling(b, s.organisation, s.admin2)).rejects.toBeInstanceOf(Forbidden);
    await expect(offerOrganisationBilling(b, s.organisation, s.member)).rejects.toBeInstanceOf(Forbidden);
    await expect(acceptOrganisationBilling(b, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    // The default holder offers; the person offered then accepts.
    await offerOrganisationBilling(s.me, s.organisation, s.admin2);
    expect(await billingOffersFor(b)).toEqual([expect.objectContaining({ offeredBy: expect.any(String) })]);
    await acceptOrganisationBilling(b, s.organisation);
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.admin2);
  });

  it("drops a Guest and a stale holder, and an offer to someone who left lapses", async () => {
    const s = await setup();
    await takeBillingAsFirstBuyer(s.me, s.organisation);
    await offerOrganisationBilling(s.me, s.organisation, s.member);
    await db().from("memberships").update({ role: "guest" }).eq("workspace_id", s.w.id).eq("user_id", s.member).throwOnError();
    expect((await s.stored())!.pending_billing_owner_id).toBeNull();
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", s.w.id).eq("user_id", s.member).throwOnError();
    await expect(acceptOrganisationBilling({ personId: s.member }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    // A holder erased (profile row gone) leaves the default.
    await db().from("organisation_billing").update({ billing_owner_id: s.admin2 }).eq("organisation_id", s.organisation).throwOnError();
    await db().from("organisation_admins").delete().eq("organisation_id", s.organisation).eq("person_id", s.admin2).throwOnError();
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.admin2).throwOnError();
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
  });

  it("a block ends holding at once, suspends an offer, and unblocking gives nothing back", async () => {
    const s = await setup();
    await takeBillingAsFirstBuyer({ personId: s.admin2 }, s.organisation);
    await offerOrganisationBilling({ personId: s.admin2 }, s.organisation, s.member);
    const block = (person: string) => db().from("organisation_blocks").insert({ organisation_id: s.organisation, person_id: person, blocked_by: s.owner }).throwOnError();
    await block(s.member);
    await expect(acceptOrganisationBilling({ personId: s.member }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    expect(await billingOffersFor({ personId: s.member })).toEqual([]);
    await block(s.admin2);
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    await db().from("organisation_blocks").delete().eq("organisation_id", s.organisation).throwOnError();
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    // The offer ended with the block: unblocking revives nothing.
    await expect(acceptOrganisationBilling({ personId: s.member }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
  });

  it("an offer to a person who left, or made by one who lost the right to offer, cannot be accepted later", async () => {
    const s = await setup();
    await takeBillingAsFirstBuyer(s.me, s.organisation);
    await offerOrganisationBilling(s.me, s.organisation, s.member);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.member).throwOnError();
    expect((await s.stored())!.pending_billing_owner_id).toBeNull();
    await db().from("memberships").insert({ workspace_id: s.w.id, user_id: s.member, role: "member" }).throwOnError();
    await expect(acceptOrganisationBilling({ personId: s.member }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    // The offerer (the holder) is replaced behind the offer's back: the offer must not carry on.
    await offerOrganisationBilling(s.me, s.organisation, s.member);
    await db().from("organisation_billing").update({ billing_owner_id: s.admin2 }).eq("organisation_id", s.organisation).throwOnError();
    await expect(acceptOrganisationBilling({ personId: s.member }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
    // An offer made by an Admin while none was named, then the stored holder appears: the Admin may no longer offer.
    await db().from("organisation_billing").update({ billing_owner_id: null, pending_billing_owner_id: s.member, offered_by: s.admin2 }).eq("organisation_id", s.organisation).throwOnError();
    await db().from("organisation_admins").delete().eq("organisation_id", s.organisation).eq("person_id", s.admin2).throwOnError();
    await expect(acceptOrganisationBilling({ personId: s.member }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
  });

  it("clears the holder and the offer of a person whose only Workspace is deleted", async () => {
    const s = await setup();
    const other = await workspace("Other", { organisation: s.organisation }); cleanups.push(other.cleanup);
    const solo = await other.person("member");
    const solo2 = await other.person("member");
    await db().from("organisation_billing").upsert({ organisation_id: s.organisation, billing_owner_id: solo, pending_billing_owner_id: solo2, offered_by: solo }).throwOnError();
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(solo);
    await other.cleanup();
    const row = await s.stored();
    expect(row!.billing_owner_id).toBeNull();
    expect(row!.pending_billing_owner_id).toBeNull();
    expect(await effectiveBillingOwnerOf(s.organisation)).toBe(s.owner);
    expect(await s.log("Billing default changed")).toBe(1);
  });
});
