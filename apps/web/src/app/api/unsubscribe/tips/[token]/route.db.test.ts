// /api/unsubscribe/tips/{token} over HTTP (spec 0091, ticket #2191): a GET only asks, a POST (the button, or a mail
// client's one-click) stops Tips; a changed or unknown token is 404 and the page names nobody.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { signTipsStopToken } from "@ziffr/core/tips-stop";
import { signDigestToken } from "@ziffr/core/usage-digest-token";
import { setTipChoice, tipChoice } from "@ziffr/core/tips";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { GET, POST } from "./route";

const ENV = { ZIFFR_JOB_SECRET: "j".repeat(40), ZIFFR_TIPS: "true" };
const saved = { ZIFFR_JOB_SECRET: process.env.ZIFFR_JOB_SECRET, ZIFFR_TIPS: process.env.ZIFFR_TIPS };
beforeAll(() => { Object.assign(process.env, ENV); });
afterAll(() => { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const ctx = (token: string) => ({ params: Promise.resolve({ token }) });
const req = (method: string) => new Request("http://ziffr.test/api/unsubscribe/tips/t", { method, body: method === "POST" ? "List-Unsubscribe=One-Click" : undefined });

async function saidYes() {
  const w = await workspace("Secret Project"); cleanups.push(w.cleanup);
  const sara = await w.person("owner", { email: "sara-tips@example.test" });
  await setTipChoice(w.actor(sara), true, "home");
  return { sara, wants: async () => (await tipChoice(w.actor(sara))).wants };
}

describe("/api/unsubscribe/tips/{token}", () => {
  it("asks on GET, stops Tips only on POST, and names nobody", async () => {
    const { sara, wants } = await saidYes();
    const token = signTipsStopToken(sara)!;
    const asked = await GET(req("GET"), ctx(token));
    expect(asked.status).toBe(200);
    const html = await asked.text();
    expect(html).toMatch(/<form method="post">/);
    expect(html).not.toMatch(/Secret Project|sara-tips/);
    expect(await wants()).toBe(true);
    expect((await POST(req("POST"), ctx(token))).status).toBe(200);
    expect(await wants()).toBe(false);
  });

  it("answers 404 for anything not signed for this use, and changes nothing", async () => {
    const { sara, wants } = await saidYes();
    const good = signTipsStopToken(sara)!;
    // The digest's link for the same person is no Tips link.
    for (const t of [`${good.slice(0, -2)}AA`, "nonsense", "x".repeat(300), signDigestToken(sara)!]) {
      expect([(await GET(req("GET"), ctx(t))).status, (await POST(req("POST"), ctx(t))).status]).toEqual([404, 404]);
    }
    expect(await wants()).toBe(true);
  });
});
