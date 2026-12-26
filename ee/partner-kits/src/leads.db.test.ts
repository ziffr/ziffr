// Who reads Partner Leads, against the real database: an Organisation Admin of an accepted partner, nobody else.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "@ziffr/core/db";
import { setCloudFeatureOrganisation } from "@ziffr/core/feature-access";
import { setCloudPartnerLeads } from "@ziffr/core/partner-leads";
import { hostedInstallation, organisationIdOf, workspace } from "@ziffr/core/test/db-fixtures";
import { partnerLeads } from "./leads";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { delete process.env.ZIFFR_CLOUD_KEY; for (const c of cleanups.splice(0).reverse()) await c(); });
const caller = { cloud: true } as never;

describe("partnerLeads", () => {
  it("is for an accepted partner's Organisation Admin only", async () => {
    // Paid features are read from what Ziffr Cloud pushed only where Cloud is set up.
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    cleanups.push(await hostedInstallation());
    const w = await workspace("Partner"); cleanups.push(w.cleanup);
    const owner = await w.person("owner");
    const member = await w.person("member");
    const org = await organisationIdOf(w.id);
    await db().from("organisation_admins").upsert({ organisation_id: org, person_id: owner }).throwOnError();
    await setCloudPartnerLeads(caller, org, [{ signedUpOn: "2027-01-02", paying: false }, { signedUpOn: "2027-03-04", paying: true }], "acme-advice");
    await expect(partnerLeads(w.actor(owner))).rejects.toThrow();
    // Accepted: both keys, set on the Organisation as Ziffr Cloud does.
    const overrides = ["kit_tools", "partner_edition"].map((key) => ({ key, value: true, reason: "test", endsAt: null }));
    await setCloudFeatureOrganisation(caller, org, { size: null, overrides });
    const seen = await partnerLeads(w.actor(owner));
    expect(seen.code).toBe("ACME-ADVICE");
    expect(seen.leads).toEqual([{ signedUpOn: "2027-03-04", paying: true }, { signedUpOn: "2027-01-02", paying: false }]);
    await expect(partnerLeads(w.actor(member))).rejects.toThrow(/Organisation Admin/);
    // Another partner's Organisation reads its own, never this one's.
    const other = await workspace("Other partner"); cleanups.push(other.cleanup);
    const them = await other.person("owner");
    const theirs = await organisationIdOf(other.id);
    await db().from("organisation_admins").upsert({ organisation_id: theirs, person_id: them }).throwOnError();
    await setCloudFeatureOrganisation(caller, theirs, { size: null, overrides });
    expect(await partnerLeads(other.actor(them))).toEqual({ code: null, leads: [], updatedAt: null });
    // A code alone is kept, a wrong one refused, and nothing at all takes the row away.
    await setCloudPartnerLeads(caller, theirs, [], "other-co");
    expect((await partnerLeads(other.actor(them))).code).toBe("OTHER-CO");
    await expect(setCloudPartnerLeads(caller, theirs, [], "no spaces here")).rejects.toThrow(/Partner Code/);
    await setCloudPartnerLeads(caller, theirs, []);
    expect((await partnerLeads(other.actor(them))).updatedAt).toBeNull();
  });
});
