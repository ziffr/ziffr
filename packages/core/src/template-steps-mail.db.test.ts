// "Email me these steps" against the real database and a fake mail transport (spec 0043; GLOSSARY: Automation Template,
// Feed, Feed Key): only an Owner or Admin, only to the person's own address, the steps with their own values and never a
// Feed Key, no mail in a Practice Workspace, a limit an hour, and an audit event that names counts and not the text.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { createFeed } from "./feeds";
import type { OutgoingMail } from "./mail";
import { mailTemplateSteps, TEMPLATE_STEPS_MAILS_PER_HOUR, TemplateStepsMailLimit } from "./template-steps-mail";
import { opened, workspace } from "./test/db-fixtures";
import { db } from "./db";

const SETTINGS = { ZIFFR_SMTP_URL: "smtp://127.0.0.1:55425", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.test>", ZIFFR_SITE_URL: "https://ziffr.example.test" };
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const [k, v] of Object.entries(SETTINGS)) { saved[k] = process.env[k]; process.env[k] = v; } });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const SITE = "https://ziffr.example.org";
const address = (who: string) => `${who}-${randomUUID().slice(0, 8)}@example.test`;
function outbox() {
  const sent: OutgoingMail[] = [];
  return { sent, transport: async (m: OutgoingMail) => { sent.push(m); return { messageId: "x" }; } };
}
async function setup(role: "owner" | "admin" = "owner") {
  const w = await workspace(); cleanups.push(w.cleanup);
  const email = address("sara");
  const sara = await w.person(role, { email });
  const metric = await w.metric(sara, { name: "Headcount" });
  const { id: feedId } = await createFeed(w.actor(sara, role), "HR sheet");
  return { w, sara, email, metric, feedId, actor: w.actor(sara, role), input: { tool: "n8n" as const, template: "google-sheets", metrics: [metric.id], feedId } };
}

