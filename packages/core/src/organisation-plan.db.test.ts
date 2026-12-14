// The Plan page of the Organisation and the rollback of Organisation billing against the real database (GLOSSARY: Organisation, Organisation Admin,
// Billing Owner, Plan; spec 0114a, ticket #3035): who may read the page and how much each sees, the one refusal for everyone else and for a switch
// that is off, the read-only view of a Workspace's Plan page, and the way back to billing per Workspace.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden, Refused } from "./actor";
import { db } from "./db";
import { organisationPlanView, rollbackBillingToWorkspaces, workspacePlanAtOrganisation } from "./organisation-plan";
import { adminSetup } from "./test/organisation-admin-fixtures";
import { installationAdmin, implicitOrganisationId, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "true"); vi.stubEnv("ZIFFR_CLOUD_URL", "https://cloud.example.test"); });
afterEach(async () => { vi.unstubAllEnvs(); for (const c of cleanups.splice(0).reverse()) await c(); });

async function setup() {
  const s = await adminSetup(); cleanups.push(s.cleanup);
  const member = await s.w.person("member");
  const stranger = await s.w.person("member");
  return { ...s, member, stranger };
}

describe("organisationPlanView", () => {
  it("shows an Organisation Admin the plan, who pays and the Allowances, and no Workspace name", async () => {
    const s = await setup();
    const v = await organisationPlanView({ personId: s.owner }, s.organisation);
    expect(v.isAdmin).toBe(true);
    expect(v.billingOwner?.id).toBe(s.owner);
    expect(v.allowances).not.toBeNull();
    expect(v.mayChangePlan && v.mayOpenBilling).toBe(true);
    expect(JSON.stringify(v)).not.toContain(s.w.id);
  });
  it("shows the Billing Owner who is no Admin the plan's name and billing, nothing more", async () => {
    const s = await setup();
    await db().from("organisation_billing").upsert({ organisation_id: s.organisation, billing_owner_id: s.member }).throwOnError();
    const v = await organisationPlanView({ personId: s.member }, s.organisation);
    expect(v).toMatchObject({ isAdmin: false, isBillingOwner: true, allowances: null, pool: null, mayChangePlan: false, mayCancel: false, mayOpenBilling: true });
  });
  it("gives everyone else, a key and a made-up id one refusal", async () => {
    const s = await setup();
    const implicit = await implicitOrganisationId();
    const refused = [
      () => organisationPlanView({ personId: s.stranger }, s.organisation),
      () => organisationPlanView({ personId: s.owner, key: {} }, s.organisation),
      () => organisationPlanView({ personId: s.owner }, "not-an-id"),
      () => organisationPlanView({ personId: s.owner }, "00000000-0000-4000-8000-000000000000"),
      () => organisationPlanView({ personId: s.owner }, implicit),
    ];
    const answers = await Promise.all(refused.map((p) => p().then(() => "allowed", (e) => (e instanceof Forbidden ? e.message : "other"))));
    expect(new Set(answers).size).toBe(1);
    expect(answers[0]).not.toBe("allowed");
  });
  it("is refused while billing is not at the Organisation", async () => {
    const s = await setup();
    vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "false");
    await expect(organisationPlanView({ personId: s.owner }, s.organisation)).rejects.toBeInstanceOf(Forbidden);
  });
});

describe("workspacePlanAtOrganisation", () => {
  it("names who pays and whether this person is an Organisation Admin; nothing while the switch is off", async () => {
    const s = await setup();
    const asOwner = await workspacePlanAtOrganisation({ personId: s.owner, workspaceId: s.w.id, role: "owner" });
    expect(asOwner).toMatchObject({ organisationAdmin: true });
    const admin = await s.w.person("admin");
    expect((await workspacePlanAtOrganisation({ personId: admin, workspaceId: s.w.id, role: "admin" }))?.organisationAdmin).toBe(false);
    expect(await workspacePlanAtOrganisation({ personId: s.member, workspaceId: s.w.id, role: "member" })).toBeNull();
    vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "false");
    expect(await workspacePlanAtOrganisation({ personId: s.owner, workspaceId: s.w.id, role: "owner" })).toBeNull();
  });
});

describe("rollbackBillingToWorkspaces", () => {
  it("refuses while the switch is on", async () => {
    const a = await installationAdmin(); cleanups.push(a.cleanup);
    await expect(rollbackBillingToWorkspaces(a.actor)).rejects.toBeInstanceOf(Refused);
  });
  it("refuses who is no Installation Admin", async () => {
    const s = await setup();
    vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "false");
    await expect(rollbackBillingToWorkspaces({ personId: s.owner })).rejects.toBeInstanceOf(Forbidden);
  });
  it("writes the Billing Owner where they are an Owner and clears the holder elsewhere", async () => {
    const s = await setup();
    const a = await installationAdmin(); cleanups.push(a.cleanup);
    const other = await workspace("Other", { organisation: s.organisation }); cleanups.push(other.cleanup);
    const otherOwner = await other.person("owner");
    await db().from("workspace_billing").upsert({ workspace_id: other.id, billing_owner_id: otherOwner }).throwOnError();
    await db().from("workspace_billing").update({ billing_owner_id: null }).eq("workspace_id", s.w.id).throwOnError();
    vi.stubEnv("ZIFFR_BILLING_AT_ORGANISATION", "false");
    const r = await rollbackBillingToWorkspaces(a.actor, { organisationId: s.organisation });
    expect(r.organisations).toBe(1);
    const { data } = await db().from("workspace_billing").select("workspace_id, billing_owner_id").in("workspace_id", [s.w.id, other.id]);
    const by = new Map((data ?? []).map((x) => [x.workspace_id as string, x.billing_owner_id as string | null]));
    expect(by.get(s.w.id)).toBe(s.owner);
    expect(by.get(other.id)).toBeNull();
  });
});
