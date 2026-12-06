// WhatsApp message templates (spec 0075, ticket 4), against the database and a fake Graph API on this machine.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { connectWhatsApp, getWhatsAppStatus } from "./whatsapp-connection";
import { refreshWhatsAppTemplates, resubmitWhatsAppTemplates, sanitiseTemplateValue, setWhatsAppMarketingAllowed, TEMPLATE_KINDS, TEMPLATE_SPECS, templateFor, templateValues } from "./whatsapp-templates";
import { workspace } from "./test/db-fixtures";
import { fakeWhatsApp } from "./test/fake-whatsapp";

let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
beforeAll(async () => { meta = await fakeWhatsApp(); });
afterAll(async () => { await meta.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function connected() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = w.actor(await w.person("owner"), "owner");
  const a = meta.account();
  await connectWhatsApp(owner, { appId: a.appId, appSecret: a.appSecret, token: a.token });
  return { w, owner, a };
}
const names = ["ziffr_prompt_v1", "ziffr_reminder_v1", "ziffr_news_v1"];

describe("WhatsApp templates", () => {
  it("submits the three utility templates once, in English, with examples and the quick reply", async () => {
    const { owner, a } = await connected();
    const posts = meta.of("POST", "message_templates").filter((c) => c.token === a.token);
    expect(posts.map((c) => c.body?.name)).toEqual(names);
    for (const p of posts) expect(p.body).toMatchObject({ language: "en", category: "UTILITY" });
    const prompt = posts[0].body as { components: { type: string; text?: string; example?: { body_text: string[][] }; buttons?: { type: string; text: string }[] }[] };
    expect(prompt.components[0].example?.body_text[0]).toHaveLength(4);
    expect(prompt.components[1].buttons).toEqual([{ type: "QUICK_REPLY", text: "Stop these" }]);
    expect(((posts[2].body as { components: unknown[] }).components)).toHaveLength(1);
    // Idempotent: a second submission sends nothing, and the checklist waits for Meta.
    await resubmitWhatsAppTemplates(owner);
    expect(meta.of("POST", "message_templates").filter((c) => c.token === a.token)).toHaveLength(3);
    const status = await getWhatsAppStatus(owner);
    expect(status.checklist.find((c) => c.key === "templates")).toMatchObject({ state: "waiting" });
    expect(status.templates?.items.map((i) => [i.kind, i.status, i.category])).toEqual([["prompt", "PENDING", "UTILITY"], ["reminder", "PENDING", "UTILITY"], ["news", "PENDING", "UTILITY"]]);
  });

  it("does not submit a template that is already at Meta under its name", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const owner = w.actor(await w.person("owner"), "owner");
    const a = meta.account();
    // The account already holds one of them, approved.
    const before = meta.calls.length;
    await connectWhatsApp(owner, { appId: a.appId, appSecret: a.appSecret, token: a.token });
    meta.setTemplate(a.wabaId, "ziffr_news_v1", { status: "APPROVED" });
    await db().from("whatsapp_templates").delete().eq("workspace_id", w.id).eq("kind", "news");
    await resubmitWhatsAppTemplates(owner);
    expect(meta.calls.slice(before).filter((c) => c.method === "POST" && c.path.endsWith("/message_templates"))).toHaveLength(3);
    expect(await templateFor(w.id, "news")).toMatchObject({ usable: true, name: "ziffr_news_v1" });
  });

  it("keeps a refusal as what to fix without failing the connection, and submits again on request", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const owner = w.actor(await w.person("owner"), "owner");
    const a = meta.account();
    meta.fail(/POST \/\d+\/message_templates/, { status: 403, code: 200 }, 3);
    expect(await connectWhatsApp(owner, { appId: a.appId, appSecret: a.appSecret, token: a.token })).toEqual({ result: "connected" });
    const first = await getWhatsAppStatus(owner);
    expect(first.checklist.find((c) => c.key === "templates")).toMatchObject({ state: "todo", fix: expect.stringContaining("was not submitted") });
    expect(await templateFor(w.id, "prompt")).toEqual({ usable: false, reason: "not submitted" });
    await resubmitWhatsAppTemplates(owner);
    expect(meta.templates(a.wabaId).map((t) => t.name)).toEqual(names);
    expect((await getWhatsAppStatus(owner)).checklist.find((c) => c.key === "templates")?.state).toBe("waiting");
  });

  it("refresh reads status and category from Meta; templateFor says why not until approved and utility", async () => {
    const { w, owner, a } = await connected();
    expect(await templateFor(w.id, "prompt")).toEqual({ usable: false, reason: "waiting for Meta to approve" });
    meta.setTemplate(a.wabaId, "ziffr_prompt_v1", { status: "APPROVED" });
    meta.setTemplate(a.wabaId, "ziffr_reminder_v1", { status: "APPROVED", category: "MARKETING" });
    meta.setTemplate(a.wabaId, "ziffr_news_v1", { status: "REJECTED" });
    await refreshWhatsAppTemplates(w.id);
    expect(await templateFor(w.id, "prompt")).toMatchObject({ usable: true, name: "ziffr_prompt_v1", language: "en", category: "UTILITY" });
    // Marketing class costs more: refused until an Owner or Admin allows it.
    expect(await templateFor(w.id, "reminder")).toEqual({ usable: false, reason: "Meta classed it as marketing; an Owner or Admin must allow it" });
    expect(await templateFor(w.id, "news")).toMatchObject({ usable: false });
    const status = await getWhatsAppStatus(owner);
    expect(status.checklist.find((c) => c.key === "templates")).toMatchObject({ state: "todo" });
    expect(status.templates?.items.find((i) => i.kind === "reminder")?.text).toMatch(/classed the Reminder template as marketing; an Owner or Admin must allow it/);
    await setWhatsAppMarketingAllowed(owner, true);
    expect(await templateFor(w.id, "reminder")).toMatchObject({ usable: true, category: "MARKETING" });
    await setWhatsAppMarketingAllowed(owner, false);
    expect(await templateFor(w.id, "reminder")).toMatchObject({ usable: false });
    // A template Meta no longer lists is gone for Ziffr too.
    meta.removeTemplate(a.wabaId, "ziffr_prompt_v1");
    await refreshWhatsAppTemplates(w.id);
    expect(await templateFor(w.id, "prompt")).toEqual({ usable: false, reason: "not submitted" });
  });

  it("is all done when all three are approved utility", async () => {
    const { w, owner, a } = await connected();
    for (const n of names) meta.setTemplate(a.wabaId, n, { status: "APPROVED" });
    await refreshWhatsAppTemplates(w.id);
    expect((await getWhatsAppStatus(owner)).checklist.find((c) => c.key === "templates")).toMatchObject({ state: "done", fix: null });
  });

  it("lets only an Owner or Admin allow marketing or submit again; a Member learns nothing of templates", async () => {
    const { w, owner } = await connected();
    const member = w.actor(await w.person("member"), "member");
    await expect(setWhatsAppMarketingAllowed(member, true)).rejects.toThrow();
    await expect(resubmitWhatsAppTemplates(member)).rejects.toThrow();
    const admin = w.actor(await w.person("admin"), "admin");
    await setWhatsAppMarketingAllowed(admin, true);
    expect((await getWhatsAppStatus(owner)).templates?.allowMarketing).toBe(true);
    expect((await getWhatsAppStatus(member)).templates).toBeNull();
  });

  it("sanitises values: no line breaks, tabs or long runs of spaces, cut to 120, never empty; the body stays short", () => {
    expect(sanitiseTemplateValue("Revenue\r\nQ1\tplan     done")).toBe("Revenue Q1 plan done");
    expect(sanitiseTemplateValue("x".repeat(500))).toHaveLength(120);
    expect([...sanitiseTemplateValue("😀".repeat(500))]).toHaveLength(120);
    expect(sanitiseTemplateValue("  \n\t ")).toBe("-");
    expect(sanitiseTemplateValue(undefined)).toBe("-");
    for (const k of TEMPLATE_KINDS) {
      const { values, text } = templateValues(k, Array(TEMPLATE_SPECS[k].examples.length).fill("y\n".repeat(400)));
      expect(values.every((v) => v.length <= 120 && !/[\n\t]/.test(v))).toBe(true);
      expect(text.length).toBeLessThan(1024);
      expect(text).not.toMatch(/\{\{/);
    }
  });
});
