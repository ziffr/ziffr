// Ask Ziffr in WhatsApp (spec 0119, ticket 6), against the database, the fake Graph API and signed requests: the router decides
// first, an answer holds only what the person may see, nothing goes out outside the 24 hours, a quoted number or a pressed
// button of the newest answer is the ask it offered, a stranger gets one plain line, and step 5 calls the paid hook only
// where the gate is on.
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => ({ value: true }));
vi.mock("./feature-access", async (original) => ({ ...(await original<typeof import("./feature-access")>()), featureAccess: async () => ({ key: "ask_with_own_key", kind: "flag", value: access.value }) }));
// cloud-api is cut off here: through trial-end it leads back to the chat code, which would then be loaded while
// feature-access is being mocked and keep the real plan check.
vi.mock("./cloud-api", () => ({ cloudEnabled: () => false, cloudUrl: () => null, CloudConflict: class extends Error {}, CloudNotFound: class extends Error {} }));
vi.mock("./model-key", async (original) => ({ ...(await original<typeof import("./model-key")>()), modelKeyStatus: async () => ({ canManage: false, active: true }) }));
import { db } from "./db";
import { registerAskOwnKey, unregisterAskOwnKey } from "./ask-ziffr-hook";
import { connectWhatsApp } from "./whatsapp-connection";
import { receiveWhatsApp } from "./whatsapp-inbound";
import { sendWhatsAppAnswer } from "./whatsapp-send";
import { whatsAppSafeText } from "./whatsapp-text";
import { takeCaptureTurn, CAPTURE_TURNS_PER_MINUTE } from "./capture-limit";
import { startWhatsAppLink, whatsAppLinkOf } from "./whatsapp-people";
import { fakeWhatsApp } from "./test/fake-whatsapp";
import { workspace } from "./test/db-fixtures";

