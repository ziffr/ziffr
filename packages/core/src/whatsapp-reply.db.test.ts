// Receiving WhatsApp replies (spec 0075, ticket 6), against the database, the fake Graph API and signed requests: a quoted
// reply or a button press goes to the Delivery it names and nowhere else; a plain number is taken only for the one Prompt
// that waits for it; "Correction:" proposes; an Approval is never decided from WhatsApp; "Stop these" stops Prompts and
// reminders on WhatsApp alone, tells the owners and is honoured by sending.
import { rememberedTurn } from "./test/db-fixtures";
import { blockInOrganisationOf } from "./test/organisation-admin-fixtures";
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { ask } from "./questions";
import { openRows } from "./sealed-columns";
import { connectWhatsApp } from "./whatsapp-connection";
import { receiveWhatsApp } from "./whatsapp-inbound";
import { sendWhatsAppDelivery } from "./whatsapp-send";
import { startWhatsAppLink } from "./whatsapp-people";
import { fakeWhatsApp } from "./test/fake-whatsapp";
import { valuesOf, workspace } from "./test/db-fixtures";

let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
beforeAll(async () => { meta = await fakeWhatsApp(); });
afterAll(async () => { await meta.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const phone = () => `4915${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
let next = 0;
type Fragment = Record<string, unknown>;

/** A Workspace with WhatsApp connected, an Owner (who owns a Metric), and Ann, linked to a WhatsApp account. */
async function setup(sources: string[] = ["web_form", "whatsapp"]) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ann = await w.person("member");
  const account = meta.account();
  await connectWhatsApp(w.actor(sara, "owner"), { appId: account.appId, appSecret: account.appSecret, token: account.token });
  const { data: c } = await db().from("whatsapp_connections").select("webhook_key, phone_number_id").eq("workspace_id", w.id).single();
  const waId = phone();
  const x = { w, sara, ann, account, waId, key: c!.webhook_key as string, phoneId: c!.phone_number_id as string };
  const code = new URL((await startWhatsAppLink(w.actor(ann, "member"))).url).searchParams.get("text")!;
  await inbound(x, waId, { type: "text", text: { body: code } });
  const m = await w.metric(sara, { name: "Field visits", sources });
  await w.token(m.id, ann);
  return { ...x, m };
}
type Ctx = Awaited<ReturnType<typeof setup>>;

/** One signed message from `from` to the connection: the fragment is what Meta puts in `messages[0]` besides the id. */
function inbound(x: Pick<Ctx, "key" | "account" | "phoneId">, from: string, fragment: Fragment) {
  const raw = Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: x.account.wabaId, changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "15550100100", phone_number_id: x.phoneId }, contacts: [{ wa_id: from, profile: { name: "Ann" } }], messages: [{ from, id: `wamid.${randomUUID()}.${++next}`, timestamp: String(Math.floor(Date.now() / 1000)), ...fragment }] } }] }] }));
  return receiveWhatsApp(x.key, raw, `sha256=${createHmac("sha256", x.account.appSecret).update(raw).digest("hex")}`);
}
const typed = (x: Ctx, body: string, quoted?: string, from = x.waId) => inbound(x, from, { type: "text", text: { body }, ...(quoted ? { context: { id: quoted } } : {}) });
const said = () => meta.sent.filter((s) => s.type === "text").map((s) => s.text ?? "");
/** The Prompt message Ann was sent by WhatsApp, as the Delivery row. */
async function prompted(x: Ctx, metricId = x.m.id) {
  // Prompts are not routed to WhatsApp yet: the Delivery is made as an email and turned into what Ziffr will send there.
  await deliverPrompt({ metricId, submitterId: x.ann, senderId: x.sara, via: "email" });
  const { data } = await db().from("deliveries").select("*").eq("workspace_id", x.w.id).eq("recipient_id", x.ann).eq("kind", "prompt").order("id", { ascending: false }).limit(1).single();
  const sent = { connector: "whatsapp", answer_source: "whatsapp", mail_state: "sent", whatsapp_message_id: `wamid.${randomUUID()}` };
  await db().from("deliveries").update(sent).eq("id", data!.id);
  return { ...data!, ...sent };
}
const outcomes = async (x: Ctx) => ((await db().from("whatsapp_messages").select("outcome").eq("workspace_id", x.w.id).not("outcome", "is", null).order("received_at")).data ?? []).map((r) => r.outcome);
const forgetHint = (x: Ctx) => db().from("whatsapp_links").update({ last_hint_at: null }).eq("workspace_id", x.w.id);

describe("replies by WhatsApp", () => {
  it("records a number quoted to a Prompt, as the Source whatsapp, and says what it recorded", async () => {
    const x = await setup();
    const d = await prompted(x);
    await typed(x, "42", d.whatsapp_message_id);
    expect((await valuesOf(x.m.id)).map(({ value, source, submitter_id }) => ({ value, source, submitter_id }))).toEqual([{ value: 42, source: "whatsapp", submitter_id: x.ann }]);
    expect(said().at(-1)).toMatch(/Recorded/);
    expect((await db().from("deliveries").select("status").eq("id", d.id).single()).data!.status).toBe("answered");
    expect(await outcomes(x)).toContain("recorded");
  });

  it("refuses a quote of another person's or another Workspace's message, and records nothing", async () => {
    const x = await setup();
    const other = await setup();
    const bob = await x.w.person("member");
    await x.w.token(x.m.id, bob);
    await deliverPrompt({ metricId: x.m.id, submitterId: bob, senderId: x.sara, via: "email" });
    const { data: theirs } = await db().from("deliveries").select("id").eq("workspace_id", x.w.id).eq("recipient_id", bob).eq("kind", "prompt").limit(1).single();
    await db().from("deliveries").update({ whatsapp_message_id: "wamid.bobs", connector: "whatsapp", answer_source: "whatsapp" }).eq("id", theirs!.id);
    await typed(x, "7", "wamid.bobs");
    const elsewhere = await prompted(other);
    await typed(x, "8", elsewhere.whatsapp_message_id);
    expect(await valuesOf(x.m.id)).toEqual([]);
    expect(await valuesOf(other.m.id)).toEqual([]);
    expect(await outcomes(x)).toEqual(["unknown_message", "unknown_message"]);
  });

  it("refuses a reply after 30 days and the 21st reply to one message", async () => {
    const x = await setup();
    const old = await prompted(x);
    await db().from("deliveries").update({ created_at: new Date(Date.now() - 31 * 86_400_000).toISOString() }).eq("id", old.id);
    await typed(x, "5", old.whatsapp_message_id);
    expect(await valuesOf(x.m.id)).toEqual([]);
    const y = await setup();
    const d = await prompted(y);
    await db().from("whatsapp_messages").insert(Array.from({ length: 20 }, (_, i) => ({ workspace_id: y.w.id, message_id: `earlier-${i}`, delivery_id: d.id, outcome: "replied" })));
    await typed(y, "6", d.whatsapp_message_id);
    expect(await valuesOf(y.m.id)).toEqual([]);
    expect(await outcomes(y)).toContain("too_many");
    expect(await outcomes(x)).toContain("expired");
  });

  it("takes a lone number when exactly one Prompt is open, naming the Metric and period", async () => {
    const x = await setup();
    await prompted(x);
    await typed(x, "123");
    expect((await valuesOf(x.m.id)).map((v) => [v.value, v.source])).toEqual([[123, "whatsapp"]]);
    expect(said().at(-1)).toMatch(/Field visits/);
    expect(said().at(-1)).toMatch(/20\d\d/);
  });

  it("does not match a lone number older than 6 hours to the open Prompt, and asks for a reply to the message instead", async () => {
    const x = await setup();
    await prompted(x);
    const ago = (h: number) => String(Math.floor(Date.now() / 1000) - h * 3600);
    await inbound(x, x.waId, { type: "text", text: { body: "77" }, timestamp: ago(7) });
    expect(await valuesOf(x.m.id)).toEqual([]);
    expect(said().at(-1)).toMatch(/Reply to the message you mean/);
    await inbound(x, x.waId, { type: "text", text: { body: "78" }, timestamp: ago(5) });
    expect((await valuesOf(x.m.id)).map((v) => v.value)).toEqual([78]);
  });

  it("records nothing and asks for a reply to the message when none or several Prompts are open", async () => {
    const x = await setup();
    await typed(x, "55");
    expect(said().at(-1)).toMatch(/Reply to the message you mean/);
    expect(await valuesOf(x.m.id)).toEqual([]);
    const second = await x.w.metric(x.sara, { name: "Calls", sources: ["web_form", "whatsapp"] });
    await x.w.token(second.id, x.ann);
    await prompted(x);
    await prompted(x, second.id);
    await forgetHint(x);
    const before = said().length;
    await typed(x, "56");
    expect(said().length).toBe(before + 1);
    expect(said().at(-1)).toMatch(/Reply to the message you mean/);
    expect(await valuesOf(x.m.id)).toEqual([]);
    expect(await valuesOf(second.id)).toEqual([]);
  });

  it("refuses a value for a Metric that does not take the whatsapp Source", async () => {
    const x = await setup();
    const d = await prompted(x);
    await db().from("metrics").update({ sources: ["web_form"] }).eq("id", x.m.id);
    await typed(x, "9", d.whatsapp_message_id);
    expect(await valuesOf(x.m.id)).toEqual([]);
  });

  it("puts a reply to a question into its Thread and a Correction line as a proposed Correction", async () => {
    const x = await setup();
    const actionId = await ask(x.w.actor(x.sara, "owner"), { metricId: x.m.id, period: "2026-10-01", assigneeId: x.ann, text: "Why so low?", via: "whatsapp" });
    const { data: d } = await db().from("deliveries").select("whatsapp_message_id").eq("workspace_id", x.w.id).eq("recipient_id", x.ann).eq("action_id", actionId).limit(1).single();
    await typed(x, "Two stores were closed.", d!.whatsapp_message_id);
    await typed(x, "Correction: 50", d!.whatsapp_message_id);
    const thread = await openRows("thread_messages", x.w.id, (await db().from("thread_messages").select("*").eq("action_id", actionId).order("id")).data);
    expect(thread!.map((t) => [t.author_id, t.body, t.correction_value, t.correction_status])).toEqual([
      [x.ann, "Two stores were closed.", null, null],
      [x.ann, "Proposing a correction.", 50, "proposed"],
    ]);
  });

  it("never decides an Approval, and points to Ziffr instead", async () => {
    const x = await setup();
    const actionId = await ask(x.w.actor(x.sara, "owner"), { metricId: x.m.id, period: "2026-10-01", assigneeId: x.ann, text: "Please approve", via: "whatsapp" });
    await db().from("actions").update({ purpose: "approval" }).eq("id", actionId);
    const { data: d } = await db().from("deliveries").select("whatsapp_message_id").eq("workspace_id", x.w.id).eq("action_id", actionId).limit(1).single();
    await typed(x, "approve", d!.whatsapp_message_id);
    expect((await db().from("actions").select("status").eq("id", actionId).single()).data!.status).toBe("open");
    expect(said().at(-1)).toMatch(/Approvals are decided in Ziffr/);
    expect(await outcomes(x)).toContain("approval_refused");
  });

  it("stops Prompts and reminders on WhatsApp only, tells the owners, and sending honours it", async () => {
    const x = await setup();
    const d = await prompted(x);
    await inbound(x, x.waId, { type: "button", button: { text: "Stop these", payload: "Stop these" }, context: { id: d.whatsapp_message_id } });
    expect((await db().from("whatsapp_opt_outs").select("person_id").eq("workspace_id", x.w.id)).data).toEqual([{ person_id: x.ann }]);
    expect((await db().from("email_opt_outs").select("person_id").eq("workspace_id", x.w.id)).data).toEqual([]);
    expect((await db().from("telegram_opt_outs").select("person_id").eq("workspace_id", x.w.id)).data).toEqual([]);
    const { data: sealed } = await db().from("deliveries").select("*").eq("workspace_id", x.w.id).eq("recipient_id", x.sara).eq("kind", "notice");
    const notices = await openRows("deliveries", x.w.id, sealed);
    expect((notices ?? []).map((n) => n.subject).join("\n")).toMatch(/is no longer asked for numbers on WhatsApp/);
    expect(said().at(-1)).toMatch(/Stopped/);
    // The next Prompt does not go by WhatsApp; a question still does.
    const before = meta.sent.length;
    await deliverPrompt({ metricId: x.m.id, submitterId: x.ann, senderId: x.sara, via: "email" });
    const { data: last } = await db().from("deliveries").select("id").eq("workspace_id", x.w.id).eq("kind", "prompt").order("id", { ascending: false }).limit(1).single();
    await db().from("deliveries").update({ connector: "whatsapp", mail_state: "queued" }).eq("id", last!.id);
    await sendWhatsAppDelivery(last!.id);
    expect((await db().from("deliveries").select("mail_state, last_error").eq("id", last!.id).single()).data).toMatchObject({ mail_state: "failed", last_error: "They stopped reminders on WhatsApp." });
    expect(meta.sent.filter((s) => s.type === "text" && /Field visits/.test(s.text ?? "")).length).toBe(meta.sent.slice(0, before).filter((s) => s.type === "text" && /Field visits/.test(s.text ?? "")).length);
    await ask(x.w.actor(x.sara, "owner"), { metricId: x.m.id, period: "2026-10-01", assigneeId: x.ann, text: "Why so low?", via: "whatsapp" });
    expect(meta.sent.length).toBeGreaterThan(before);
  });

  it("takes the words stop these as well, and only from a linked person", async () => {
    const x = await setup();
    await typed(x, "Stop these", undefined, phone());
    expect((await db().from("whatsapp_opt_outs").select("person_id").eq("workspace_id", x.w.id)).data).toEqual([]);
    await typed(x, "stop these");
    expect((await db().from("whatsapp_opt_outs").select("person_id").eq("workspace_id", x.w.id)).data).toEqual([{ person_id: x.ann }]);
  });

  it("answers a message that is not text once, in a few words", async () => {
    const x = await setup();
    const before = said().length;
    await inbound(x, x.waId, { type: "image", image: { id: "abc", mime_type: "image/jpeg" } });
    await inbound(x, x.waId, { type: "image", image: { id: "def", mime_type: "image/jpeg" } });
    expect(said().slice(before)).toEqual(["I can only read text. Please reply with words or a number."]);
  });
});

describe("WhatsApp: a held-back person", () => {
  it("gets no fixed hint at all, for a greeting or a photo", async () => {
    const x = await setup();
    const { data: ws } = await db().from("workspaces").select("organisation_id").eq("id", x.w.id).single();
    await db().from("organisation_blocks").insert({ organisation_id: ws!.organisation_id, person_id: x.ann, blocked_by: x.sara });
    try {
      const before = meta.sent.length;
      await inbound(x, x.waId, { type: "text", text: { body: "hi" } });
      await inbound(x, x.waId, { type: "image", image: { id: "1" } });
      expect(meta.sent.length).toBe(before);
    } finally {
      await db().from("organisation_blocks").delete().eq("person_id", x.ann);
    }
  });
});

describe("\"forget this\" (spec 0128)", () => {
  it.each([false, true])("erases either way, and says nothing to a held-back person (held: %s)", async (held) => {
    const x = await setup();
    await rememberedTurn({ personId: x.ann, workspaceId: x.w.id, role: "member" }, "whatsapp");
    if (held) cleanups.push(await blockInOrganisationOf(x.w.id, x.ann));
    const before = said().length;
    await typed(x, "forget this");
    expect((await db().from("ask_dialog_turns").select("id").eq("workspace_id", x.w.id)).data).toEqual([]);
    expect(said()).toHaveLength(before + (held ? 0 : 1));
  });
});
