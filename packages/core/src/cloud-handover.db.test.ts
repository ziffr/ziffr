// The handover token version 2 and the Billing Owner route against the real database (GLOSSARY: Organisation Admin, Billing Owner; spec 0114a,
// ticket #3033): who gets a token and with which role, that it names only what is needed, that it cannot be turned to another Organisation or person,
// and that Ziffr Cloud's billing answer is one address and a 404 for what it may not hold.
import { hkdfSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { CloudNotFound } from "./cloud-api";
import { cloudOrganisationBilling, organisationHandover, verifyHandoverToken } from "./cloud-handover";
import { db } from "./db";
import { cloudFeatureAccessByOrganisation } from "./feature-access";
import { takeBillingAsFirstBuyer } from "./organisation-billing";
import { adminSetup, blockInOrganisationOf } from "./test/organisation-admin-fixtures";
import { implicitOrganisationId, workspace } from "./test/db-fixtures";

const KEY = "k".repeat(40);
const env = { ZIFFR_CLOUD_KEY: KEY, ZIFFR_CLOUD_URL: "https://cloud.example.test", ZIFFR_SITE_URL: "https://ziffr.example.test/app" };
const key = Buffer.from(hkdfSync("sha256", Buffer.from(KEY), Buffer.alloc(0), "ziffr/cloud-handover/v1", 32));
const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "true"); });
afterEach(async () => { vi.unstubAllEnvs(); for (const c of cleanups.splice(0).reverse()) await c(); });

/** Gives a person a proven address (a way of signing in) so a handover may be made for them. */
async function proven(id: string, address: string) {
  const { data: auth } = await db().auth.admin.createUser({ email: address, email_confirm: true });
  cleanups.push(async () => { await db().auth.admin.deleteUser(auth.user!.id); });
  await db().from("profiles").update({ auth_user_id: auth.user!.id, email: address }).eq("id", id).throwOnError();
}
const parse = (t: string) => JSON.parse(Buffer.from(t.split(".")[0], "base64url").toString());
const setup = async () => {
  const s = await adminSetup({ setting: false, feature: false });
  cleanups.push(s.cleanup);
  const tag = s.w.id.slice(0, 8);
  await proven(s.owner, `anna-${tag}@acme.test`);
  const member = await s.w.person("member");
  await proven(member, `mia-${tag}@acme.test`);
  const admin2 = await s.w.person("admin");
  await db().from("organisation_admins").insert({ organisation_id: s.organisation, person_id: admin2 }).throwOnError();
  await proven(admin2, `ben-${tag}@acme.test`);
  return { ...s, tag, member, admin2 };
};