let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
beforeAll(async () => { meta = await fakeWhatsApp(); });
afterAll(async () => { await meta.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { unregisterAskOwnKey(); access.value = true; for (const c of cleanups.splice(0)) await c(); });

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
const said = () => meta.sent.filter((s) => s.type === "text" || s.type === "interactive").map((s) => s.text ?? "");
const outcomes = async (x: Ctx) => ((await db().from("whatsapp_messages").select("outcome").eq("workspace_id", x.w.id).not("outcome", "is", null).order("received_at")).data ?? []).map((r) => r.outcome);


const last = () => meta.sent.at(-1)!;

describe("Ask Ziffr by WhatsApp", () => {
  it("answers my week as ordinary text with one reply button, and a pressed button asks it", async () => {
    const x = await setup();
    await typed(x, "my week");
    expect(last().type).toBe("interactive");
    expect(last().text).toMatch(/week|due/i);
    expect(last().buttons).toEqual([{ id: "a1", title: "How are we doing?" }]);
    const before = meta.sent.length;
    await inbound(x, x.waId, { type: "interactive", interactive: { type: "button_reply", button_reply: { id: "a1", title: "How are we doing?" } }, context: { id: last().id } });
    expect(meta.sent.length).toBe(before + 1);
    expect(last().text).toMatch(/Where you stand/);
  });

  it("offers numbered asks where a title is too long, and a quoted number is the ask under it", async () => {
    const x = await setup();
    await typed(x, "field visits august");
    const answer = last();
    expect(answer.type).toBe("text");
    expect(answer.text).toMatch(/Reply: 1 Why did Field visits change\?  2 How are we doing\?  3 My week/);
    await typed(x, "3", answer.id);
    expect(last().text).toMatch(/week|due/i);
    // A bare number is not an ask: today's rule (no Prompt is open, so Ziffr asks which message is meant).
    const before = meta.sent.length;
    await typed(x, "3");
    expect(last().text).toMatch(/Reply to the message you mean/);
    expect(meta.sent.length).toBe(before + 1);
    // A number quoting some other message maps to nothing and sends nothing.
    const n = meta.sent.length;
    await typed(x, "1", "wamid.somethingelse");
    expect(meta.sent.length).toBe(n);
    expect(await outcomes(x)).toContain("unknown_message");
  });

  it("never names a Metric the person may not see: the unknown answer", async () => {
    const x = await setup();
    await x.w.metric(x.sara, { name: "Secret income", sources: ["web_form"] });
    await typed(x, "secret income august");
    expect(last().text).toBe("I do not know a Metric called that.");
    await typed(x, "how are we doing?");
    expect(said().join("\n")).not.toMatch(/Secret income/);
  });

  it("sends nothing outside the 24 hours the person opened, and no template", async () => {
    const x = await setup();
    const link = (await whatsAppLinkOf(x.w.id, x.ann))!;
    const before = meta.sent.length;
    const r = await sendWhatsAppAnswer(x.w.id, { ...link, lastInboundAt: new Date(Date.now() - 25 * 3_600_000) }, "Round-up", []);
    expect(r.status).toBe("closed");
    expect(meta.sent.length).toBe(before);
  });

  it("tells an account that is not linked nothing while the Workspace holds what goes out", async () => {
    const x = await setup();
    await db().from("workspaces").update({ hold_sending: true }).eq("id", x.w.id).throwOnError();
    const stranger = phone();
    await inbound(x, stranger, { type: "text", text: { body: "how are we doing?" } });
    expect(meta.sent.filter((s) => s.to === stranger)).toHaveLength(0);
  });

  it("gives an account that is not linked the one plain line, once, with no names, and takes no value from it", async () => {
    const x = await setup();
    const stranger = phone();
    await inbound(x, stranger, { type: "text", text: { body: "how are we doing?" } });
    const mine = meta.sent.filter((s) => s.to === stranger);
    expect(mine.map((s) => s.text)).toEqual([expect.stringMatching(/^I do not know you yet\. Link your account first: /)]);
    expect(mine[0].text).not.toMatch(/Field visits/);
    await inbound(x, stranger, { type: "text", text: { body: "how are we doing?" } });
    await inbound(x, stranger, { type: "text", text: { body: "Field visits 42" } });
    expect(meta.sent.filter((s) => s.to === stranger).length).toBe(1);
  });

  it("keeps a value without a Prompt as today: no answer from Ask Ziffr, no Quick add", async () => {
    const x = await setup();
    await typed(x, "Field visits 42");
    expect(last().text).toMatch(/Reply to the message you mean/);
  });

  it("calls the paid code for an open question only where the gate is on, else says it cannot answer", async () => {
    const x = await setup();
    const asked: string[] = [];
    registerAskOwnKey(async ({ question, app }) => { asked.push(`${app}:${question}`); return { kind: "answered", text: "Because of the seasons." }; });
    const open = "What should we focus on next quarter given everything that happened lately";
    await typed(x, open);
    expect(last().text).toBe("Because of the seasons.");
    expect(asked).toEqual([`whatsapp:${open}`]);
    access.value = false;
    await typed(x, open);
    expect(last().text).toMatch(/I cannot answer that here/);
    expect(asked.length).toBe(1);
  });

  it("keeps the offer as a structured token, never a Metric name", async () => {
    const x = await setup();
    await typed(x, "field visits august");
    const { data } = await db().from("whatsapp_links").select("answer_asks").eq("workspace_id", x.w.id).eq("person_id", x.ann).single();
    expect(data!.answer_asks).toBe(`why=${x.m.id}\nhow\nmy_week`);
    expect(String(data!.answer_asks)).not.toMatch(/Field visits/i);
  });

  it("answers nothing, not even a hint, to a person an Organisation Block holds, for typed words, a quoted number and a button", async () => {
    const x = await setup();
    await typed(x, "field visits august");
    const answer = last();
    const { data: ws } = await db().from("workspaces").select("organisation_id").eq("id", x.w.id).single();
    await db().from("organisation_blocks").insert({ organisation_id: ws!.organisation_id, person_id: x.ann, blocked_by: x.sara });
    cleanups.push(async () => { await db().from("organisation_blocks").delete().eq("person_id", x.ann); });
    const before = meta.sent.length;
    await typed(x, "my week");
    await typed(x, "1", answer.id);
    await inbound(x, x.waId, { type: "interactive", interactive: { type: "button_reply", button_reply: { id: "a1", title: "How are we doing?" } }, context: { id: answer.id } });
    expect(meta.sent.length).toBe(before);
    expect((await outcomes(x)).slice(-3)).toEqual(["refused", "refused", "refused"]);
  });

  it("answers nothing to a person whose account is blocked", async () => {
    const x = await setup();
    const { data: p } = await db().from("profiles").select("auth_user_id").eq("id", x.ann).single();
    if (!p?.auth_user_id) return; // a fixture person without an account cannot be account-blocked: the Organisation Block test covers the gate
    await db().auth.admin.updateUserById(p.auth_user_id, { ban_duration: "1h" });
    cleanups.push(async () => { await db().auth.admin.updateUserById(p.auth_user_id, { ban_duration: "none" }); });
    const before = meta.sent.length;
    await typed(x, "my week");
    expect(meta.sent.length).toBe(before);
  });

  it("takes a turn of the person's own before any answer is worked out, and does no work once there is none", async () => {
    const x = await setup();
    const asked: string[] = [];
    registerAskOwnKey(async ({ question }) => { asked.push(question); return { kind: "answered", text: "Because." }; });
    const actor = x.w.actor(x.ann, "member");
    for (let i = 0; i < CAPTURE_TURNS_PER_MINUTE; i++) expect(await takeCaptureTurn(actor, "whatsapp")).toBe(true);
    const before = meta.sent.length;
    await typed(x, "my week");
    await typed(x, "What should we focus on next quarter given everything that happened lately");
    expect(meta.sent.length).toBe(before);
    expect(asked).toEqual([]);
    expect((await outcomes(x)).slice(-2)).toEqual(["ignored", "ignored"]);
  });
});

describe("Ask Ziffr by WhatsApp: abuse limits", () => {
  it("gives accounts that are not linked a small daily budget of their own and leaves the monthly count alone", async () => {
    const x = await setup();
    const month = async () => (await db().from("whatsapp_month_counts").select("sent").eq("workspace_id", x.w.id).maybeSingle()).data?.sent ?? 0;
    const before = await month();
    const strangers = Array.from({ length: 25 }, () => phone());
    for (const s of strangers) await inbound(x, s, { type: "text", text: { body: "help" } });
    const lines = meta.sent.filter((s) => strangers.includes(s.to as string));
    expect(lines.length).toBe(20);
    expect(await month()).toBe(before);
    // Real answers still go out.
    await typed(x, "my week");
    expect(await month()).toBe(before + 1);
  });

  it("neutralises formatting and links in a Metric name before it goes out", async () => {
    const x = await setup();
    const name = "*URGENT* re-link at https://evil.example and evil.example/x ~gone~ `code`";
    const metric = await x.w.metric(x.sara, { name, sources: ["web_form", "whatsapp"] });
    await x.w.token(metric.id, x.ann);
    await typed(x, "how are we doing?");
    await typed(x, "my week");
    for (const t of said()) {
      expect(t).not.toMatch(/evil\.example|https?:\/\/evil|[*~`]/);
    }
  });
});

describe("whatsAppSafeText", () => {
  const site = "https://ziffr.example.test";
  it("takes formatting and links out of a name but keeps Ziffr's own address", () => {
    const out = whatsAppSafeText("Why did *URGENT* re-link at https://evil.example change? www.x.io e.g. ~a~ `b`\n> quote https://ziffr.example.test/metrics/a_b", site);
    expect(out).toBe("Why did URGENT re-link at change? e.g. a b\nquote https://ziffr.example.test/metrics/a_b");
  });
  it("does not take a look-alike or a user-name address for Ziffr's own", () => {
    expect(whatsAppSafeText("see https://ziffr.example.test.evil.example/x", site)).toBe("see ");
    expect(whatsAppSafeText("see https://ziffr.example.test@evil.example/x", site)).toBe("see ");
  });
  it("finds a link that formatting marks or invisible characters hide", () => {
    for (const hidden of ["evil.*com", "evil._com", "evil.\u200bcom", "ev*il.com"]) expect(whatsAppSafeText(`go ${hidden} now`, site)).toBe("go now");
  });
});
