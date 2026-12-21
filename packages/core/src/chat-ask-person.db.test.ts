// Asking a person by typing in chat (spec 0123; GLOSSARY: Question, Task), against the database: the summary before sending, one yes sends once,
// a wrong, foreign or expired code sends nothing, a Guest asks nobody, and the Workspace's Chat writes switch off refuses.
import { afterEach, describe, expect, it } from "vitest";
import { askPersonInChat } from "./chat-ask-person";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const anna = await w.person("member");
  await db().from("profiles").update({ name: "Anna Berg" }).eq("id", anna);
  const metric = await w.metric(owner, { name: "Cost", period: "month" });
  await w.share(metric.id, anna);
  return { w, owner, anna, metric, actor: w.actor(owner, "owner") };
}
const text = (r: { text: string }[] | null) => (r ?? []).map((x) => x.text).join("\n");
const code = (t: string) => /yes send (\d{5})/.exec(t)?.[1];
const actions = async (workspaceId: string) => (await db().from("actions").select("id, kind, assignee_id").eq("workspace_id", workspaceId)).data ?? [];

describe("askPersonInChat", () => {
  it("shows who gets what, and a yes with the code sends it once", async () => {
    const s = await setup();
    const summary = text(await askPersonInChat(s.actor, "slack", "ask Anna why Cost went up in November", "en"));
    expect(summary).toContain("Anna Berg");
    expect(summary).toContain("Cost");
    expect(await actions(s.w.id)).toHaveLength(0);
    const c = code(summary)!;
    expect(c).toBeTruthy();
    expect(text(await askPersonInChat(s.actor, "slack", `yes send ${c}`, "en"))).toContain("Sent to Anna Berg");
    expect(text(await askPersonInChat(s.actor, "slack", `yes send ${c}`, "en"))).toMatch(/already sent|can't find/);
    const rows = await actions(s.w.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("question");
    expect(rows[0].assignee_id).toBe(s.anna);
  });

  it("makes a Task with a due day", async () => {
    const s = await setup();
    const summary = text(await askPersonInChat(s.actor, "telegram", "give Anna a task to add a note to Cost by 2099-01-15", "en"));
    expect(summary).toContain("2099-01-15");
    await askPersonInChat(s.actor, "telegram", `yes send ${code(summary)}`, "en");
    expect((await actions(s.w.id))[0]).toMatchObject({ kind: "task" });
  });

  it("sends nothing for a wrong code, another person's code or an expired draft", async () => {
    const s = await setup();
    const summary = text(await askPersonInChat(s.actor, "slack", "ask Anna about Cost", "en"));
    const c = Number(code(summary));
    expect(text(await askPersonInChat(s.actor, "slack", `yes send ${c === 99999 ? 10000 : c + 1}`, "en"))).toContain("can't find");
    const other = s.w.actor(s.anna, "member");
    expect(text(await askPersonInChat(other, "slack", `yes send ${c}`, "en"))).toContain("can't find");
    await db().from("chat_ask_drafts").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("person_id", s.owner);
    expect(text(await askPersonInChat(s.actor, "slack", `yes send ${c}`, "en"))).toContain("can't find");
    expect(await actions(s.w.id)).toHaveLength(0);
  });

  it("asks which Metric when none is named, then which person when two match", async () => {
    const s = await setup();
    const picks = text(await askPersonInChat(s.actor, "slack", "ask Anna how it is going", "en"));
    expect(picks).toContain("1. Cost");
    expect(text(await askPersonInChat(s.actor, "slack", "pick 1", "en"))).toContain("yes send");
    const anna2 = await s.w.person("member");
    await db().from("profiles").update({ name: "Anna Roth" }).eq("id", anna2);
    await s.w.share(s.metric.id, anna2);
    expect(text(await askPersonInChat(s.actor, "slack", "ask Anna about Cost", "en"))).toContain("2. Anna");
  });

  it("refuses a Guest, an unknown person for a Task, and a Workspace with Chat writes off", async () => {
    const s = await setup();
    const guest = await s.w.person("guest");
    expect(text(await askPersonInChat(s.w.actor(guest, "guest"), "slack", "ask Anna about Cost", "en"))).toContain("Guest");
    expect(text(await askPersonInChat(s.actor, "slack", "give Zed a task to add a note", "en"))).toContain("can't find that person");
    await db().from("workspace_model_keys").insert({ workspace_id: s.w.id, provider: "anthropic", model_key: "x".repeat(40), last_four: "abcd", chat_writes: false });
    expect(text(await askPersonInChat(s.actor, "slack", "ask Anna about Cost", "en"))).toContain("switched off");
  });
});
