// Open questions in a chat app (spec 0119, Phase 2, "channel wiring"), against the database with the plan, key and Installation
// switches mocked and a fake model loop: who is acknowledged and answered, one question at a time per person, plain errors, and that
// the hook gets nothing but the allowed fields. The model itself is not involved.
import { afterEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ plan: true, key: true, installation: true }));
vi.mock("./feature-access", async (original) => ({ ...(await original<typeof import("./feature-access")>()), featureAccess: async () => ({ key: "ask_with_own_key", kind: "flag", value: gate.plan }) }));
vi.mock("./model-key", async (original) => ({ ...(await original<typeof import("./model-key")>()), modelKeyStatus: async () => ({ canManage: false, active: gate.key }) }));
vi.mock("./ask-ziffr-switch", () => ({ askZiffrInstallationOn: async () => gate.installation }));
import { CAPS } from "../../../ee/ask-ziffr/src/tools";
import { ASK_HARD_LIMIT_MS, ASK_LEASE_SECONDS, askInChat, askAcknowledged, askStillBusy, registerChatLater } from "./ask-chat";
import { registerAskOwnKey, unregisterAskOwnKey } from "./ask-ziffr-hook";
import { cannotAnswerHere } from "./chat-router";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  unregisterAskOwnKey(); registerChatLater(undefined as never);
  Object.assign(gate, { plan: true, key: true, installation: true });
  for (const c of cleanups.splice(0)) await c();
});

const QUESTION = "What should we focus on next quarter given everything that happened lately";
async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const ann = await w.person("member");
  const sent: string[] = [];
  const later = async (replies: { text: string }[]) => { for (const r of replies) sent.push(r.text); };
  return { w, ann, actor: w.actor(ann, "member"), sent, later };
}
const answering = (text = "Because of the seasons.") => { const hook = vi.fn(async (input: unknown) => { void input; return { kind: "answered" as const, text }; }); registerAskOwnKey(hook); return hook; };

