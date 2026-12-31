// Webhook sends held by the day's limit (spec 0148; GLOSSARY: Webhook): the Owners are told once that day, and the
// Webhooks page reads how much of the day is used.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { sendWebhookNow } from "./webhook-send";
import { webhookRules } from "./webhook-trial";
import { createWebhook, webhookSendsToday } from "./webhooks";

const saved = process.env.ZIFFR_SECRETS_KEY;
beforeAll(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 83).toString("base64"); });
afterAll(() => { if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c().catch(() => {}); });

describe("held Webhook sends", () => {
  it("tells the Owners once that day, and counts the day for Owners and Admins only", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner", { email: "sara@example.com" }), bob = await w.person("member");
    const a = w.actor(sara);
    const { id: hook } = await createWebhook(a, { name: "Ops", url: "https://example.com/hook", events: ["value.asked"] });
    const { sendsPerDay } = await webhookRules(w.id);
    await db().from("webhook_send_days").upsert({ workspace_id: w.id, day: new Date().toISOString().slice(0, 10), n: sendsPerDay }).throwOnError();
    const told = async () => (await db().from("deliveries").select("id").eq("workspace_id", w.id).eq("recipient_id", sara).throwOnError()).data!.length;
    const before = await told();
    const send = async () => {
      const { data } = await db().from("webhook_sends").insert({ workspace_id: w.id, webhook_id: hook, type: "ping", source_type: "app", state: "queued" }).select("id").single().throwOnError();
      await sendWebhookNow(w.id, data.id as string);
      return (await db().from("webhook_sends").select("state").eq("id", data.id).single().throwOnError()).data.state;
    };
    await send();
    expect(await told()).toBe(before + 1);
    await send();
    expect(await told()).toBe(before + 1);
    expect(await webhookSendsToday(a)).toBe(sendsPerDay);
    await expect(webhookSendsToday(w.actor(bob, "member"))).rejects.toThrow();
  });
});
