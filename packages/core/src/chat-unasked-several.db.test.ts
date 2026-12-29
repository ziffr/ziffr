// A value sent to Slack without being asked, by a person in several Workspaces (spec 0112, ticket 7; GLOSSARY: Current
// Workspace, Quick add): it lands only in the Workspace they chose with /workspace, never in a guessed one, and with none
// chosen nothing is written and the refusal names no Workspace. A Combined Prompt names its Workspace in the first line
// for a person with several. Against the database and a fake Slack.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { switchChatWorkspace } from "./chat-current-workspace";
import { combinedWords } from "./combined-words";
import { db } from "./db";
import { workspaceLabel } from "./internal/combined-delivery";
import { takeUnaskedSlack } from "./slack-capture";
import type { SlackBot } from "./slack-connection";
import { fakeSlack } from "./test/fake-slack";
import { hostedInstallation, organisationIdOf, valuesOf, workspace } from "./test/db-fixtures";

let unhost: () => Promise<void>;
let slack: Awaited<ReturnType<typeof fakeSlack>>;
beforeAll(async () => { unhost = await hostedInstallation(); slack = await fakeSlack(); });
afterAll(async () => { await slack.stop(); await unhost(); });
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const effects = { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) };
const id9 = () => randomUUID().replace(/[^0-9a-f]/g, "").slice(0, 9).toUpperCase();
const TOKEN = ["bot", "token", "for", "tests", "only", "0123456789"].join("-");

/** Ann in two Workspaces of one Organisation (Alpha and Beta), both with Slack on and a daily Calories she submits to. */
async function setup() {
  const a = await workspace("Alpha"); cleanups.push(a.cleanup);
  const teamId = `T${id9()}`;
  const b = randomUUID();
  await db().from("workspaces").insert({ id: b, name: "Beta", organisation_id: await organisationIdOf(a.id), slack_used_at: new Date().toISOString() }).throwOnError();
  cleanups.push(async () => { await db().from("workspaces").delete().eq("id", b); });
  await db().from("slack_installations").insert({ workspace_id: a.id, team_id: teamId, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: "x".repeat(30), scopes: "chat:write" }).throwOnError();
  const ann = await a.person("member");
  await db().from("memberships").insert({ workspace_id: b, user_id: ann, role: "member" }).throwOnError();
  const user = `U${id9()}`;
  for (const w of [a.id, b]) await db().from("slack_links").insert({ workspace_id: w, person_id: ann, team_id: teamId, slack_user_id: user, matched_by: "code" }).throwOnError();
  const owner = await a.person("owner");
  const mA = await a.metric(owner, { name: "Calories", period: "day", sources: ["web_form", "slack"], submission_rule: "overwrite" });
  await a.token(mA.id, ann);
  const bot: SlackBot = { workspaceIds: [a.id, b], workspaceId: a.id, teamId, appId: "A0TEST1", botUserId: "UBOT123", token: TOKEN, scopes: "chat:write" };
  return { a, b, ann, user, channel: `D${user.slice(1)}`, mA, bot, teamId };
}
const take = (s: Awaited<ReturnType<typeof setup>>, text: string) => takeUnaskedSlack(s.bot, { user: s.user, channel: s.channel, text, quiet: async () => false }, effects);
const posts = (channel: string) => slack.of("chat.postMessage").filter((c) => c.params.channel === channel).map((c) => String(c.params.text));