describe("organisationHandover (token version 2)", () => {
  it("is refused for every purpose and role while billing is not at the Organisation (the switch is off)", async () => {
    const s = await setup();
    vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "false");
    for (const purpose of ["size", "billing", "cancel"] as const) {
      for (const who of [s.owner, s.admin2, s.member]) {
        await expect(organisationHandover({ personId: who }, s.organisation, purpose, {}, env)).rejects.toBeInstanceOf(Forbidden);
      }
    }
  });
  it("gives an Organisation Admin a token for every purpose, with only what Cloud needs", async () => {
    const s = await setup();
    for (const purpose of ["size", "billing", "cancel"] as const) {
      const { url, token } = await organisationHandover({ personId: s.owner }, s.organisation, purpose, { fromWorkspaceId: s.w.id }, env);
      expect(url).toBe("https://cloud.example.test/pricing");
      const p = parse(token);
      expect(Object.keys(p).sort()).toEqual(["aud", "exp", "from", "iat", "nonce", "organisation", "person", "purpose", "role", "v"]);
      expect(p).toMatchObject({ v: 2, purpose, role: "admin", organisation: { id: s.organisation }, from: { id: s.w.id }, person: { id: s.owner, email: `anna-${s.tag}@acme.test` }, aud: "https://ziffr.example.test" });
      expect(p.exp - p.iat).toBe(300);
      expect(p.nonce).toMatch(/^[A-Za-z0-9_-]{22}$/);
      // The reader accepts what the app signs, once.
      const seen = new Set<string>();
      const take = async (n: string) => (seen.has(n) ? false : (seen.add(n), true));
      expect((await verifyHandoverToken(token, { key, aud: "https://ziffr.example.test", takeNonce: take })).ok).toBe(true);
      expect((await verifyHandoverToken(token, { key, aud: "https://ziffr.example.test", takeNonce: take })).ok).toBe(false);
      // Signed with the handover key only: the API key is not it.
      expect((await verifyHandoverToken(token, { key: Buffer.from(KEY), aud: "https://ziffr.example.test", takeNonce: take })).ok).toBe(false);
    }
  });

  it("leaves out a Workspace the person has no role in or that belongs to another Organisation", async () => {
    const s = await setup();
    const other = await workspace("Elsewhere"); cleanups.push(other.cleanup);
    const t = await organisationHandover({ personId: s.owner }, s.organisation, "billing", { fromWorkspaceId: other.id }, env);
    expect(parse(t.token).from).toBeUndefined();
    expect(parse((await organisationHandover({ personId: s.owner }, s.organisation, "billing", { fromWorkspaceId: "nonsense" }, env)).token).from).toBeUndefined();
    expect(parse((await organisationHandover({ personId: s.owner }, s.organisation, "billing", {}, env)).token).from).toBeUndefined();
  });

  it("gives a Billing Owner who is not an Admin the invoices purpose only, with role billing_owner", async () => {
    const s = await setup();
    // The first buyer (here a member would not qualify): make a non-Admin the stored holder directly, as a consented offer would.
    await db().from("organisation_billing").upsert({ organisation_id: s.organisation, billing_owner_id: s.member }).throwOnError();
    const t = await organisationHandover({ personId: s.member }, s.organisation, "billing", {}, env);
    expect(parse(t.token)).toMatchObject({ role: "billing_owner", purpose: "billing", person: { id: s.member } });
    for (const purpose of ["size", "cancel"] as const) await expect(organisationHandover({ personId: s.member }, s.organisation, purpose, {}, env)).rejects.toThrow("Only an Organisation Admin changes or cancels the plan.");
    // An Admin who is not the holder still opens billing, as an admin.
    expect(parse((await organisationHandover({ personId: s.owner }, s.organisation, "billing", {}, env)).token).role).toBe("admin");
  });

  it("refuses everyone else, one answer for what does not exist", async () => {
    const s = await setup();
    const stranger = await workspace("Elsewhere"); cleanups.push(stranger.cleanup);
    const other = await stranger.person("owner"); await proven(other, `zed-${s.tag}@elsewhere.test`);
    // A plain member who holds no billing, and an Owner of another Organisation.
    for (const who of [s.member, other]) for (const purpose of ["size", "billing", "cancel"] as const) await expect(organisationHandover({ personId: who }, s.organisation, purpose, {}, env)).rejects.toBeInstanceOf(Forbidden);
    const unknown = await organisationHandover({ personId: s.owner }, "0b6f3c1e-8a3d-4e55-9c3b-2f6f1d7a9e10", "billing", {}, env).catch((e) => e);
    const implicit = await organisationHandover({ personId: s.owner }, await implicitOrganisationId(), "billing", {}, env).catch((e) => e);
    const garbage = await organisationHandover({ personId: s.owner }, "x", "billing", {}, env).catch((e) => e);
    for (const e of [unknown, implicit, garbage]) { expect(e).toBeInstanceOf(Forbidden); expect(e.message).toBe(unknown.message); }
    // No key, no address, not a person, no Cloud.
    await expect(organisationHandover({ personId: s.owner, key: { id: 1 } }, s.organisation, "billing", {}, env)).rejects.toBeInstanceOf(Forbidden);
    await expect(organisationHandover({ personId: s.owner }, s.organisation, "billing", {}, { ZIFFR_CLOUD_KEY: KEY })).rejects.toBeInstanceOf(Forbidden);
    await expect(organisationHandover({ personId: s.owner }, s.organisation, "billing", {}, { ...env, ZIFFR_SITE_URL: undefined })).rejects.toThrow("no address");
    await expect(organisationHandover({ personId: s.owner }, s.organisation, "refund" as never, {}, env)).rejects.toBeInstanceOf(Forbidden);
    // An address nobody proved gets no token.
    await db().from("profiles").update({ auth_user_id: null }).eq("id", s.admin2);
    await expect(organisationHandover({ personId: s.admin2 }, s.organisation, "billing", {}, env)).rejects.toThrow("Sign in with your email address");
  });

  it("stops a blocked Admin and a holder who left", async () => {
    const s = await setup();
    const undo = await blockInOrganisationOf(s.w.id, s.admin2); cleanups.push(undo);
    await expect(organisationHandover({ personId: s.admin2 }, s.organisation, "size", {}, env)).rejects.toBeInstanceOf(Forbidden);
    // A stored holder who lost every role no longer holds billing: the first Admin does, the former holder gets nothing.
    await db().from("organisation_billing").upsert({ organisation_id: s.organisation, billing_owner_id: s.member }).throwOnError();
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.member).throwOnError();
    await expect(organisationHandover({ personId: s.member }, s.organisation, "billing", {}, env)).rejects.toBeInstanceOf(Forbidden);
  });

  it("is not a token for another Organisation or person: both ids are signed", async () => {
    const s = await setup();
    const { token } = await organisationHandover({ personId: s.owner }, s.organisation, "billing", {}, env);
    const [body, mac] = token.split(".");
    const p = parse(token);
    p.organisation.id = "0b6f3c1e-8a3d-4e55-9c3b-2f6f1d7a9e10"; p.person.id = s.admin2;
    const forged = `${Buffer.from(JSON.stringify(p)).toString("base64url")}.${mac}`;
    expect((await verifyHandoverToken(forged, { key, aud: "https://ziffr.example.test", takeNonce: async () => true })).ok).toBe(false);
    expect(body).not.toContain("@");
  });
});

