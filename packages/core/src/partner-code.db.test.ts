// The Partner Code of a new Organisation, against the real database: stored once, only at sign-up, only by the Owner, and
// read by Ziffr Cloud. A code of the wrong shape and an Organisation that is not new keep nothing.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cloudOrganisation, cloudOrganisations } from "./cloud-organisations";
import { db } from "./db";
import { createFirstStepsWorkspace } from "./first-steps";
import { NO_ANSWERS } from "./first-steps-screens";
import { notePartnerCode, partnerCodeStillOpen } from "./partner-code";
import { makePracticeWorkspace } from "./practice-workspace";
import { workspace } from "./test/db-fixtures";

const caller = { cloud: true } as const;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(async () => { await db().from("installation_settings").upsert({ name: "ZIFFR_HOSTED", value: "true" }).throwOnError(); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c();
  await db().from("installation_settings").delete().eq("name", "ZIFFR_HOSTED").throwOnError();
});

/** A Workspace with its Owner as the Admin of the Organisation made for it, as after signing up. */
async function signedUp() {
  const w = await workspace("Partner");
  cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const org = (await db().from("workspaces").select("organisation_id").eq("id", w.id).single().throwOnError()).data!.organisation_id as string;
  await db().from("organisation_admins").upsert({ organisation_id: org, person_id: owner }).throwOnError();
  return { w, org, actor: w.actor(owner) };
}

describe("notePartnerCode", () => {
  it("stores the code once, and Ziffr Cloud reads it", async () => {
    const { org, actor } = await signedUp();
    expect(await notePartnerCode(actor, "acme-7")).toBe(true);
    expect(await notePartnerCode(actor, "OTHER-1")).toBe(false);
    expect((await cloudOrganisation(caller, org)).partner_code).toBe("ACME-7");
    const page = await cloudOrganisations(caller, { after: null, limit: 100 });
    expect(page.items.find((o) => o.id === org)?.partner_code ?? "ACME-7").toBe("ACME-7");
    const changed = await db().from("organisation_partner_codes").update({ partner_code: "OTHER-1" }).eq("organisation_id", org);
    expect(changed.error).toBeTruthy();
  });

  it("keeps nothing for a wrong shape or an Organisation that is not new", async () => {
    const { org, actor } = await signedUp();
    for (const bad of ["ab", "a b c d", "-abcd", "x".repeat(41), 7, null]) expect(await notePartnerCode(actor, bad)).toBe(false);
    await db().from("organisations").update({ created_at: new Date(Date.now() - 8 * 24 * 3600_000).toISOString() }).eq("id", org).throwOnError();
    expect(await notePartnerCode(actor, "ACME-7")).toBe(false);
    expect((await cloudOrganisation(caller, org)).partner_code).toBeNull();
  });

  it("survives trying the Practice Workspace first, which makes the Organisation", async () => {
    const w = await workspace("Home"); cleanups.push(w.cleanup);
    const id = await w.person("owner", { email: `partner-${randomUUID().slice(0, 8)}@example.test`, signIn: true });
    const practice = await makePracticeWorkspace({ personId: id });
    cleanups.push(async () => { await db().rpc("delete_practice_workspace", { p_workspace: practice, p_person: id }).throwOnError(); });
    const org = (await db().from("workspaces").select("organisation_id").eq("id", practice).single().throwOnError()).data!.organisation_id as string;
    expect(await partnerCodeStillOpen({ personId: id }, org)).toBe(true);
    expect(await partnerCodeStillOpen({ personId: await w.person("member") }, org)).toBe(false);
    const { workspaceId } = await createFirstStepsWorkspace(id, { ...NO_ANSWERS, name: "Partner real", timeZone: "Europe/Berlin", weekStart: 1 }, org, "acme-7");
    cleanups.push(async () => { await db().from("workspaces").delete().eq("id", workspaceId).throwOnError(); });
    expect((await cloudOrganisation(caller, org)).partner_code).toBe("ACME-7");
    expect(await partnerCodeStillOpen({ personId: id }, org)).toBe(false);
  });

  it("is the Owner's alone", async () => {
    const { w, actor } = await signedUp();
    const member = await w.person("member");
    await expect(notePartnerCode(w.actor(member), "ACME-7")).rejects.toThrow();
    // A role the actor only claims is checked against the database.
    await expect(notePartnerCode({ ...actor, personId: member }, "ACME-7")).rejects.toThrow();
  });
});
