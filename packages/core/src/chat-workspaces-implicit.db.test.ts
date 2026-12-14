// Spec 0112, ticket 3, follow-up of the Organisation-owns-the-install review: on a self-hosted Installation (one implicit
// Organisation) /workspace lists only the Workspaces with an active install on that very Slack team.
import { afterEach, describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { chatWorkspacesOf } from "./chat-current-workspace";
import { db } from "./db";
import { sealSecret, slackBotContext } from "./secrets";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("the Workspaces offered on a self-hosted Installation", () => {
  it("are only those holding an active install on the Slack team", async () => {
    const a = await workspace(); const b = await workspace(); cleanups.push(a.cleanup, b.cleanup);
    const sara = await a.person("owner");
    await db().from("memberships").insert({ workspace_id: b.id, user_id: sara, role: "owner" }).throwOnError();
    const teamId = `T${Math.random().toString(36).slice(2, 9).toUpperCase()}`;
    await db().from("slack_installations").insert({ workspace_id: a.id, team_id: teamId, team_name: "Acme", app_id: "A0TEST1", bot_user_id: "UBOT123", bot_token: sealSecret("xoxb-test-token-0123456789", slackBotContext(a.id)), scopes: "chat:write" }).throwOnError();
    const place = { app: "slack" as const, teamKey: teamId };
    expect((await chatWorkspacesOf({ personId: sara } as Actor, place)).map((w) => w.id)).toEqual([a.id]);
    await db().from("slack_installations").update({ revoked_at: new Date().toISOString() }).eq("workspace_id", a.id);
    expect(await chatWorkspacesOf({ personId: sara } as Actor, place)).toEqual([]);
  });
});