describe("emailing the steps of a template", () => {
  it("goes to the signed-in person's own address with their own values and no Feed Key", async () => {
    const s = await setup(); const o = outbox();
    await mailTemplateSteps(s.actor, SITE, s.input, o.transport);
    expect(o.sent).toHaveLength(1);
    const m = o.sent[0];
    expect(m.to).toBe(s.email);
    expect(m.text).toContain(SITE);
    expect(m.text).toContain("HR sheet");
    expect(m.text).toContain(String((await db().from("metrics").select("slug").eq("id", s.metric.id).single()).data!.slug));
    expect(m.text).toContain(`${SITE}/connectors/coming-in/feeds`);
    expect(m.text + (m.html ?? "")).not.toMatch(/zk_|Bearer [A-Za-z0-9]{8}/);
    expect(m.text).not.toMatch(/\*\*|`/);
    // The last step is Check my setup with a link on this Installation's own address and this Feed's own id, written out in full.
    expect(m.text).toContain(`${SITE}/connectors/coming-in/feeds?check=${s.feedId}`);
    expect(m.text).toContain("Check my setup");
    expect(m.text).toMatch(/tried against a real account|An earlier version was tried/i);
    expect(m.text).not.toMatch(/\{[a-zA-Z]+\}/);
  });

  it("names the credential slot from the Feed's name and never builds the link from the browser", async () => {
    const s = await setup(); const o = outbox();
    await mailTemplateSteps(s.actor, SITE, { ...s.input, tool: "n8n", template: "zoho-forecast" }, o.transport);
    expect(o.sent[0].text).toContain("Ziffr Feed Key: HR sheet");
    // A Feed id from the browser that is not this Workspace's Feed gives no mail, so no link to anyone else's Feed.
    const other = await setup();
    await expect(mailTemplateSteps(s.actor, SITE, { ...s.input, feedId: other.feedId }, o.transport)).rejects.toThrow(Forbidden);
    await expect(mailTemplateSteps(s.actor, SITE, { ...s.input, feedId: `${s.feedId}&x=https://evil.example` }, o.transport)).rejects.toThrow();
    expect(o.sent).toHaveLength(1);
  });

  it("never turns a Feed's name into a link", async () => {
    const s = await setup(); const o = outbox();
    const { id } = await createFeed(s.actor, "https://evil.example/\"x\"");
    await mailTemplateSteps(s.actor, SITE, { ...s.input, feedId: id }, o.transport);
    expect(o.sent[0].text).not.toContain("https://evil.example");
    expect(o.sent[0].html ?? "").not.toMatch(/href="https:\/\/evil\.example/);
    expect(o.sent[0].html ?? "").not.toContain("https://evil.example");
  });

  it("is for Owners and Admins only, never a Member or a Guest", async () => {
    const s = await setup();
    for (const role of ["member", "guest"] as const) {
      const p = await s.w.person(role, { email: address(role) });
      const o = outbox();
      await expect(mailTemplateSteps(s.w.actor(p, role), SITE, s.input, o.transport)).rejects.toThrow(Forbidden);
      expect(o.sent).toEqual([]);
    }
    const admin = await setup("admin"); const o = outbox();
    await mailTemplateSteps(admin.actor, SITE, admin.input, o.transport);
    expect(o.sent).toHaveLength(1);
  });

  it("never takes the address from the caller and refuses a Metric or Feed that is not this Workspace's", async () => {
    const s = await setup(); const other = await setup(); const o = outbox();
    await expect(mailTemplateSteps(s.actor, SITE, { ...s.input, metrics: [other.metric.id] }, o.transport)).rejects.toThrow();
    await expect(mailTemplateSteps(s.actor, SITE, { ...s.input, feedId: other.feedId }, o.transport)).rejects.toThrow(Forbidden);
    await expect(mailTemplateSteps(s.actor, SITE, { ...s.input, template: "nope" }, o.transport)).rejects.toThrow();
    expect(o.sent).toEqual([]);
  });

  it("sends nothing from a Practice Workspace", async () => {
    const p = await workspace("Practice", { practice: true }); cleanups.push(p.cleanup);
    const own = await p.person("owner", { id: p.practiceFor!, email: address("pat") });
    const metric = await p.metric(own, { name: "Headcount" });
    const { id: feedId } = await createFeed(p.actor(own), "HR sheet");
    const o = outbox();
    await expect(mailTemplateSteps(p.actor(own), SITE, { tool: "n8n", template: "google-sheets", metrics: [metric.id], feedId }, o.transport)).rejects.toThrow();
    expect(o.sent).toEqual([]);
  });

  it(`allows ${TEMPLATE_STEPS_MAILS_PER_HOUR} an hour and then says so`, async () => {
    const s = await setup(); const o = outbox();
    for (let i = 0; i < TEMPLATE_STEPS_MAILS_PER_HOUR; i++) await mailTemplateSteps(s.actor, SITE, s.input, o.transport);
    await expect(mailTemplateSteps(s.actor, SITE, s.input, o.transport)).rejects.toThrow(TemplateStepsMailLimit);
    expect(o.sent).toHaveLength(TEMPLATE_STEPS_MAILS_PER_HOUR);
  });

  it("counts the hourly limit per person and keeps only the steps key in the audit event", async () => {
    const s = await setup(); const o = outbox();
    const z = { tool: "zapier" as const, template: "<b>anything the browser sends</b>", metrics: [s.metric.id], feedId: s.feedId };
    await mailTemplateSteps(s.actor, SITE, z, o.transport);
    const rows = await opened("audit_events", s.w.id, (await db().from("audit_events").select("id, kind, details").eq("workspace_id", s.w.id).eq("kind", "feed.template_steps_mailed")).data);
    expect(JSON.stringify(rows)).not.toContain("anything the browser sends");
    expect(JSON.stringify(rows)).toContain("zapier/custom-request");
  });

  it("records an audit event with the template and counts, not the address or the text", async () => {
    const s = await setup(); const o = outbox();
    await mailTemplateSteps(s.actor, SITE, s.input, o.transport);
    const events = await opened("audit_events", s.w.id, (await db().from("audit_events").select("id, kind, details").eq("workspace_id", s.w.id).eq("kind", "feed.template_steps_mailed")).data);
    expect(events).toHaveLength(1);
    expect(events[0].details).toEqual({ template: "n8n/google-sheets", tool: "n8n", metrics: 1 });
    expect(JSON.stringify(events)).not.toContain(s.email);
  });
});
