// The WhatsApp app and number of an Organisation (spec 0112, ticket 6), against the database and a fake Graph API.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { connectWhatsApp, disconnectWhatsApp, endWhatsAppConnection, endOrganisationWhatsAppAfter, getWhatsAppStatus, handOverOrganisationWhatsApp, useWhatsAppHere, whatsAppCredentials } from "./whatsapp-connection";
import { NAMED_TEMPLATE_KINDS, refreshWhatsAppTemplates, resubmitWhatsAppTemplates, setWhatsAppMarketingAllowed, templateFor, templateValues, workspaceNameForTemplate, workspaceNameValue } from "./whatsapp-templates";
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

  it("lets only an Organisation Admin submit the templates again, and shows Meta's refusal text only to one", async () => {
    const { one, boss, lee } = await pair();
    await connectWhatsApp(boss, values(meta.account()));
    await useWhatsAppHere(lee, true);
    await expect(resubmitWhatsAppTemplates(lee)).rejects.toThrow();
    await resubmitWhatsAppTemplates(boss);
    await db().from("whatsapp_templates").update({ status: "NOT_SUBMITTED", note: "Meta refused: secret reason" }).eq("workspace_id", one.id).eq("kind", "prompt").throwOnError();
    const item = (s: Awaited<ReturnType<typeof getWhatsAppStatus>>) => s.templates?.items.find((i) => i.kind === "prompt")?.text;
    expect(item(await getWhatsAppStatus(boss))).toContain("secret reason");
    const seen = await getWhatsAppStatus(lee);
    expect(item(seen)).toBe("Ask an Organisation Admin.");
    expect(JSON.stringify(seen)).not.toContain("secret reason");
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

  it("submits the named template versions only for an Organisation, under its number, and uses them once approved", async () => {
    const { one, two, boss, lee } = await pair();
    const a = meta.account();
    await connectWhatsApp(boss, values(a));
    expect(meta.templates(a.wabaId).map((t) => t.name)).toEqual(["ziffr_prompt_v1", "ziffr_reminder_v1", "ziffr_news_v1", "ziffr_prompt_v2", "ziffr_reminder_v2", "ziffr_news_v2"]);
    const named = meta.templates(a.wabaId).find((t) => t.name === "ziffr_prompt_v2")!;
    expect(JSON.stringify(named.components)).toContain("{{5}}");
    await useWhatsAppHere(lee, true);
    // Until Meta approves it, the named version is unusable; the plain one is separate.
    expect(await templateFor(two.id, "prompt_named")).toEqual({ usable: false, reason: "waiting for Meta to approve" });
    for (const t of meta.templates(a.wabaId)) meta.setTemplate(a.wabaId, t.name, { status: "APPROVED" });
    await refreshWhatsAppTemplates(two.id);
    // The Workspace that uses the number but did not connect it reads the same rows: they belong to the number.
    expect(await templateFor(two.id, "prompt_named")).toMatchObject({ usable: true, name: "ziffr_prompt_v2" });
    expect(await templateFor(one.id, "news_named")).toMatchObject({ usable: true, name: "ziffr_news_v2" });
    expect(NAMED_TEMPLATE_KINDS).toHaveLength(3);
  });

  it("names a Workspace only to a person who is a member of it and of another that uses the number", async () => {
    const { one, two, boss, lee } = await pair();
    await connectWhatsApp(boss, values(meta.account()));
    await useWhatsAppHere(lee, true);
    // lee belongs to Two Co only: the plain template, no name.
    expect(await workspaceNameForTemplate(two.id, lee.personId)).toBeNull();
    // boss belongs to both, but One Co only uses it: still plain until Two Co also uses it (it does now).
    expect(await workspaceNameForTemplate(one.id, boss.personId)).toBe("One Co");
    expect(await workspaceNameForTemplate(two.id, boss.personId)).toBe("Two Co");
    // Never a Workspace the person is not a member of.
    expect(await workspaceNameForTemplate(one.id, lee.personId)).toBeNull();
    // A Workspace that does not use the number is never named.
    await useWhatsAppHere(lee, false);
    expect(await workspaceNameForTemplate(two.id, boss.personId)).toBeNull();
    expect(await workspaceNameForTemplate(one.id, boss.personId)).toBeNull();
  });

  it("makes the Workspace name safe: no address, no line break, no control character, cut short, never empty", () => {
    expect(workspaceNameValue("Acme\r\nhttps://evil.example/pay  Sales\u0007\u202e")).toBe("Acme Sales");
    expect(workspaceNameValue("see www.evil.example now")).toBe("see now");
    expect([...workspaceNameValue("x".repeat(300))]).toHaveLength(40);
    expect(workspaceNameValue("https://evil.example")).toBe("your workspace");
    expect(workspaceNameValue("acme-pay.com/verify")).toBe("your workspace");
    expect(workspaceNameValue("Acme pay.com Sales")).toBe("Acme Sales");
    expect(workspaceNameValue("Acme Inc. Sales")).toBe("Acme Inc. Sales");
    expect(workspaceNameValue(null)).toBe("your workspace");
    const { values: v, text } = templateValues("prompt_named", [workspaceNameValue("Club"), "Q?", "Revenue", "May 2027", "https://ziffr.example/f/a"]);
    expect(v[0]).toBe("Club");
    expect(text).toBe("Ziffr asks in Club: Q? The number for Revenue, period May 2027, can be sent here: https://ziffr.example/f/a Thank you.");
  });
});
