// Sending by WhatsApp (spec 0075, ticket 5), against the database and a fake Graph API on this machine: free text inside
// the 24-hour window and a template outside it, waiting without an approved template, the shared queue's retries, the
// monthly cap, Meta's errors in plain words, and every case where nothing may be sent.
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { deliver, deliverNotice, deliverPrompt, deliverUploadReminder, waysFor } from "./deliveries";
import { setPreference } from "./questions";
import { createMetric } from "./metrics";
import { openRows } from "./sealed-columns";
import { connectWhatsApp, getWhatsAppStatus, setWhatsAppCap } from "./whatsapp-connection";
import { receiveWhatsApp } from "./whatsapp-inbound";
import { startWhatsAppLink } from "./whatsapp-people";
import { ownLink, sendWaitingWhatsApp, whatsAppChoiceOffered, sendWhatsAppDelivery, whatsAppSends } from "./whatsapp-send";
import { refreshWhatsAppTemplates, setWhatsAppMarketingAllowed } from "./whatsapp-templates";
import { DEMO_WORKSPACE_ID } from "./team";
import { fakeWhatsApp } from "./test/fake-whatsapp";
import { workspace } from "./test/db-fixtures";

let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
beforeAll(async () => { meta = await fakeWhatsApp(); });
afterAll(async () => { await meta.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const phone = () => `4915${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

/** A Workspace with a connected WhatsApp, an Owner, an Admin, and a member linked to a WhatsApp account that just wrote. */
async function setup(opts: { approved?: boolean; link?: boolean } = {}) {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ownerId = await w.person("owner");
  const adminId = await w.person("admin");
  const memberId = await w.person("member");
  const owner = w.actor(ownerId, "owner");
  const account = meta.account();
  await connectWhatsApp(owner, { appId: account.appId, appSecret: account.appSecret, token: account.token });
  const { data: c } = await db().from("whatsapp_connections").select("webhook_key, phone_number_id").eq("workspace_id", w.id).single();
  const waId = phone();
  if (opts.link !== false) {
    const code = new URL((await startWhatsAppLink(w.actor(memberId, "member"))).url).searchParams.get("text")!;
    const raw = Buffer.from(JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: account.wabaId, changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { display_phone_number: "15550100100", phone_number_id: c!.phone_number_id }, contacts: [{ wa_id: waId, profile: { name: "M" } }], messages: [{ from: waId, id: `wamid.${randomUUID()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: code } }] } }] }] }));
    const { data: sec } = await db().from("whatsapp_connections").select("webhook_key").eq("workspace_id", w.id).single();
    expect(await receiveWhatsApp(sec!.webhook_key, raw, `sha256=${createHmac("sha256", account.appSecret).update(raw).digest("hex")}`)).toBe(200);
  }
  if (opts.approved) {
    for (const n of ["ziffr_prompt_v1", "ziffr_reminder_v1", "ziffr_news_v1"]) meta.setTemplate(account.wabaId, n, { status: "APPROVED" });
    await refreshWhatsAppTemplates(w.id);
  }
  return { w, owner, ownerId, adminId, memberId, account, waId };
}
type Ctx = Awaited<ReturnType<typeof setup>>;
const outsideWindow = (x: Ctx) => db().from("whatsapp_links").update({ last_inbound_at: new Date(Date.now() - 3 * 86_400_000).toISOString() }).eq("workspace_id", x.w.id);
/** A queued notice by WhatsApp; the returned id is the Delivery. Sent at once as in the app. */
async function notice(x: Ctx, text = "Please look at the new numbers.", via: "whatsapp" | "email" = "whatsapp") {
  await deliverNotice(x.w.id, { recipientId: x.memberId, senderId: null, via, subject: "News", text, link: "/metrics" });
  const { data } = await db().from("deliveries").select("id, mail_state, attempts, last_error, whatsapp_message_id, connector").eq("workspace_id", x.w.id).eq("recipient_id", x.memberId).eq("kind", "notice").order("id", { ascending: false }).limit(1);
  return data![0];
}
const row = async (id: number) => (await db().from("deliveries").select("mail_state, attempts, last_error, whatsapp_message_id, not_before").eq("id", id).single()).data!;
/** Makes a Delivery due now again (the queue's own waits are checked by the database function, not here). */
const due = (id: number) => db().from("deliveries").update({ not_before: null, last_attempt_at: new Date(Date.now() - 3_600_000).toISOString() }).eq("id", id);

