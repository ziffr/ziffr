// The word `workspace` in the Slack direct message (spec 0112): Slack swallows a message that starts with a slash, so a
// person linked in several Workspaces chooses by the plain word. Against the database: who is answered, what is named.
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "./db";
import { CAPTURE_TURNS_PER_MINUTE } from "./capture-limit";
import { currentChatWorkspace } from "./chat-current-workspace";
import { takeUnaskedSlack } from "./slack-capture";
import type { SlackBot } from "./slack-connection";
import { fakeSlack } from "./test/fake-slack";
import { hostedInstallation } from "./test/db-fixtures";
import { slackCommandFixture } from "./test/slack-command-fixture";

let unhost: () => Promise<void>;
let slack: Awaited<ReturnType<typeof fakeSlack>>;
beforeAll(async () => { unhost = await hostedInstallation(); slack = await fakeSlack(); });
afterAll(async () => { await slack.stop(); await unhost(); });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup(names: string[], of: number[]) {
  const s = await slackCommandFixture(names, of, cleanups);
  await db().from("workspaces").update({ quick_add: true }).in("id", s.ids).throwOnError();
  // The person's link in each Workspace they are a member of (what slackSenderOf proves the sender by).
  const { data: member } = await db().from("memberships").select("workspace_id").eq("user_id", s.ann).in("workspace_id", s.ids);
  for (const m of member ?? []) await db().from("slack_links").upsert({ workspace_id: m.workspace_id, person_id: s.ann, team_id: s.team, slack_user_id: s.user, matched_by: "code", email: null }, { onConflict: "workspace_id,person_id" }).throwOnError();
  const bot: SlackBot = { workspaceIds: s.ids, workspaceId: s.ids[0], teamId: s.team, appId: "A0TEST1", botUserId: "UBOT123", token: `xoxb-${"x".repeat(30)}`, scopes: "chat:write,im:history" };
  const channel = `D${randomUUID().replace(/[^0-9a-f]/g, "").slice(0, 9).toUpperCase()}`;
  const send = async (user: string, text: string) => {
    const before = slack.of("chat.postMessage").length;
    const outcome = await takeUnaskedSlack(bot, { user, channel, text, quiet: async () => false });
    return { outcome, said: slack.of("chat.postMessage").slice(before).map((c) => String(c.params.text)) };
  };
  return { ...s, send };
}

describe("the word workspace in a Slack direct message", () => {
  it("lists and switches, then a number goes to the chosen Workspace and the answer names it", async () => {
    const s = await setup(["Club", "Shop", "Garage", "Secret Vault"], [0, 1, 2]);
    const hint = await s.send(s.user, "Calories 900");
    expect(hint.outcome).toBe("hint");
    expect(hint.said[0]).toContain("send the word workspace");
    expect(hint.said[0]).not.toContain("/workspace");

    const listed = await s.send(s.user, "workspace");
    expect(listed.outcome).toBe("asked");
    expect(listed.said[0]).toContain("2. Shop");
    expect(listed.said[0]).not.toContain("Secret Vault");
    expect(listed.said[0]).not.toContain("/workspace");

    const switched = await s.send(s.user, "workspace shop");
    expect(switched.said[0]).toContain("Now sending to Shop.");
    const numbered = await s.send(s.user, "Workspace 3");
    expect(numbered.said[0]).toContain("Now sending to Garage.");
    await s.send(s.user, "workspace shop");

    const sent = await s.send(s.user, "Calories 900");
    expect(sent.outcome).not.toBe("hint");
    expect(sent.said.join("\n")).toContain("Shop");
  });

  it("gives a name that is none of the person's Workspaces the same answer as an unknown one", async () => {
    const s = await setup(["Club", "Shop", "Secret Vault"], [0, 1]);
    const never = await s.send(s.user, "workspace Secret Vault");
    const none = await s.send(s.user, "workspace Nowhere At All");
    expect(never.said[0]).toContain("That is not one of your Workspaces here.");
    expect(never.said[0]).toBe(none.said[0]);
    expect(never.said[0]).not.toContain("Secret Vault");
  });

  it("gives a Slack user who is not linked nothing new", async () => {
    const s = await setup(["Club", "Shop"], [0, 1]);
    const stranger = await s.send("UNOBODY12345", "workspace");
    expect(stranger.outcome).toBeNull();
    expect(stranger.said).toEqual([]);
  });

  it("counts the command as a turn: after the limit it switches nothing", async () => {
    const s = await setup(["Club", "Shop", "Garage"], [0, 1, 2]);
    for (let i = 0; i < CAPTURE_TURNS_PER_MINUTE; i++) expect((await s.send(s.user, "workspace")).outcome).toBe("asked");
    const refused = await s.send(s.user, "workspace Garage");
    expect(refused.outcome).toBe("limited");
    const now = await currentChatWorkspace({ personId: s.ann, workspaceId: "", role: "member" }, { app: "slack", teamKey: s.team, within: s.ids.slice(0, 3) });
    expect(now?.workspace.name).not.toBe("Garage");
  });
});