describe("the billing answer for Ziffr Cloud", () => {
  it("names the Billing Owner and who holds it in effect, one address each", async () => {
    const s = await setup();
    // Nobody named: the first Admin holds it by default.
    const first = await cloudOrganisationBilling(caller, s.organisation);
    expect(first).toEqual({ organisation: s.organisation, billingOwner: null, effective: { person: s.owner, email: `anna-${s.tag}@acme.test` } });
    expect(await takeBillingAsFirstBuyer({ personId: s.admin2 }, s.organisation)).toBe(true);
    const named = await cloudOrganisationBilling(caller, s.organisation);
    expect(named).toEqual({ organisation: s.organisation, billingOwner: { person: s.admin2, email: `ben-${s.tag}@acme.test` }, effective: { person: s.admin2, email: `ben-${s.tag}@acme.test` } });
    expect(JSON.stringify(named)).not.toContain(s.member);
    expect(Object.keys(named).sort()).toEqual(["billingOwner", "effective", "organisation"]);
    // Anna is no longer the one who holds it; the reconcile list says the same, per Organisation.
    await db().rpc("feature_access_set_organisation_catalogue", { p_organisation: s.organisation, p_size: null, p_overrides: [], p_catalogue: null }).throwOnError();
    const page = await cloudFeatureAccessByOrganisation(caller, { after: null, limit: 100 });
    expect(page.items.find((i) => i.organisation === s.organisation)?.billingOwner).toEqual({ person: s.admin2, email: `ben-${s.tag}@acme.test` });
  });

  it("answers CloudNotFound alike for unknown, malformed and implicit, and refuses a call that is not Cloud", async () => {
    const s = await setup();
    const msgs = await Promise.all(["0b6f3c1e-8a3d-4e55-9c3b-2f6f1d7a9e10", "nope", await implicitOrganisationId()].map((id) => cloudOrganisationBilling(caller, id).catch((e) => e)));
    for (const e of msgs) { expect(e).toBeInstanceOf(CloudNotFound); expect(e.message).toBe(msgs[0].message); }
    await expect(cloudOrganisationBilling({} as never, s.organisation)).rejects.toBeInstanceOf(Forbidden);
  });
});