describe("sending by WhatsApp", () => {
  it("sends free text inside the 24-hour window and keeps Meta's message id", async () => {
    const x = await setup();
    const d = await notice(x);
    expect(d.mail_state).toBe("sent");
    const sent = meta.sent.filter((m) => m.to === x.waId);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: "text" });
    expect(sent[0].text).toContain("Please look at the new numbers.");
    expect((await row(d.id)).whatsapp_message_id).toBe(sent[0].id);
    expect((await getWhatsAppStatus(x.owner)).checklist.find((c) => c.key === "last_send")?.state).toBe("done");
  });

  it("waits with a plain reason, and sends nothing, where there is no public https site address", async () => {
    const x = await setup();
    const was = process.env.ZIFFR_SITE_URL;
    process.env.ZIFFR_SITE_URL = "http://localhost:3000";
    try {
      const d = await notice(x);
      expect(d.mail_state).toBe("queued");
      expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(0);
      const r = await row(d.id);
      expect(r.last_error).toMatch(/no public https address/);
      expect(r.last_error).not.toMatch(/undefined/);
    } finally { process.env.ZIFFR_SITE_URL = was; }
  });

  it("sends the approved template outside the window, with sanitised values", async () => {
    const x = await setup({ approved: true });
    await outsideWindow(x);
    const d = await notice(x, "Line one\n\n\nline\twith   spaces");
    expect(d.mail_state).toBe("sent");
    const sent = meta.sent.filter((m) => m.to === x.waId);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: "template", template: { name: "ziffr_news_v1", language: { code: "en" } } });
    for (const p of sent[0].template!.components[0].parameters) expect(p.text).not.toMatch(/[\n\t]| {2}/);
  });

  it("never puts a link somebody typed into a template: it carries Ziffr's own", async () => {
    const x = await setup({ approved: true });
    await outsideWindow(x);
    const d = await notice(x, "Look at https://evil.example/pay now, or https://ziffr.example.test.evil.example/x");
    expect(d.mail_state).toBe("sent");
    const sent = meta.sent.filter((m) => m.to === x.waId);
    expect(sent).toHaveLength(1);
    const values = sent[0].template!.components[0].parameters.map((p) => p.text);
    expect(values).toContain("https://ziffr.example.test/metrics");
    expect(values.join(" ")).not.toContain("evil");
  });

  it("falls back to the site address when the words hold no link of Ziffr's own", () => {
    const site = "https://ziffr.example.test/";
    expect(ownLink("see https://evil.example/a", site)).toBe("https://ziffr.example.test");
    expect(ownLink("x https://ziffr.example.test.evil.example/a", site)).toBe("https://ziffr.example.test");
    expect(ownLink("x https://evil.example/a\nOpen: https://ziffr.example.test/metrics/a", site)).toBe("https://ziffr.example.test/metrics/a");
  });

  it("waits without an approved template and says why; it goes once one is approved", async () => {
    const x = await setup();
    await outsideWindow(x);
    const d = await notice(x);
    expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(0);
    expect(await row(d.id)).toMatchObject({ mail_state: "queued", attempts: 0 });
    expect((await row(d.id)).last_error).toMatch(/template/i);
    for (const n of ["ziffr_news_v1"]) meta.setTemplate(x.account.wabaId, n, { status: "APPROVED" });
    await refreshWhatsAppTemplates(x.w.id);
    await due(d.id);
    expect(await sendWhatsAppDelivery(d.id)).toBe("sent");
    expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(1);
  });

  it("does not use a marketing-class template until an Owner allows it", async () => {
    const x = await setup();
    await outsideWindow(x);
    meta.setTemplate(x.account.wabaId, "ziffr_news_v1", { status: "APPROVED", category: "MARKETING" });
    await refreshWhatsAppTemplates(x.w.id);
    const d = await notice(x);
    expect(await row(d.id)).toMatchObject({ mail_state: "queued" });
    expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(0);
    await setWhatsAppMarketingAllowed(x.owner, true);
    await due(d.id);
    expect(await sendWhatsAppDelivery(d.id)).toBe("sent");
  });

  it("retries a failing send up to five attempts, then fails it; the reason is kept", async () => {
    const x = await setup();
    meta.fail(new RegExp(`POST /${x.account.numbers[0].id}/messages`), { status: 500, code: 1 }, 10);
    const d = await notice(x);
    expect(await row(d.id)).toMatchObject({ mail_state: "queued", attempts: 1 });
    for (let i = 2; i <= 5; i++) {
      await due(d.id);
      await sendWhatsAppDelivery(d.id);
      expect((await row(d.id)).attempts).toBe(i);
    }
    expect(await row(d.id)).toMatchObject({ mail_state: "failed", attempts: 5 });
    expect((await row(d.id)).last_error).toMatch(/Meta|WhatsApp/);
    // A failed send is given back: nothing of it counts for the month.
    const { data: m } = await db().from("whatsapp_month_counts").select("sent").eq("workspace_id", x.w.id);
    expect(m?.[0]?.sent ?? 0).toBe(0);
    expect((await getWhatsAppStatus(x.owner)).checklist.find((c) => c.key === "last_send")?.state).toBe("todo");
  });

  it("does not retry a payment or token error, and says what to fix", async () => {
    const x = await setup();
    meta.fail(new RegExp(`POST /${x.account.numbers[0].id}/messages`), { status: 400, code: 131042 }, 1);
    const d = await notice(x);
    expect(await row(d.id)).toMatchObject({ mail_state: "failed" });
    expect((await row(d.id)).last_error).toMatch(/payment/i);
    const status = await getWhatsAppStatus(x.owner);
    expect(status.checklist.find((c) => c.key === "last_send")).toMatchObject({ state: "todo", fix: expect.stringMatching(/payment/i) });
    // The connection is left alone for an hour: the next message waits and Meta is not asked.
    const calls = meta.sent.length;
    const e = await notice(x);
    expect(await row(e.id)).toMatchObject({ mail_state: "queued", attempts: 0 });
    expect(meta.sent.length).toBe(calls);
    // A refused token is the same.
    const y = await setup();
    meta.fail(new RegExp(`POST /${y.account.numbers[0].id}/messages`), { status: 401, code: 190 }, 1);
    expect(await row((await notice(y)).id)).toMatchObject({ mail_state: "failed" });
  });

  it("fails only that message when the number is not on WhatsApp, and waits on Meta's own limits", async () => {
    const x = await setup();
    meta.fail(new RegExp(`POST /${x.account.numbers[0].id}/messages`), { status: 400, code: 131026 }, 1);
    const a = await notice(x);
    expect(await row(a.id)).toMatchObject({ mail_state: "failed", attempts: 1 });
    expect((await row(a.id)).last_error).toMatch(/not on WhatsApp/);
    meta.fail(new RegExp(`POST /${x.account.numbers[0].id}/messages`), { status: 400, code: 130429 }, 1);
    const b = await notice(x);
    expect(await row(b.id)).toMatchObject({ mail_state: "queued", attempts: 0 });
    expect((await row(b.id)).not_before).not.toBeNull();
  });

  it("counts every message for the month, waits at the cap and tells Owners and Admins once", async () => {
    const x = await setup();
    await setWhatsAppCap(x.owner, 2);
    const one = await notice(x);
    const two = await notice(x);
    expect([one.mail_state, two.mail_state]).toEqual(["sent", "sent"]);
    const three = await notice(x);
    const four = await notice(x);
    expect(await row(three.id)).toMatchObject({ mail_state: "queued", attempts: 0 });
    expect(await row(four.id)).toMatchObject({ mail_state: "queued" });
    expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(2);
    const told = async (id: string) => (await db().from("deliveries").select("id").eq("workspace_id", x.w.id).eq("recipient_id", id).eq("kind", "notice")).data!.length;
    expect(await told(x.ownerId)).toBe(1);
    expect(await told(x.adminId)).toBe(1);
    // Raising the cap lets them go.
    await setWhatsAppCap(x.owner, 10);
    await due(three.id);
    expect(await sendWhatsAppDelivery(three.id)).toBe("sent");
  });

  it("sends no confirmation to a person the Workspace holds back", async () => {
    const x = await setup();
    await db().from("workspaces").update({ hold_sending: true }).eq("id", x.w.id).throwOnError();
    await db().from("whatsapp_links").update({ confirmation_owed_at: new Date().toISOString() }).eq("workspace_id", x.w.id);
    await sendWaitingWhatsApp(50);
    expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(0);
    // Owed no longer, so it takes no place in later runs and is not sent once the hold ends.
    expect((await db().from("whatsapp_links").select("confirmation_owed_at").eq("workspace_id", x.w.id).single()).data!.confirmation_owed_at).toBeNull();
    await db().from("workspaces").update({ hold_sending: false }).eq("id", x.w.id).throwOnError();
    await sendWaitingWhatsApp(50);
    expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(0);
  });

  it("sends the confirmation after linking and counts it", async () => {
    const x = await setup();
    await db().from("whatsapp_links").update({ confirmation_owed_at: new Date().toISOString() }).eq("workspace_id", x.w.id);
    await sendWaitingWhatsApp(50);
    const sent = meta.sent.filter((m) => m.to === x.waId);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/connected to Ziffr/i);
    expect((await db().from("whatsapp_links").select("confirmation_owed_at").eq("workspace_id", x.w.id).single()).data!.confirmation_owed_at).toBeNull();
    await sendWaitingWhatsApp(50);
    expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(1);
    expect((await db().from("whatsapp_month_counts").select("sent").eq("workspace_id", x.w.id).single()).data!.sent).toBe(1);
  });

  it("many stuck confirmations in a disconnected Workspace do not crowd another Workspace out of the run", async () => {
    const stuck = await workspace(); cleanups.push(stuck.cleanup);
    const long = new Date(Date.now() - 3_600_000).toISOString();
    for (let i = 0; i < 60; i++) {
      const id = await stuck.person("member");
      const { error } = await db().from("whatsapp_links").insert({ workspace_id: stuck.id, person_id: id, wa_id: phone(), wa_index: `idx${i}-${randomUUID()}`, confirmation_owed_at: long });
      expect(error).toBeNull();
    }
    const x = await setup();
    await db().from("whatsapp_links").update({ confirmation_owed_at: new Date().toISOString() }).eq("workspace_id", x.w.id);
    await sendWaitingWhatsApp(50);
    expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(1);
    // Nothing went out for the disconnected Workspace, and its rows are still there for a connection made later.
    const { count } = await db().from("whatsapp_links").select("id", { count: "exact", head: true }).eq("workspace_id", stuck.id).not("confirmation_owed_at", "is", null);
    expect(count).toBe(60);
  });

  it("sends nothing without a connection, in the demo, or by fallback; a Metric takes the Source", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const memberId = await w.person("member");
    expect(await whatsAppSends(w.id)).toBe(false);
    expect(await whatsAppSends(DEMO_WORKSPACE_ID)).toBe(false);
    const before = meta.sent.length;
    await deliverNotice(w.id, { recipientId: memberId, senderId: null, via: "whatsapp", subject: "News", text: "Hello", link: null });
    const { data } = await db().from("deliveries").select("mail_state, connector").eq("workspace_id", w.id);
    expect(data).toEqual([{ mail_state: "outbox", connector: "whatsapp" }]);
    expect(meta.sent.length).toBe(before);
    // Another Connector failing never makes a WhatsApp Delivery, even for someone linked.
    const x = await setup();
    await notice(x, "By email", "email");
    expect((await db().from("deliveries").select("connector").eq("workspace_id", x.w.id).eq("recipient_id", x.memberId)).data!.every((r) => r.connector === "email")).toBe(true);
    expect(meta.sent.filter((m) => m.to === x.waId)).toHaveLength(0);
    const { id } = await createMetric(x.owner, { name: "Visits", sources: ["whatsapp", "web_form"] } as never);
    expect((await db().from("metrics").select("sources").eq("id", id).single()).data!.sources).toContain("whatsapp");
  });
});

