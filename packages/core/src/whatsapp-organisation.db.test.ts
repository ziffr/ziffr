// The WhatsApp app and number of an Organisation (spec 0112, ticket 6), against the database and a fake Graph API.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { connectWhatsApp, disconnectWhatsApp, endWhatsAppConnection, endOrganisationWhatsAppAfter, getWhatsAppStatus, handOverOrganisationWhatsApp, useWhatsAppHere, whatsAppCredentials } from "./whatsapp-connection";
import { setWhatsAppMarketingAllowed } from "./whatsapp-templates";
import { randomUUID } from "node:crypto";
import { createWorkspace } from "./page-data";
import { hostedInstallation, organisationIdOf, workspace } from "./test/db-fixtures";
import { fakeWhatsApp, type FakeAccount } from "./test/fake-whatsapp";

let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
beforeAll(async () => { meta = await fakeWhatsApp(); });
afterAll(async () => { await meta.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
const values = (a: FakeAccount) => ({ appId: a.appId, appSecret: a.appSecret, token: a.token });

/** Two Workspaces of one hosted Organisation: `boss` made both, so is an Organisation Admin and Owner of each; `lee` is Owner of
 * the second only (by hand-over: no Organisation Admin); `leeMember` is the same person as a Member there. */
async function pair() {
  cleanups.push(await hostedInstallation());
  const mk = async (id: string) => { await db().from("profiles").insert({ id, name: `Wa ${id.slice(2, 8)}`, role: "", color: "#000" }).throwOnError(); cleanups.push(async () => { await db().from("profiles").delete().eq("id", id); }); return id; };
  const boss = await mk(`t-${randomUUID()}`);
  const lee = await mk(`t-${randomUUID()}`);
  const made = async (name: string) => { const id = await createWorkspace(boss, name); cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); }); return id; };
  const one = await made("One Co");
  const two = await made("Two Co");
  const orgId = await organisationIdOf(one);
  expect(await organisationIdOf(two)).toBe(orgId);
  await db().from("memberships").insert({ workspace_id: two, user_id: lee, role: "owner" }).throwOnError();
  const as = (personId: string, workspaceId: string, role: "owner" | "member" = "owner") => ({ personId, workspaceId, role });
  return { one: { id: one }, two: { id: two }, orgId, boss: as(boss, one), lee: as(lee, two), leeAtTwoAsMember: as(lee, two, "member") };
}

const getOrg = organisationIdOf;

describe("WhatsApp of the Organisation", () => {
  it("lets only an Organisation Admin connect, seals under the Organisation, and keeps it to one number", async () => {
    const { one, two, orgId, boss, lee } = await pair();
    const a = meta.account();
    await expect(connectWhatsApp(lee, values(a))).rejects.toThrow();
    expect(await connectWhatsApp(boss, values(a))).toEqual({ result: "connected" });
    const { data: row } = await db().from("whatsapp_connections").select("*").eq("organisation_id", orgId).single();
    expect(row.secrets_sealed_by).toBe("organisation");
    expect(row.token).not.toBe(a.token);
    expect(JSON.stringify(row)).not.toContain(a.token);
    // A second app or number for the same Organisation is refused, by the core and by the database.
    await expect(connectWhatsApp(boss, values(meta.account()))).resolves.toBeTruthy();
    expect((await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", orgId)).data).toHaveLength(1);
    const dup = await db().from("whatsapp_connections").insert({ ...row, workspace_id: two.id, app_id: "1", phone_number_id: "2", webhook_key: "k2", verify_token: "v2" });
    expect(dup.error?.code).toBe("23505");
    // Nobody uses it until their Workspace switches it on.
    expect(await whatsAppCredentials(two.id)).toBeNull();
    expect(await whatsAppCredentials(one.id)).toMatchObject({ appSecret: expect.any(String) });
  });

  it("is switched on per Workspace by its Owner, and refused for others", async () => {
    const { two, boss, lee, leeAtTwoAsMember } = await pair();
    expect((await getWhatsAppStatus(lee)).organisation).toMatchObject({ held: false, canConnect: false });
    await expect(useWhatsAppHere(lee, true)).rejects.toThrow(/Organisation Admin/);
    await connectWhatsApp(boss, values(meta.account()));
    expect((await getWhatsAppStatus(lee)).organisation).toMatchObject({ held: true, usedHere: false, canSwitch: true, canConnect: false });
    await expect(useWhatsAppHere(leeAtTwoAsMember, true)).rejects.toThrow();
    await useWhatsAppHere(lee, true);
    expect(await whatsAppCredentials(two.id)).not.toBeNull();
    await expect(disconnectWhatsApp(lee)).rejects.toThrow();
    await useWhatsAppHere(lee, false);
    expect(await whatsAppCredentials(two.id)).toBeNull();
  });

  it("refuses an app another Organisation uses, and ends with a disconnect by the Organisation Admin", async () => {
    const { one, boss, orgId } = await pair();
    const a = meta.account();
    await connectWhatsApp(boss, values(a));
    const other = await workspace("Other Co"); cleanups.push(other.cleanup);
    const bob = await other.person("owner");
    const otherOrg = await organisationIdOf(other.id);
    await db().from("organisation_admins").insert({ organisation_id: otherOrg, person_id: bob });
    await expect(connectWhatsApp(other.actor(bob), values(a))).rejects.toThrow(/already connected/);
    await disconnectWhatsApp(boss);
    expect((await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", orgId)).data).toEqual([]);
    expect(await whatsAppCredentials(one.id)).toBeNull();
  });

  it("lets only an Organisation Admin change the marketing setting of the Organisation's connection", async () => {
    const { boss, lee } = await pair();
    await connectWhatsApp(boss, values(meta.account()));
    await useWhatsAppHere(lee, true);
    await expect(setWhatsAppMarketingAllowed(lee, true)).rejects.toThrow();
    await setWhatsAppMarketingAllowed(boss, true);
    const { data } = await db().from("whatsapp_connections").select("marketing_allowed").eq("organisation_id", (await getOrg(boss.workspaceId))).single();
    expect(data?.marketing_allowed).toBe(true);
  });

  it("hands the connection to another Workspace that uses it when the holder stops, and ends it with the last one", async () => {
    const { one, two, orgId, boss, lee } = await pair();
    const a = meta.account();
    await connectWhatsApp(boss, values(a));
    await useWhatsAppHere(lee, true);
    await endWhatsAppConnection(one.id);
    const { data: row } = await db().from("whatsapp_connections").select("workspace_id, secrets_sealed_by").eq("organisation_id", orgId).single();
    expect(row).toMatchObject({ workspace_id: two.id, secrets_sealed_by: "organisation" });
    expect(await whatsAppCredentials(two.id)).toMatchObject({ appSecret: a.appSecret });
    await endWhatsAppConnection(two.id);
    expect((await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", orgId)).data).toEqual([]);
  });

  it("keeps the connection when the Workspace holding it is deleted while another uses it", async () => {
    const { one, two, orgId, boss, lee } = await pair();
    await connectWhatsApp(boss, values(meta.account()));
    await useWhatsAppHere(lee, true);
    expect(await handOverOrganisationWhatsApp(one.id)).toBeNull();
    await db().from("workspaces").delete().eq("id", one.id).throwOnError();
    const { data } = await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", orgId).single();
    expect(data?.workspace_id).toBe(two.id);
    // With nobody else using it, the hand-over hands back what ends it after the Workspace is gone.
    await useWhatsAppHere(lee, false);
    const creds = await handOverOrganisationWhatsApp(two.id);
    expect(creds).not.toBeNull();
    await endOrganisationWhatsAppAfter(creds);
  });
});
