// /workspace in Telegram (spec 0112, ticket 5), against the database and a fake Bot API: the current Workspace named,
// the others listed by number, a switch that holds, one answer for a name or number that fits none, a value sent unasked
// going only to the chosen Workspace, and the refusal that points to /workspace. Teams is in teams-capture.db.test.ts.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { setTelegramEnabled } from "./telegram-connection";
import { receiveTelegramUpdate } from "./telegram-inbound";
import { workspaceCommandOf } from "./chat-workspace-command";
import { valuesOf, workspace } from "./test/db-fixtures";
import { fakeTelegram } from "./test/fake-telegram";

let tg: Awaited<ReturnType<typeof fakeTelegram>>;
beforeAll(async () => { tg = await fakeTelegram(); });
afterAll(async () => { await tg.stop(); });
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const effects = { submission: { notifyCorrection: vi.fn(async () => {}), afterValue: vi.fn(async () => []) } };
let next = Date.now() * 100 + 90;
const id = () => ++next;

/** Ann, one Telegram account, a member of two Workspaces (Alpha first, then Beta) that both have Telegram on. */
async function setup(names: [string, string] = ["Alpha", "Beta"]) {
  const user = id();
  const sets = [];
  let ann = "";
  for (const [i, name] of names.entries()) {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    await db().from("workspaces").update({ name }).eq("id", w.id);
    await setTelegramEnabled(w.actor(sara), true);
    if (i === 0) ann = await w.person("member");
    else await db().from("memberships").insert({ workspace_id: w.id, user_id: ann, role: "member", created_at: new Date(Date.now() + 60_000).toISOString() });
    expect((await db().from("telegram_links").insert({ workspace_id: w.id, person_id: ann, telegram_user_id: user, chat_id: user })).error).toBeNull();
    const m = await w.metric(sara, { name: "Calories", period: "day", sources: ["web_form", "telegram"], submission_rule: "overwrite" });
    await w.token(m.id, ann);
    sets.push({ w, m });
  }
  return { user, ann, sets };
}
const text = (user: number, body: string) => ({ update_id: id(), message: { message_id: id() % 1_000_000, from: { id: user, is_bot: false, first_name: "Ann" }, chat: { id: user, type: "private" }, date: 0, text: body } });
const send = async (update: unknown) => {
  await db().from("telegram_updates").update({ received_at: new Date(Date.now() - 120_000).toISOString() }).gt("received_at", new Date(Date.now() - 60_000).toISOString());
  return receiveTelegramUpdate(update, effects);
};
const last = (chat: number) => String(tg.of("sendMessage").filter((c) => c.params.chat_id === chat).at(-1)!.params.text);

describe("the words of the command", () => {
  it("reads /workspace with or without the bot's name and an argument, and nothing else", () => {
    expect(workspaceCommandOf("/workspace")).toEqual({ argument: "" });
    expect(workspaceCommandOf("/workspace@ZiffrBot  2 ")).toEqual({ argument: "2" });
    expect(workspaceCommandOf("workspace Club")).toEqual({ argument: "Club" });
    expect(workspaceCommandOf("workspaces")).toBeNull();
    expect(workspaceCommandOf("Calories 900")).toBeNull();
  });
});

describe("/workspace in Telegram", () => {
  it("names the current Workspace, lists the others, switches, confirms and holds", async () => {
    const s = await setup();
    expect(await send(text(s.user, "/workspace"))).toBe("hint");
    expect(last(s.user)).toBe("You are sending to Alpha.\nYour other Workspaces:\n2. Beta\nSend /workspace and a number or a name to switch, for example /workspace 2.");
    await send(text(s.user, "/workspace 2"));
    expect(last(s.user)).toBe("Now sending to Beta. Send a number to record it there.");
    await send(text(s.user, "/workspace"));
    expect(last(s.user)).toContain("You are sending to Beta.");
    await send(text(s.user, "/workspace@ZiffrBot alpha"));
    expect(last(s.user)).toContain("Now sending to Alpha.");
  });

  it("gives one answer to a number or name that fits none of the person's Workspaces", async () => {
    const s = await setup();
    const answers: string[] = [];
    for (const bad of ["9", "0", "Nowhere", "Gamma", "' or 1=1 --"]) { await send(text(s.user, `/workspace ${bad}`)); answers.push(last(s.user)); }
    expect(new Set(answers).size).toBe(1);
    expect(answers[0]).toBe("That is not one of your Workspaces here. Your Workspaces:\n1. Alpha\n2. Beta\nSend /workspace and a number or a name to switch.");
  });

  it("refuses a name two Workspaces share and gives their numbers", async () => {
    const s = await setup(["Club", "Club"]);
    await send(text(s.user, "/workspace club"));
    expect(last(s.user)).toBe("More than one of your Workspaces has that name. Send /workspace and the number:\n1. Club\n2. Club");
  });

  it("sends a value sent unasked only to the chosen Workspace, and says where it went", async () => {
    const s = await setup();
    // Nothing chosen and two possible: nothing recorded, and the refusal points to /workspace.
    await send(text(s.user, "Calories 900"));
    expect(last(s.user)).toContain("more than one Workspace");
    expect(last(s.user)).toContain("/workspace");
    expect(await valuesOf(s.sets[0].m.id)).toHaveLength(0);
    expect(await valuesOf(s.sets[1].m.id)).toHaveLength(0);
    await send(text(s.user, "/workspace 2"));
    expect(await send(text(s.user, "Calories 900"))).toBe("captured");
    expect(await valuesOf(s.sets[0].m.id)).toHaveLength(0);
    expect((await valuesOf(s.sets[1].m.id)).map((v) => v.value)).toEqual([900]);
    expect(last(s.user)).toMatch(/^Beta: /);
  });

  it("does not offer a Workspace the person has left, and an account nobody linked gets no list", async () => {
    const s = await setup();
    await send(text(s.user, "/workspace 2"));
    await db().from("memberships").delete().eq("workspace_id", s.sets[1].w.id).eq("user_id", s.ann);
    await send(text(s.user, "/workspace"));
    expect(last(s.user)).toBe("You only have one Workspace, Alpha.");
    await send(text(s.user, "/workspace 2"));
    expect(last(s.user)).not.toContain("Beta");
    const before = tg.of("sendMessage").length;
    await send(text(id(), "/workspace"));
    const said = tg.of("sendMessage").slice(before).map((c) => String(c.params.text)).join("\n");
    expect(said).not.toContain("Alpha");
    expect(said).not.toContain("Beta");
  });
});
