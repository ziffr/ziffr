// WhatsApp messages on a connection that several Workspaces of an Organisation use (spec 0112, ticket 6), against the
// database, the fake Graph API and signed requests: an unasked number is never guessed into a Workspace, a quoted reply
// goes to the Workspace that sent it, the keyword menu says one thing to every wrong choice, a choice is kept per
// Organisation, and the Organisation's wiring is shown only to its Admin.
import { rememberedTurn } from "./test/db-fixtures";
import { blockInOrganisationOf } from "./test/organisation-admin-fixtures";
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { createWorkspace } from "./page-data";
import { currentChatWorkspace, switchChatWorkspace, whatsappKeyOf } from "./chat-current-workspace";
import { connectWhatsApp, endWhatsAppConnection, getWhatsAppStatus, useWhatsAppHere } from "./whatsapp-connection";
import { receiveWhatsApp } from "./whatsapp-inbound";
import { startWhatsAppLink } from "./whatsapp-people";
import { fakeWhatsApp } from "./test/fake-whatsapp";
import { hostedInstallation, organisationIdOf, valuesOf } from "./test/db-fixtures";

let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
beforeAll(async () => { meta = await fakeWhatsApp(); });
afterAll(async () => { await meta.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });

let next = 0;
const phone = () => `4915${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
const as = (personId: string, workspaceId: string, role: "owner" | "member" = "owner") => ({ personId, workspaceId, role });
async function person(prefix = "Wa"): Promise<string> {
  const id = `t-${randomUUID()}`;
  await db().from("profiles").insert({ id, name: `${prefix} ${id.slice(2, 8)}`, role: "", color: "#000" }).throwOnError();
  cleanups.push(async () => { await db().from("profiles").delete().eq("id", id); });
  return id;
}
async function made(boss: string, name: string): Promise<string> {
  const id = await createWorkspace(boss, name);
  cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
  return id;
}

/** One Organisation with two Workspaces that use one WhatsApp number, and Ann, a member of both and linked in both. */
async function setup() {
  cleanups.push(await hostedInstallation());
  const boss = await person();
  const one = await made(boss, "One Co");
  const two = await made(boss, "Two Co");
  const account = meta.account();
  await connectWhatsApp(as(boss, one), { appId: account.appId, appSecret: account.appSecret, token: account.token });
  await useWhatsAppHere(as(boss, one), true);
  await useWhatsAppHere(as(boss, two), true);
  const { data: c } = await db().from("whatsapp_connections").select("webhook_key, phone_number_id").eq("organisation_id", await organisationIdOf(one)).single();
  const ann = await person("Ann");
  for (const w of [one, two]) await db().from("memberships").insert({ workspace_id: w, user_id: ann, role: "member" }).throwOnError();
  const waId = phone();
  const x = { boss, ann, one, two, account, waId, key: c!.webhook_key as string, phoneId: c!.phone_number_id as string };
  for (const w of [one, two]) {
    const code = new URL((await startWhatsAppLink(as(ann, w, "member"))).url).searchParams.get("text")!;
    await inbound(x, waId, { type: "text", text: { body: code } });
  }
  return x;
}
type Ctx = Awaited<ReturnType<typeof setup>>;

function inbound(x: Pick<Ctx, "key" | "account" | "phoneId">, from: string, fragment: Record<string, unknown>) {
  const raw = Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: x.account.wabaId, changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "15550100100", phone_number_id: x.phoneId }, contacts: [{ wa_id: from, profile: { name: "Ann" } }], messages: [{ from, id: `wamid.${randomUUID()}.${++next}`, timestamp: String(Math.floor(Date.now() / 1000)), ...fragment }] } }] }] }));
  return receiveWhatsApp(x.key, raw, `sha256=${createHmac("sha256", x.account.appSecret).update(raw).digest("hex")}`);
}
const typed = (x: Ctx, body: string, quoted?: string) => inbound(x, x.waId, { type: "text", text: { body }, ...(quoted ? { context: { id: quoted } } : {}) });
const said = () => meta.sent.filter((s) => s.type === "text").map((s) => s.text ?? "");

/** A Metric of the Workspace that Ann may submit to, and a Prompt message about it she was sent by WhatsApp. */
async function prompted(x: Ctx, ws: string) {
  const { data: m } = await db().from("metrics").insert({ slug: `m-${randomUUID().slice(0, 8)}`, name: "Field visits", owner_id: x.boss, workspace_id: ws, unit: "", format: "number", decimals: 0, period: "month", submission_rule: "overwrite", polarity: "higher", sources: ["web_form", "whatsapp"] }).select("id").single().throwOnError();
  await db().from("tokens").insert({ code: `tk-test-${randomUUID()}`, metric_id: m!.id, submitter_id: x.ann }).throwOnError();
  await deliverPrompt({ metricId: m!.id, submitterId: x.ann, senderId: x.boss, via: "email" });
  const { data: d } = await db().from("deliveries").select("id").eq("workspace_id", ws).eq("recipient_id", x.ann).eq("kind", "prompt").order("id", { ascending: false }).limit(1).single();
  const sent = { connector: "whatsapp", answer_source: "whatsapp", mail_state: "sent", whatsapp_message_id: `wamid.${randomUUID()}` };
  await db().from("deliveries").update(sent).eq("id", d!.id);
  return { metric: m!.id as number, delivery: d!.id as number, messageId: sent.whatsapp_message_id };
}
const outcomeOf = async (x: Ctx) => ((await db().from("whatsapp_messages").select("outcome, received_at").eq("workspace_id", x.one).not("outcome", "is", null).order("received_at", { ascending: false }).limit(1)).data ?? [])[0]?.outcome;

describe("WhatsApp messages on the connection of an Organisation", () => {
  it("refuses an unasked, unquoted number from someone linked in two Workspaces, with the hint, and records nothing", async () => {
    const x = await setup();
    const a = await prompted(x, x.one);
    const b = await prompted(x, x.two);
    await typed(x, "42");
    expect(await valuesOf(a.metric)).toEqual([]);
    expect(await valuesOf(b.metric)).toEqual([]);
    expect(said().at(-1)).toMatch(/Nothing was recorded/);
    expect(said().at(-1)).toMatch(/send workspace to choose/);
    expect(await outcomeOf(x)).toBe("hint");
  });

  it("sends a quoted reply to the Workspace that sent the message, and an unasked number to the chosen one", async () => {
    const x = await setup();
    const a = await prompted(x, x.one);
    const b = await prompted(x, x.two);
    await typed(x, "7", a.messageId);
    expect((await valuesOf(a.metric)).map((v) => v.value)).toEqual([7]);
    expect(await valuesOf(b.metric)).toEqual([]);
    // The same word for a choice that is not on the list, whether it exists elsewhere or not.
    await typed(x, "switch 99");
    const unknown = said().at(-1);
    await typed(x, `switch ${"Foreign Co".repeat(2)}`);
    expect(said().at(-1)).toBe(unknown);
    await typed(x, "switch Two Co");
    expect(said().at(-1)).toMatch(/Two Co/);
    await typed(x, "9");
    expect((await valuesOf(b.metric)).map((v) => v.value)).toEqual([9]);
    expect((await valuesOf(a.metric)).map((v) => v.value)).toEqual([7]);
  });

  it("keeps a person's choice apart for each Organisation", async () => {
    cleanups.push(await hostedInstallation());
    const bossA = await person();
    const bossB = await person();
    const a1 = await made(bossA, "A One");
    const a2 = await made(bossA, "A Two");
    const b1 = await made(bossB, "B One");
    const b2 = await made(bossB, "B Two");
    const orgA = await organisationIdOf(a1);
    const orgB = await organisationIdOf(b1);
    expect(orgA).not.toBe(orgB);
    const ann = await person("Ann");
    for (const w of [a1, a2, b1, b2]) await db().from("memberships").insert({ workspace_id: w, user_id: ann, role: "member" }).throwOnError();
    const placeA = { app: "whatsapp" as const, teamKey: whatsappKeyOf(orgA), workspaceIds: [a1, a2] };
    const placeB = { app: "whatsapp" as const, teamKey: whatsappKeyOf(orgB), workspaceIds: [b1, b2] };
    const actor = as(ann, a1, "member");
    expect((await switchChatWorkspace(actor, placeA, "A Two")).kind).toBe("switched");
    expect((await switchChatWorkspace(actor, placeB, "B Two")).kind).toBe("switched");
    // Switching in B changed nothing in A.
    expect((await currentChatWorkspace(actor, placeA))?.workspace.id).toBe(a2);
    expect((await currentChatWorkspace(actor, placeB))?.workspace.id).toBe(b2);
  });

  it("shows the webhook address and Meta's errors only to an Organisation Admin", async () => {
    cleanups.push(await hostedInstallation());
    const boss = await person();
    const lee = await person();
    const one = await made(boss, "One Co");
    const two = await made(boss, "Two Co");
    await db().from("memberships").insert({ workspace_id: two, user_id: lee, role: "owner" }).throwOnError();
    const a = meta.account();
    await connectWhatsApp(as(boss, one), { appId: a.appId, appSecret: a.appSecret, token: a.token });
    await useWhatsAppHere(as(lee, two), true);
    await db().from("whatsapp_connections").update({ webhook_state: "paste", last_send_error: "Meta said no: secret detail" }).eq("workspace_id", one).throwOnError();
    const adminView = await getWhatsAppStatus(as(boss, two));
    expect(adminView.paste).not.toBeNull();
    expect(JSON.stringify(adminView.checklist)).toContain("secret detail");
    const leeView = await getWhatsAppStatus(as(lee, two));
    expect(leeView.connected).toBe(true);
    expect(leeView.paste).toBeNull();
    expect(JSON.stringify(leeView)).not.toContain("secret detail");
    expect(JSON.stringify(leeView)).not.toContain(a.token);
  });

  it("ends the connection when it cannot be handed on, so a deletion goes ahead", async () => {
    cleanups.push(await hostedInstallation());
    const boss = await person();
    const one = await made(boss, "One Co");
    const two = await made(boss, "Two Co");
    const orgId = await organisationIdOf(one);
    const a = meta.account();
    await connectWhatsApp(as(boss, one), { appId: a.appId, appSecret: a.appSecret, token: a.token });
    await useWhatsAppHere(as(boss, two), true);
    // Secrets that cannot be sealed again under the Organisation: the hand-over cannot be made.
    await db().from("whatsapp_connections").update({ secrets_sealed_by: "workspace" }).eq("workspace_id", one).throwOnError();
    // ...and the key that would open them is gone.
    const key = process.env.ZIFFR_SECRETS_KEY;
    delete process.env.ZIFFR_SECRETS_KEY;
    try { await endWhatsAppConnection(one); } finally { process.env.ZIFFR_SECRETS_KEY = key; }
    expect((await db().from("whatsapp_connections").select("workspace_id").eq("organisation_id", orgId)).data).toEqual([]);
  });
});

describe("\"forget this\" with no Workspace chosen (spec 0128)", () => {
  it.each([false, true])("erases in every one, and says nothing where the person is held back (held: %s)", async (held) => {
    const x = await setup();
    for (const w of [x.one, x.two]) await rememberedTurn(as(x.ann, w, "member"), "whatsapp");
    if (held) cleanups.push(await blockInOrganisationOf(x.two, x.ann));
    const before = said().length;
    await typed(x, "forget this");
    for (const w of [x.one, x.two]) expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", w)).data).toEqual([]);
    expect(said()).toHaveLength(before + (held ? 0 : 1));
  });
});