describe("askInChat", () => {
  it("acknowledges at once, then sends the answer, passing only the allowed fields", async () => {
    const s = await setup();
    const hook = answering();
    const long = `${QUESTION} ${"x".repeat(400)}`;
    expect(await askInChat(s.actor, "telegram", long, s.later)).toEqual([]);
    expect(s.sent).toEqual([askAcknowledged("en"), "Because of the seasons."]);
    expect(hook).toHaveBeenCalledTimes(1);
    expect(hook.mock.calls[0][0]).toEqual({ actor: s.actor, workspaceId: s.w.id, question: long.slice(0, 300), app: "telegram" });
    expect(Object.keys(hook.mock.calls[0][0] as object).sort()).toEqual(["actor", "app", "question", "workspaceId"]);
  });

  it("offers no proposal for a message that had to be cut: the checks would only see the cut text", async () => {
    const s = await setup();
    const hook = answering();
    const show = vi.fn(async () => {});
    const source = { app: "telegram" as const, conversationId: "c1", messageId: "m1" };
    await askInChat(s.actor, "telegram", `${QUESTION} ${"x".repeat(400)}`, s.later, { source, show });
    expect(hook.mock.calls[0][0]).not.toHaveProperty("source");
    await askInChat(s.actor, "telegram", QUESTION, s.later, { source, show });
    expect(hook.mock.calls[1][0]).toHaveProperty("source", source);
  });

  it("does not show a prepared proposal to a person who was blocked while the model worked", async () => {
    const s = await setup();
    const { data: ws } = await db().from("workspaces").select("organisation_id").eq("id", s.w.id).single();
    const owner = await s.w.person("owner");
    registerAskOwnKey(async () => {
      await db().from("organisation_blocks").insert({ organisation_id: ws!.organisation_id, person_id: s.ann, blocked_by: owner });
      return { kind: "proposal" as const, proposalId: "00000000-0000-0000-0000-000000000000", summary: { text: "x", buttons: [] } as never, line: "x" };
    });
    cleanups.push(async () => { await db().from("organisation_blocks").delete().eq("person_id", s.ann); });
    const show = vi.fn(async () => {});
    await askInChat(s.actor, "telegram", QUESTION, s.later, { source: { app: "telegram", conversationId: "c1", messageId: "m1" }, show });
    expect(show).not.toHaveBeenCalled();
  });

  it("runs the work through the registered deferral, after the acknowledgement", async () => {
    const s = await setup();
    const hook = answering();
    const queued: (() => Promise<void>)[] = [];
    registerChatLater((work) => { queued.push(work); });
    expect(await askInChat(s.actor, "slack", QUESTION, s.later)).toEqual([]);
    expect(s.sent).toEqual([askAcknowledged("en")]);
    expect(hook).not.toHaveBeenCalled();
    await queued[0]();
    expect(s.sent).toEqual([askAcknowledged("en"), "Because of the seasons."]);
  });

  it("gives null (the fixed reply) without the add-on, a key, the Installation's switch, registered code, or a way to send later", async () => {
    const s = await setup();
    const hook = answering();
    for (const off of ["plan", "key", "installation"] as const) {
      gate[off] = false;
      expect(await askInChat(s.actor, "teams", QUESTION, s.later)).toBeNull();
      gate[off] = true;
    }
    expect(await askInChat(s.actor, "teams", QUESTION)).toBeNull();
    unregisterAskOwnKey();
    expect(await askInChat(s.actor, "teams", QUESTION, s.later)).toBeNull();
    expect(hook).not.toHaveBeenCalled();
    expect(s.sent).toEqual([]);
  });

  it("gives nothing to a person an Organisation Block holds", async () => {
    const s = await setup();
    const hook = answering();
    const { data: ws } = await db().from("workspaces").select("organisation_id").eq("id", s.w.id).single();
    const owner = await s.w.person("owner");
    await db().from("organisation_blocks").insert({ organisation_id: ws!.organisation_id, person_id: s.ann, blocked_by: owner });
    cleanups.push(async () => { await db().from("organisation_blocks").delete().eq("person_id", s.ann); });
    expect(await askInChat(s.actor, "slack", QUESTION, s.later)).toBeNull();
    expect(hook).not.toHaveBeenCalled();
    expect(s.sent).toEqual([]);
  });

  it("takes one question at a time per person: a second is told so, not queued, not counted, and the place is given back", async () => {
    const s = await setup();
    let release!: () => void;
    const hook = vi.fn(() => new Promise<{ kind: "answered"; text: string }>((resolve) => { release = () => resolve({ kind: "answered", text: "First." }); }));
    registerAskOwnKey(hook);
    const queued: (() => Promise<void>)[] = [];
    registerChatLater((work) => { queued.push(work); });
    expect(await askInChat(s.actor, "slack", QUESTION, s.later)).toEqual([]);
    const running = queued[0]();
    await vi.waitFor(() => expect(hook).toHaveBeenCalledTimes(1));
    // The same event again, or another question, while the first runs.
    expect(await askInChat(s.actor, "slack", QUESTION, s.later)).toEqual([{ text: askStillBusy("en"), buttons: [] }]);
    expect(await askInChat(s.actor, "slack", "Und was ist mit nächstem Jahr, wenn wir das alles bedenken?", s.later)).toEqual([{ text: askStillBusy("de"), buttons: [] }]);
    expect(hook).toHaveBeenCalledTimes(1);
    release();
    await running;
    expect(s.sent).toEqual([askAcknowledged("en"), "First."]);
    // Free again after it finished.
    queued.length = 0;
    expect(await askInChat(s.actor, "slack", QUESTION, s.later)).toEqual([]);
    expect(queued.length).toBe(1);
    release = () => {};
    await db().from("ask_running").delete().eq("workspace_id", s.w.id);
  });

  it("gives the place back after an error and says it plainly, never with the provider's words", async () => {
    const s = await setup();
    registerAskOwnKey(async () => { throw new Error("sk-ant-SECRET provider body req_123"); });
    expect(await askInChat(s.actor, "telegram", QUESTION, s.later)).toEqual([]);
    // askWithOwnKey itself never throws: a failing hook is "not available", the same fixed reply as today.
    expect(s.sent).toEqual([askAcknowledged("en"), cannotAnswerHere("en")]);
    expect(JSON.stringify(s.sent)).not.toMatch(/SECRET|req_123/);
    answering();
    expect(await askInChat(s.actor, "telegram", QUESTION, s.later)).toEqual([]);
    expect(s.sent.at(-1)).toBe("Because of the seasons.");
  });

  it("sends the loop's own plain words for a cap, and the fixed reply where the loop says it is not available", async () => {
    const s = await setup();
    answering("You have used today's questions (30). They reset at midnight (Europe/Berlin).");
    await askInChat(s.actor, "slack", QUESTION, s.later);
    expect(s.sent.at(-1)).toMatch(/used today's questions/);
    registerAskOwnKey(async () => ({ kind: "not_available" }));
    await askInChat(s.actor, "slack", QUESTION, s.later);
    expect(s.sent.at(-1)).toBe(cannotAnswerHere("en"));
  });

  it("answers inline for WhatsApp, which sends inside its own window, and still holds the one place", async () => {
    const s = await setup();
    answering("Inline.");
    expect(await askInChat(s.actor, "whatsapp", QUESTION)).toEqual([{ text: "Inline.", buttons: [] }]);
    const { data } = await db().from("ask_running").select("person_id").eq("workspace_id", s.w.id);
    expect(data).toEqual([]);
  });

  it("lets a place older than the lease be taken again", async () => {
    const s = await setup();
    answering();
    await db().from("ask_running").insert({ workspace_id: s.w.id, person_id: s.ann, started_at: new Date(Date.now() - 120_000).toISOString() });
    expect(await askInChat(s.actor, "slack", QUESTION, s.later)).toEqual([]);
    expect(s.sent.at(-1)).toBe("Because of the seasons.");
  });

  it("keeps a later run's place when an earlier run, whose lease ran out, gives its own back", async () => {
    const s = await setup();
    const take = async () => (await db().rpc("ask_take_slot", { p_workspace: s.w.id, p_person: s.ann, p_lease_seconds: ASK_LEASE_SECONDS })).data as string | null;
    const a = await take();
    expect(a).toBeTruthy();
    await db().from("ask_running").update({ started_at: new Date(Date.now() - 120_000).toISOString() }).eq("workspace_id", s.w.id);
    const b = await take();
    expect(b).toBeTruthy();
    expect(b).not.toBe(a);
    await db().rpc("ask_release_slot", { p_workspace: s.w.id, p_person: s.ann, p_started: a });
    const { data } = await db().from("ask_running").select("person_id").eq("workspace_id", s.w.id);
    expect(data).toHaveLength(1);
    expect(await take()).toBeNull();
    await db().rpc("ask_release_slot", { p_workspace: s.w.id, p_person: s.ann, p_started: b });
  });

  it("limits a chat question past the loop's own cap, which is what ends the run", () => {
    expect(ASK_HARD_LIMIT_MS).toBeGreaterThan(CAPS.wallMs);
    expect(ASK_LEASE_SECONDS * 1000).toBeGreaterThan(ASK_HARD_LIMIT_MS);
  });
});