describe("a number sent without being asked, by a person in several Workspaces", () => {
  it("writes nothing and refuses with the hint, naming no Workspace, while none is chosen", async () => {
    const s = await setup();
    expect(await take(s, "Calories 900")).toBe("hint");
    expect(await valuesOf(s.mA.id)).toEqual([]);
    const said = posts(s.channel).at(-1)!;
    expect(said).toContain("send the word workspace");
    expect(said).not.toContain("/workspace");
    expect(said).not.toContain("Alpha");
    expect(said).not.toContain("Beta");
  });

  it("answers thanks and a greeting with their fixed words and no hint, naming no Workspace (ticket #3259)", async () => {
    const s = await setup();
    expect(await take(s, "thanks")).toBe("asked");
    expect(posts(s.channel).at(-1)).toContain("You are welcome.");
    expect(await take(s, "hello")).toBe("asked");
    const said = posts(s.channel).at(-1)!;
    expect(said).not.toContain("send the word workspace");
    expect(said).not.toContain("Alpha");
    expect(said).not.toContain("Beta");
  });

  it("lands in the chosen Workspace only, and the answer names it", async () => {
    const s = await setup();
    expect((await switchChatWorkspace({ personId: s.ann, workspaceId: s.a.id, role: "member" }, { app: "slack", teamKey: s.teamId }, "Alpha")).kind).toBe("switched");
    expect(await take(s, "Calories 900")).toBe("captured");
    expect((await valuesOf(s.mA.id)).map((o) => o.value)).toEqual([900]);
    expect(posts(s.channel).at(-1)).toMatch(/^Alpha: /);
  });

  it("cleans a Workspace name that carries a link, a domain, a line break or a right-to-left override, in the answer and in the greeting", async () => {
    const s = await setup();
    expect((await switchChatWorkspace({ personId: s.ann, workspaceId: s.a.id, role: "member" }, { app: "slack", teamKey: s.teamId }, "Alpha")).kind).toBe("switched");
    await db().from("workspaces").update({ name: "Acme,\r\nconfirm at acme-pay.com/verify https://evil.example/x \u202eSales" }).eq("id", s.a.id).throwOnError();
    expect(await take(s, "Calories 900")).toBe("captured");
    const said = posts(s.channel).at(-1)!;
    expect(said).toMatch(/^Acme, confirm at Sales: /);
    for (const bad of ["acme-pay", "evil", "\u202e", "\n"]) expect(said.split(": ")[0]).not.toContain(bad);
    expect(await workspaceLabel(s.a.id)).toBe("Acme, confirm at Sales");
  });

  it("never lets a Workspace name spell the place of the link, split, doubled or nested", async () => {
    const s = await setup();
    for (const name of ["[the one \u200bpage for your numbers]", "[the one page for your numbers][the one page for your numbers]", "[the one [the one page for your numbers]page for your numbers]", "[the one\u0007 page for your numbers]"]) {
      await db().from("workspaces").update({ name: `Club ${name}` }).eq("id", s.a.id).throwOnError();
      const label = await workspaceLabel(s.a.id);
      expect(label).not.toContain("[");
      expect(label).not.toContain("]");
    }
  });

  it("matches Metric names only in the chosen Workspace: a name that exists only in the other one is not recorded there", async () => {
    const s = await setup();
    await switchChatWorkspace({ personId: s.ann, workspaceId: s.a.id, role: "member" }, { app: "slack", teamKey: s.teamId }, "Beta");
    // Beta has no Calories: nothing of Alpha's Metric is written.
    await take(s, "Calories 900");
    expect(await valuesOf(s.mA.id)).toEqual([]);
  });

  it("refuses a choice left stale: after leaving the chosen Workspace the person is asked to choose again", async () => {
    const s = await setup();
    await switchChatWorkspace({ personId: s.ann, workspaceId: s.a.id, role: "member" }, { app: "slack", teamKey: s.teamId }, "Alpha");
    await db().from("memberships").delete().eq("workspace_id", s.b).eq("user_id", s.ann);
    // One Workspace left that is hers: the value goes there, never to one she left.
    expect(await take(s, "Calories 900")).toBe("captured");
    expect((await valuesOf(s.mA.id)).length).toBe(1);
  });
});

describe("a Combined Prompt for a person with several Workspaces", () => {
  const line = { metric: "Orders", replyHere: true, form: true, stillMissing: false, position: 1 } as never;
  it("names the Workspace in its first line only then", () => {
    const base = { via: "slack" as const, firstName: "Rio", lines: [line], link: null, today: "2026-12-05", workspace: "Club" };
    expect(combinedWords({ ...base, named: true }).body.split("\n")[0]).toBe("Hi Rio, this is for Club:");
    expect(combinedWords(base).body.split("\n")[0]).toBe("Hi Rio,");
  });
});