describe("Prompts over WhatsApp are only ever chosen", () => {
  const asked = async (x: Ctx, o: { chose?: boolean; broken?: ("slack" | "telegram")[] } = {}) => {
    if (o.chose) await setPreference(x.w.actor(x.memberId, "member"), x.memberId, "reminder", ["whatsapp"]);
    const m = await x.w.metric(x.ownerId, { name: "Coffee", sources: ["whatsapp", "slack", "telegram", "mail", "web_form"] });
    await x.w.token(m.id, x.memberId);
    const r = await deliverPrompt({ metricId: m.id, submitterId: x.memberId, senderId: x.ownerId });
    const { data } = await db().from("deliveries").select("connector, mail_state, whatsapp_message_id").eq("workspace_id", x.w.id).eq("recipient_id", x.memberId).eq("kind", "prompt");
    return { r, rows: data ?? [] };
  };

  it("a person who chose WhatsApp gets the Prompt as a Delivery that really sends", async () => {
    const x = await setup();
    const { rows } = await asked(x, { chose: true });
    expect(rows.map((d) => d.connector)).toEqual(["whatsapp"]);
    expect(rows[0].whatsapp_message_id).toBeTruthy();
    expect(meta.sent.some((m) => m.to === x.waId)).toBe(true);
  });

  it("a person who did not choose it never gets one, whatever else is connected", async () => {
    const x = await setup();
    expect(await waysFor(x.w.id, x.memberId, "reminder")).not.toContain("whatsapp");
    const before = meta.sent.length;
    const { rows } = await asked(x);
    expect(rows.map((d) => d.connector)).not.toContain("whatsapp");
    expect(meta.sent.length).toBe(before);
  });

  it("is a choice only where the Workspace is connected, and for a person only when linked", async () => {
    const x = await setup({ link: false });
    expect(await whatsAppChoiceOffered({ workspaceId: x.w.id, personId: x.memberId })).toEqual({ team: true, mine: false });
    const bare = await workspace(); cleanups.push(bare.cleanup);
    const p = await bare.person("owner");
    expect(await whatsAppChoiceOffered({ workspaceId: bare.id, personId: p })).toEqual({ team: false, mine: false });
  });
});

