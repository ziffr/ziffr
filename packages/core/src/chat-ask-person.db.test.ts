// Asking a person by typing in chat (spec 0123; GLOSSARY: Question, Task), against the database: the summary before sending, one yes sends once,
// a wrong, foreign or expired code sends nothing, a Guest asks nobody, and the Workspace's Chat writes switch off refuses.
import { afterEach, describe, expect, it } from "vitest";
import { askPersonInChat } from "./chat-ask-person";
import { db } from "./db";
import { expireChatProposals } from "./chat-proposal-expiry";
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
    // Within a year, so it is read as the due day and not as the Task's period.
    const due = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const summary = text(await askPersonInChat(s.actor, "telegram", `give Anna a task to add a note to Cost by ${due}`, "en"));
    expect(summary).toContain(`Due: ${due}`);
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
    expect(text(await askPersonInChat(s.w.actor(guest, "guest"), "slack", "give Anna a task to add a note", "en"))).toContain("can't find that person");
    expect(text(await askPersonInChat(s.actor, "slack", "give Zed a task to add a note", "en"))).toContain("can't find that person");
    await db().from("workspace_model_keys").insert({ workspace_id: s.w.id, provider: "anthropic", model_key: "x".repeat(40), last_four: "abcd", chat_writes: false });
    expect(text(await askPersonInChat(s.actor, "slack", "ask Anna about Cost", "en"))).toContain("switched off");
  });

  it("lets a message that names nobody go on to the model, also for a Guest or with Chat writes off", async () => {
    const s = await setup();
    const guest = await s.w.person("guest");
    expect(await askPersonInChat(s.w.actor(guest, "guest"), "slack", "ask how revenue went", "en")).toBeNull();
    await db().from("workspace_model_keys").insert({ workspace_id: s.w.id, provider: "anthropic", model_key: "x".repeat(40), last_four: "abcd", chat_writes: false });
    expect(await askPersonInChat(s.actor, "slack", "ask how revenue went", "en")).toBeNull();
    expect(text(await askPersonInChat(s.actor, "slack", "ask Anna about Cost", "en"))).toContain("switched off");
  });

  it("refuses a pick when Chat writes went off meanwhile", async () => {
    const s = await setup();
    expect(text(await askPersonInChat(s.actor, "slack", "ask Anna how it is going", "en"))).toContain("1. Cost");
    await db().from("workspace_model_keys").insert({ workspace_id: s.w.id, provider: "anthropic", model_key: "x".repeat(40), last_four: "abcd", chat_writes: false });
    expect(text(await askPersonInChat(s.actor, "slack", "pick 1", "en"))).toContain("switched off");
  });

  it("answers try again, not many requests, when two requests cross", async () => {
    const s = await setup();
    const both = await Promise.all([1, 2, 3, 4].map(() => askPersonInChat(s.actor, "slack", "ask Anna about Cost", "en")));
    const words = both.map(text);
    expect(words.some((w) => w.includes("many requests"))).toBe(false);
    for (const w of words) expect(w).toMatch(/yes send|try again/i);
    const { count } = await db().from("chat_ask_drafts").select("id", { count: "exact", head: true }).eq("person_id", s.owner).eq("state", "open");
    expect(count).toBe(1);
  });

  it("confirms only in the chat app the request was made in", async () => {
    const s = await setup();
    const c = code(text(await askPersonInChat(s.actor, "slack", "ask Anna about Cost", "en")))!;
    expect(text(await askPersonInChat(s.actor, "telegram", `yes send ${c}`, "en"))).toContain("can't find");
    expect(await actions(s.w.id)).toHaveLength(0);
    expect(text(await askPersonInChat(s.actor, "slack", `yes send ${c}`, "en"))).toContain("Sent to");
  });

  it("deletes drafts past their day with the Chat Proposals job, and marks the asked person for erasing", async () => {
    const s = await setup();
    await askPersonInChat(s.actor, "slack", "ask Anna about Cost", "en");
    const { data: row } = await db().from("chat_ask_drafts").select("id, asked_id").eq("person_id", s.owner).single();
    expect(row?.asked_id).toBe(s.anna);
    await db().from("chat_ask_drafts").update({ delete_after: new Date(Date.now() - 1000).toISOString() }).eq("id", row!.id);
    await expireChatProposals();
    const { count } = await db().from("chat_ask_drafts").select("id", { count: "exact", head: true }).eq("id", row!.id);
    expect(count).toBe(0);
    const { data: refs } = await db().from("person_references").select("column_name").eq("table_name", "chat_ask_drafts");
    expect((refs ?? []).map((r) => r.column_name).sort()).toEqual(["asked_id", "person_id"]);
  });
});

describe("asking oneself in chat", () => {
  it("takes \"give me a task\" and \"ask me why\", and leaves \"ask me now\" to others", async () => {
    const s = await setup();
    expect(await askPersonInChat(s.actor, "slack", "ask me now", "en")).toBeNull();
    for (const words of ["give me a task to check Cost", "ask me why Cost went up"]) {
      const c = code(text(await askPersonInChat(s.actor, "slack", words, "en")))!;
      await askPersonInChat(s.actor, "slack", `yes send ${c}`, "en");
    }
    const rows = await actions(s.w.id);
    expect(rows.map((r) => r.assignee_id)).toEqual([s.owner, s.owner]);
    expect(rows.map((r) => r.kind).sort()).toEqual(["question", "task"]);
  });
});
