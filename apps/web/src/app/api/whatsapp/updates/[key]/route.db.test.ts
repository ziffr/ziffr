// GET and POST /api/whatsapp/updates/<key> over the route handlers (spec 0075, ticket 3): Meta's verification, signed
// requests only, at most 3 MB. What the messages do is tested in the core (whatsapp-people.db.test.ts).
import { createHmac } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { whatsAppWebhookKeys } from "@ziffr/core/test/whatsapp-keys";
import { connectWhatsApp } from "@ziffr/core/whatsapp-connection";
import { fakeWhatsApp } from "@ziffr/core/test/fake-whatsapp";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { GET, POST } from "./route";

let meta: Awaited<ReturnType<typeof fakeWhatsApp>>;
beforeAll(async () => { meta = await fakeWhatsApp(); });
afterAll(async () => { await meta.stop(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function connected() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const a = meta.account();
  await connectWhatsApp(w.actor(await w.person("owner")), { appId: a.appId, appSecret: a.appSecret, token: a.token });
  return { ...(await whatsAppWebhookKeys(w.id)), secret: a.appSecret };
}
const ctx = (key: string) => ({ params: Promise.resolve({ key }) });
const get = (key: string, token: string) => GET(new Request(`http://ziffr.test/api/whatsapp/updates/${key}?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(token)}&hub.challenge=987`), ctx(key));
const post = (key: string, body: string, signature: string | null, headers: Record<string, string> = {}) =>
  POST(new Request(`http://ziffr.test/api/whatsapp/updates/${key}`, { method: "POST", body, headers: { "content-type": "application/json", ...(signature ? { "x-hub-signature-256": signature } : {}), ...headers } }), ctx(key));
const sign = (secret: string, body: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

describe("/api/whatsapp/updates/<key>", () => {
  it("answers Meta's verification with the challenge for the right token only", async () => {
    const c = await connected();
    const ok = await get(c.key, c.verify);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe("987");
    expect((await get(c.key, "wrong")).status).toBe(403);
    expect((await get("A".repeat(43), c.verify)).status).toBe(404);
  });

  it("takes a signed body, and answers a bare 401 or 404 otherwise", async () => {
    const c = await connected();
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    expect((await post(c.key, body, sign(c.secret, body))).status).toBe(200);
    for (const sig of [null, "sha256=" + "1".repeat(64), sign("another secret", body)]) {
      const res = await post(c.key, body, sig);
      expect(res.status).toBe(401);
      expect(await res.text()).toBe("");
    }
    expect((await post("B".repeat(43), body, sign(c.secret, body))).status).toBe(404);
  });

  it("refuses more than 3 MB, declared or sent", async () => {
    const c = await connected();
    const big = "x".repeat(3 * 1024 * 1024 + 1);
    expect((await post(c.key, big, sign(c.secret, big))).status).toBe(413);
    expect((await post(c.key, "{}", sign(c.secret, "{}"), { "content-length": String(4 * 1024 * 1024) })).status).toBe(413);
  });
});