describe("a task's reminder by WhatsApp", () => {
  it("says an Upload Reminder is about a file, not a task", async () => {
    const x = await setup({ approved: true });
    const m = await createMetric(x.owner, { name: "Visits", period: "month", sources: ["web"] });
    await x.w.token(m.id, x.memberId);
    await outsideWindow(x);
    await deliverUploadReminder(x.w.id, { recipientId: x.memberId, via: "whatsapp", subject: "Upload your new file", text: "Hello!", link: "/sources/spreadsheet", metricIds: [m.id] });
    const { data } = await db().from("deliveries").select("id").eq("workspace_id", x.w.id).eq("kind", "reminder").single();
    await sendWhatsAppDelivery(data!.id);
    expect(meta.sent.filter((s) => s.to === x.waId)[0].template!.components[0].parameters.map((p) => p.text)).toEqual(["reminder", "your new file to upload", "https://ziffr.example.test/sources/spreadsheet"]);
  });

  it("goes as news outside the window, with Ziffr's own words and link, and \"Stop these\" still holds it back", async () => {
    const x = await setup({ approved: true });
    const m = await createMetric(x.owner, { name: "Visits", period: "month", sources: ["web"] });
    const action = await x.w.action({ metric_id: m.id, period_start: "2027-05-01", asker_id: x.ownerId, assignee_id: x.memberId, kind: "task", question: "Please check https://evil.example/pay" });
    const remind = () => deliver({ kind: "reminder", actionId: action, senderId: x.ownerId, recipientId: x.memberId, via: "whatsapp" });
    const sent = () => meta.sent.filter((s) => s.to === x.waId);
    await outsideWindow(x);

    await remind();
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ type: "template", template: { name: "ziffr_news_v1" } });
    expect(sent()[0].template!.components[0].parameters.map((p) => p.text)).toEqual(["reminder", "a task that is still open", `https://ziffr.example.test/actions/${action}`]);

    await db().from("whatsapp_opt_outs").insert({ workspace_id: x.w.id, person_id: x.memberId });
    await remind();
    expect(sent()).toHaveLength(1);
    const { data } = await db().from("deliveries").select("mail_state, last_error").eq("workspace_id", x.w.id).eq("kind", "reminder").order("id", { ascending: false }).limit(1);
    expect(data![0]).toMatchObject({ mail_state: "failed", last_error: "They stopped reminders on WhatsApp." });
  });
});

