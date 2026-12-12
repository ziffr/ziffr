// POST /api/slack/commands over HTTP (spec 0112, ticket 4): Slack's signature and its age, an unknown team, an unknown
// Slack user, a name two Workspaces share, and a switch that holds, end to end.
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { fakeSlack, SLACK_SETTINGS } from "@ziffr/core/test/fake-slack";
import { hostedInstallation } from "@ziffr/core/test/db-fixtures";
import { slackCommandFixture } from "@ziffr/core/test/slack-command-fixture";
import { POST } from "./route";

let unhost: () => Promise<void>;
let slack: Awaited<ReturnType<typeof fakeSlack>>;
beforeAll(async () => { unhost = await hostedInstallation(); slack = await fakeSlack(); });
afterAll(async () => { await slack.stop(); await unhost(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const SECRET = SLACK_SETTINGS.ZIFFR_SLACK_SIGNING_SECRET;
const sign = (body: string, ts = Math.floor(Date.now() / 1000), secret = SECRET) => ({ "x-slack-request-timestamp": String(ts), "x-slack-signature": `v0=${createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex")}` });
const post = (body: string, headers: Record<string, string>) => POST(new Request("http://ziffr.test/api/slack/commands", { method: "POST", body, headers: { "content-type": "application/x-www-form-urlencoded", ...headers } }));
const id = (p: string) => `${p}${randomUUID().replace(/[^0-9a-f]/g, "").slice(0, 9).toUpperCase()}`;
async function setup() {
  const f = await slackCommandFixture(["Club", "Shop", "shop"], [0, 1, 2], cleanups);
  return { body: (text: string, over: Record<string, string> = {}) => f.form(text, over).toString() };
}
const send = async (body: string) => post(body, sign(body));

describe("POST /api/slack/commands", () => {
  it("takes only what Slack signed with the secret a moment ago", async () => {
    const s = await setup(); const body = s.body("");
    expect((await post(body, {})).status).toBe(404);
    expect((await post(body, sign(body, undefined, "z".repeat(32)))).status).toBe(404);
    expect((await post(body, sign(body, Math.floor(Date.now() / 1000) - 600))).status).toBe(404);
    expect((await post(body + "&x=1", sign(body))).status).toBe(404);
    expect((await post("x".repeat(9000), sign("x".repeat(9000)))).status).toBe(413);
    const ok = await send(body);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ response_type: "ephemeral" });
  });

  it("answers an unknown team and an unknown Slack user with nothing of any Workspace", async () => {
    const s = await setup();
    for (const body of [s.body("", { team_id: id("T") }), s.body("", { user_id: id("U") })]) {
      const r = await send(body);
      const text = JSON.stringify(await r.json());
      expect(r.status).toBe(200);
      expect(text).not.toMatch(/Club|Shop/);
    }
  });

  it("lists, refuses a shared name with its numbers, and switches by number", async () => {
    const s = await setup();
    expect(JSON.stringify(await (await send(s.body(""))).json())).toContain("You are sending to Club.");
    const ambiguous = JSON.stringify(await (await send(s.body("shop"))).json());
    expect(ambiguous).toContain("2. Shop");
    expect(ambiguous).toContain("3. shop");
    expect(JSON.stringify(await (await send(s.body("3"))).json())).toContain("Now using shop.");
    expect(JSON.stringify(await (await send(s.body(""))).json())).toContain("You are sending to shop.");
  });

  it("shows nothing for another command", async () => {
    const s = await setup();
    const r = await send(s.body("", { command: "/other" }));
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("");
  });
});