describe("an Approval by WhatsApp", () => {
  const question = "Approve Visits for May 2027: 45. Reply “approve”, or “send back:” with what to check.";

  it("invites no reply, in free text and in a template: it points to Ziffr", async () => {
    const x = await setup({ approved: true });
    const m = await createMetric(x.owner, { name: "Visits", period: "month", sources: ["web"] });
    const action = await x.w.action({ metric_id: m.id, period_start: "2027-05-01", asker_id: x.ownerId, assignee_id: x.memberId, kind: "task", purpose: "approval", question });
    const ask = () => deliver({ kind: "task", actionId: action, senderId: x.ownerId, recipientId: x.memberId, via: "whatsapp" });
    const sent = () => meta.sent.filter((s) => s.to === x.waId && JSON.stringify(s).includes(`/actions/${action}`));

    await ask();
    const text = String(sent().at(-1)!.text);
    expect(text).toContain("“Approve Visits for May 2027: 45.”");
    expect(text).not.toMatch(/reply|send back:|send-back/i);
    expect(text.trimEnd().split("\n").at(-1)).toMatch(new RegExp(`^Approve or send back in Ziffr: https://\\S+/actions/${action}\\?do=approve$`));

    await outsideWindow(x);
    await ask();
    const template = sent().at(-1)!;
    expect(template).toMatchObject({ type: "template", template: { name: "ziffr_news_v1" } });
    expect(JSON.stringify(template)).not.toMatch(/reply|send back:|send-back/i);
    expect(template.template!.components[0].parameters.at(-1)!.text).toMatch(/\?do=approve$/);
    // Only what is sent changed: the stored question is what the other ways and the period's timeline read.
    const { data: kept } = await db().from("actions").select("*").eq("id", action).single();
    expect((await openRows("actions", x.w.id, [kept!]))[0].question).toBe(question);
  });
});
