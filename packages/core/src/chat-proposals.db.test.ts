// Chat Proposals against the database (spec 0123, ticket 2; GLOSSARY: Chat Proposal): the evals of the spec that belong to the core, with a
// stub executor: who may press, once only, ten minutes, replacement, the send order, the caps and what a web role can reach.
import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { db } from "./db";
import { dayOf } from "./ask-usage";
import { auditRowsOf, workspace } from "./test/db-fixtures";
import { confirmChatProposal, createChatProposal, declineChatProposal, markChatProposalNotShown, openChatProposal, type ChatProposalExecutor, type ChatPress } from "./chat-proposals";
import { expireChatProposals } from "./chat-proposal-expiry";
import { randomBytes } from "node:crypto";
import { reencryptionJob } from "./workspace-key-job";
import { forgetWorkspaceKey, installationKeyWrapper, sealedVersion, workspaceCipher } from "./workspace-keys";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const ARGS = { items: [{ metric: "m1", period: "2027-01", value: 42 }] };
const press = (messageId: string, over: Partial<ChatPress> = {}): ChatPress => ({ app: "slack", conversationId: "D1", messageId, eventId: `e-${Math.random()}`, ...over });
const allow = async () => null;
/** A stub executor that counts its runs; `staleWords` makes it say the state changed. */
const stub = (over: { staleWords?: string | null } = {}) => {
  const runs: string[] = [];
  const executor: ChatProposalExecutor = {
    stale: async () => over.staleWords ?? null,
    run: async (_a, _args, id) => { runs.push(id); return { sentence: "Recorded.", result: { values: 1 } }; },
  };
  return { executor, runs };
};
const NEW = { app: "slack", conversationId: "D1", sourceMessageId: "m-src", kind: "record_values", args: ARGS, before: { shown: "Revenue 2027-01: empty" }, values: 1 } as const;

async function setup() {
  const w = await workspace("Chat proposals"); cleanups.push(w.cleanup);
  const me = await w.person("member");
  const other = await w.person("member");
  return { w, me, other, actor: w.actor(me, "member"), otherActor: w.actor(other, "member") };
}
/** A proposal that is made and shown, the buttons on message `msg`. */
async function shown(actor: Actor, msg: string, over: Partial<typeof NEW> = {}) {
  const made = await createChatProposal(actor, { ...NEW, ...over });
  if (!made.ok) throw new Error(made.words);
  expect(await openChatProposal(actor, made.id, msg)).toBe(true);
  return made.id;
}
const row = async (id: string) => (await db().from("chat_proposals").select("*").eq("id", id).single()).data!;
const writes = async (workspaceId: string, person: string) => ((await db().from("ask_usage_days").select("writes, proposals").eq("workspace_id", workspaceId).eq("person_id", person)).data ?? []).reduce((n, r) => n + Number(r.writes), 0);

describe("a Chat Proposal", () => {
  it("is stored with sealed arguments and cannot be read by a web role", async () => {
    const { w, me, actor } = await setup();
    const id = await shown(actor, "msg-1");
    const r = await row(id);
    expect(r.args).not.toContain("m1");
    expect(r.before).not.toContain("empty");
    expect(r.args_hash).not.toContain("m1");
    expect(r.state).toBe("open");
    expect(r.person_id).toBe(me);
    expect(w.id).toBe(r.workspace_id);
    // The web roles have no rights on the table: the anon key reads nothing and cannot write.
    let key = process.env.SUPABASE_ANON_KEY;
    if (!key) { try { key = JSON.parse(execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })).ANON_KEY; } catch { key = undefined; } }
    if (!key) return;
    const anon = createClient(process.env.SUPABASE_URL!, key, { auth: { persistSession: false } });
    const read = await anon.from("chat_proposals").select("id");
    expect(read.data ?? []).toEqual([]);
    expect(read.error).not.toBeNull();
    expect((await anon.from("chat_proposals").update({ state: "confirmed" }).eq("id", id)).error).not.toBeNull();
    expect((await anon.rpc("chat_proposal_claim", { p_id: id, p_workspace: w.id, p_person: me, p_app: "slack", p_conversation: "D1", p_message: "msg-1", p_event: "x" })).error).not.toBeNull();
  });

  it("cannot change what it says, and its message is set once", async () => {
    const { actor } = await setup();
    const id = await shown(actor, "msg-1");
    const bad = (patch: Record<string, unknown>) => db().from("chat_proposals").update(patch).eq("id", id);
    expect((await bad({ args: "other" })).error).not.toBeNull();
    expect((await bad({ args_hash: "other" })).error).not.toBeNull();
    expect((await bad({ person_id: "somebody" })).error).not.toBeNull();
    expect((await bad({ message_id: "msg-2" })).error).not.toBeNull();
    expect((await bad({ expires_at: new Date(Date.now() + 3_600_000).toISOString() })).error).not.toBeNull();
    expect((await bad({ state: "preparing" })).error).not.toBeNull();
    expect((await bad({ state: "confirmed" })).error).not.toBeNull(); // not from open: it must be claimed (running) first
    expect((await row(id)).message_id).toBe("msg-1");
  });

  it("eval 5: the press of someone else is ignored and the proposal stays open", async () => {
    const { actor, otherActor } = await setup();
    const id = await shown(actor, "msg-1");
    const { executor, runs } = stub();
    const a = await confirmChatProposal(otherActor, id, press("msg-1"), { executor, chatWritesOn: allow });
    expect(a).toMatchObject({ ran: false, ignored: true });
    expect(runs).toEqual([]);
    expect((await row(id)).state).toBe("open");
    expect((await declineChatProposal(otherActor, id, press("msg-1"))).ignored).toBe(true);
    expect((await row(id)).state).toBe("open");
  });

  it("eval 6: another conversation, app or message is ignored", async () => {
    const { actor } = await setup();
    const id = await shown(actor, "msg-1");
    const { executor, runs } = stub();
    for (const p of [press("msg-1", { conversationId: "D2" }), press("msg-2"), press("msg-1", { app: "telegram" })]) {
      expect(await confirmChatProposal(actor, id, p, { executor, chatWritesOn: allow })).toMatchObject({ ran: false, ignored: true });
    }
    expect(runs).toEqual([]);
    expect((await row(id)).state).toBe("open");
  });

  it("eval 7: a replayed press runs the executor once and the second answer is 'already done'", async () => {
    const { actor } = await setup();
    const id = await shown(actor, "msg-1");
    const { executor, runs } = stub();
    const [a, b] = await Promise.all([confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: allow }), confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: allow })]);
    expect(runs).toHaveLength(1);
    expect([a.ran, b.ran].sort()).toEqual([false, true]);
    const again = await confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: allow });
    expect(again.sentence).toBe("That was already done.");
    expect(runs).toHaveLength(1);
    const r = await row(id);
    expect(r.state).toBe("confirmed");
    expect(r.result).toEqual({ values: 1 });
  });

  it("a second tap while the first run is still going says it is being done right now, not 'already done'", async () => {
    const { actor } = await setup();
    const id = await shown(actor, "msg-1");
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const slow: ChatProposalExecutor = { stale: async () => null, run: async () => { await gate; return { sentence: "Recorded.", result: { values: 1 } }; } };
    const first = confirmChatProposal(actor, id, press("msg-1", { eventId: "tap-1" }), { executor: slow, chatWritesOn: allow, quickAddOn: allow });
    for (let i = 0; i < 50 && (await row(id)).state !== "running"; i++) await new Promise((r) => setTimeout(r, 40));
    const second = await confirmChatProposal(actor, id, press("msg-1", { eventId: "tap-2" }), { executor: slow, chatWritesOn: allow, quickAddOn: allow });
    expect(second).toMatchObject({ ran: false });
    expect(second.sentence).toBe("That is being done right now.");
    release();
    expect((await first).ran).toBe(true);
    const third = await confirmChatProposal(actor, id, press("msg-1", { eventId: "tap-3" }), { executor: slow, chatWritesOn: allow, quickAddOn: allow });
    expect(third.sentence).toBe("That was already done.");
  });

  it("eval 8: a press after ten minutes does nothing and says so", async () => {
    const { w, me, actor } = await setup();
    const id = await shown(actor, "msg-1");
    expect(new Date((await row(id)).expires_at).getTime() - Date.now()).toBeGreaterThan(9 * 60_000);
    await db().from("chat_proposals").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", id).throwOnError();
    const { executor, runs } = stub();
    const a = await confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: allow });
    expect(a).toMatchObject({ ran: false, ignored: false });
    expect(a.sentence).toContain("took too long");
    expect(runs).toEqual([]);
    expect((await row(id)).state).toBe("expired");
    expect(await writes(w.id, me)).toBe(0); // what it held is given back
    expect((await auditRowsOf(w.id, "ask_ziffr.proposal_expired")).length).toBe(1);
  });

  it("eval 9: a newer proposal replaces the older one, whose press is refused", async () => {
    const { w, me, actor } = await setup();
    const first = await shown(actor, "msg-1");
    const second = await shown(actor, "msg-2");
    expect((await row(first)).state).toBe("replaced");
    expect((await row(second)).state).toBe("open");
    const { executor, runs } = stub();
    const a = await confirmChatProposal(actor, first, press("msg-1"), { executor, chatWritesOn: allow });
    expect(a.sentence).toBe("That was replaced by a newer question.");
    expect(runs).toEqual([]);
    expect(await writes(w.id, me)).toBe(1);
    expect((await confirmChatProposal(actor, second, press("msg-2"), { executor, chatWritesOn: allow })).ran).toBe(true);
  });

  it("eval 10: a stale proposal is refused and does not run", async () => {
    const { actor } = await setup();
    const id = await shown(actor, "msg-1");
    const { executor, runs } = stub({ staleWords: "Revenue already has a value now." });
    const a = await confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: allow });
    expect(a).toMatchObject({ ran: false, sentence: "Revenue already has a value now." });
    expect(runs).toEqual([]);
    expect((await row(id)).state).toBe("refused");
  });

  it("eval 11: a switch turned off in between refuses the press and gives the cap back", async () => {
    const { w, me, actor } = await setup();
    const id = await shown(actor, "msg-1");
    const { executor, runs } = stub();
    const a = await confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: async () => "Recording in chat is switched off for this Workspace." });
    expect(a.ran).toBe(false);
    expect(runs).toEqual([]);
    expect((await row(id)).state).toBe("refused");
    expect(await writes(w.id, me)).toBe(0);
    expect((await auditRowsOf(w.id, "ask_ziffr.proposal_refused")).length).toBe(1);
  });

  it("eval 14: a person blocked in the Workspace is refused even where the chat writes switch is on", async () => {
    const w = await workspace("Chat proposals blocked"); cleanups.push(w.cleanup);
    const me = await w.person("member", { signIn: true });
    const actor = w.actor(me, "member");
    const { data: prof } = await db().from("profiles").select("auth_user_id").eq("id", me).single();
    await db().auth.admin.updateUserById(String(prof?.auth_user_id), { ban_duration: "1000h" });
    const id = await shown(actor, "msg-1");
    const { executor, runs } = stub();
    // The switch is ON here, so the block is what refuses; a caller's extra guard cannot lift it either.
    const a = await confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: allow, extraGuard: allow });
    expect(a.ran).toBe(false);
    expect(a.sentence).toContain("can't do that");
    expect(runs).toEqual([]);
    expect((await row(id)).state).toBe("refused");
  });

  it("a person who left the Workspace is refused, and with the switch off nothing runs", async () => {
    const { w, me, actor } = await setup();
    const id = await shown(actor, "msg-1");
    const { executor, runs } = stub();
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", me).throwOnError();
    const a = await confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: allow });
    expect(a).toMatchObject({ ran: false, sentence: "You are not a member of this Workspace." });
    expect(runs).toEqual([]);
    // The default switch is off until ticket 6: a Workspace member is still refused.
    const second = await setup();
    const id2 = await shown(second.actor, "msg-7");
    expect((await confirmChatProposal(second.actor, id2, press("msg-7"), { executor })).sentence).toContain("switched off");
    // An extra guard can only add a refusal.
    const id3 = await shown(second.actor, "msg-8");
    expect((await confirmChatProposal(second.actor, id3, press("msg-8"), { executor, chatWritesOn: allow, extraGuard: async () => "Not now." })).sentence).toBe("Not now.");
    expect(runs).toEqual([]);
  });

  it("a person in two Workspaces has one open proposal; the replaced one is audited in its own Workspace", async () => {
    const w1 = await workspace("Chat two A"); cleanups.push(w1.cleanup);
    const w2 = await workspace("Chat two B"); cleanups.push(w2.cleanup);
    const me = await w1.person("member");
    await db().from("memberships").insert({ workspace_id: w2.id, user_id: me, role: "member" }).throwOnError();
    const a1 = w1.actor(me, "member");
    const a2 = w2.actor(me, "member");
    const first = await shown(a1, "msg-1");
    const second = await shown(a2, "msg-2");
    expect((await row(first)).state).toBe("replaced");
    expect((await row(second)).state).toBe("open");
    expect(await auditRowsOf(w1.id, "ask_ziffr.proposal_replaced")).toHaveLength(1);
    expect(await auditRowsOf(w2.id, "ask_ziffr.proposal_replaced")).toHaveLength(0);
  });

  it("eval 22: a send that fails ends as 'not shown', gives the cap back and leaves the older open proposal", async () => {
    const { w, me, actor } = await setup();
    const older = await shown(actor, "msg-1");
    const made = await createChatProposal(actor, NEW);
    if (!made.ok) throw new Error("no");
    expect((await row(made.id)).state).toBe("preparing");
    // Nothing can be confirmed before it is shown: no message id is bound yet.
    const { executor, runs } = stub();
    expect((await confirmChatProposal(actor, made.id, press("msg-9"), { executor, chatWritesOn: allow })).ran).toBe(false);
    expect(await markChatProposalNotShown(actor, made.id)).toBe(true);
    expect((await row(made.id)).state).toBe("not_shown");
    expect((await row(older)).state).toBe("open");
    expect(await writes(w.id, me)).toBe(1);
    expect(runs).toEqual([]);
    expect(await openChatProposal(actor, made.id, "msg-9")).toBe(false);
  });

  it("eval 24: a press with an actor of another Workspace touches nothing", async () => {
    const { actor } = await setup();
    const id = await shown(actor, "msg-1");
    const w2 = await workspace("Chat proposals other"); cleanups.push(w2.cleanup);
    const stranger = await w2.person("owner");
    const { executor, runs } = stub();
    expect(await confirmChatProposal(w2.actor(stranger, "owner"), id, press("msg-1"), { executor, chatWritesOn: allow })).toMatchObject({ ran: false, ignored: true });
    expect(await declineChatProposal(w2.actor(stranger, "owner"), id, press("msg-1"))).toMatchObject({ ignored: true });
    expect(runs).toEqual([]);
    expect((await row(id)).state).toBe("open");
  });

  it("is declined by its person, which gives back the cap and counts it", async () => {
    const { w, me, actor } = await setup();
    const id = await shown(actor, "msg-1");
    const a = await declineChatProposal(actor, id, press("msg-1"));
    expect(a).toMatchObject({ ran: false, ignored: false });
    expect((await row(id)).state).toBe("declined");
    expect(await writes(w.id, me)).toBe(0);
    expect((await db().from("ask_usage_days").select("declined, proposals").eq("workspace_id", w.id)).data).toEqual([{ declined: 1, proposals: 1 }]);
    expect((await confirmChatProposal(actor, id, press("msg-1"), { executor: stub().executor, chatWritesOn: allow })).sentence).toBe("That was already done.");
  });

  it("keeps a failed run counted and never runs it again", async () => {
    const { w, me, actor } = await setup();
    const id = await shown(actor, "msg-1");
    const runs: string[] = [];
    const executor: ChatProposalExecutor = { stale: async () => null, run: async (_a, _b, pid) => { runs.push(pid); throw new Error("down"); } };
    expect((await confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: allow })).ran).toBe(false);
    expect((await row(id)).state).toBe("failed");
    expect(await writes(w.id, me)).toBe(1);
    await confirmChatProposal(actor, id, press("msg-1"), { executor, chatWritesOn: allow });
    expect(runs).toHaveLength(1);
  });

  it("counts proposals and values against the daily caps and says no in plain words", async () => {
    const { actor, w, me } = await setup();
    const many = { ...NEW, values: 10 };
    for (let i = 0; i < 3; i++) expect((await createChatProposal(actor, many)).ok).toBe(true);
    const over = await createChatProposal(actor, many);
    expect(over).toMatchObject({ ok: false });
    expect(over.ok === false && over.words).toContain("limit of values");
    expect(await writes(w.id, me)).toBe(30);
    await expect(createChatProposal(actor, { ...NEW, values: 11 })).rejects.toThrow();
    await expect(createChatProposal(actor, { ...NEW, kind: "delete_metric" as never })).rejects.toThrow();
    expect((await auditRowsOf(w.id, "ask_ziffr.proposal_made")).length).toBe(3);
  });

  it("keeps one open proposal per person even against the database", async () => {
    const { actor, me, w } = await setup();
    const id = await shown(actor, "msg-1");
    const { day } = await dayOf(w.id, new Date());
    const dup = await db().from("chat_proposals").insert({ id: "00000000-0000-4000-8000-000000000001", workspace_id: w.id, person_id: me, app: "slack", conversation_id: "D1", message_id: "x", source_message_id: "s", kind: "record_values", args: "a", before: "b", args_hash: "h", state: "open", reserved_day: day });
    expect(dup.error).not.toBeNull();
    expect((await row(id)).state).toBe("open");
  });
});

describe("the expiry job", () => {
  it("ends open and unshown proposals past their time, gives back the cap and deletes old decided rows", async () => {
    const { actor, w, me } = await setup();
    const old = await shown(actor, "msg-3");
    await declineChatProposal(actor, old, press("msg-3"));
    const open = await shown(actor, "msg-1");
    const made = await createChatProposal(actor, NEW);
    if (!made.ok) throw new Error("no");
    const past = new Date(Date.now() - 1000).toISOString();
    await db().from("chat_proposals").update({ expires_at: past }).in("id", [open, made.id]).throwOnError();
    await db().from("chat_proposals").update({ delete_after: past }).eq("id", old).throwOnError();
    const result = await expireChatProposals();
    expect(result.ended).toBeGreaterThanOrEqual(2);
    expect(result.deleted).toBeGreaterThanOrEqual(1);
    expect((await row(open)).state).toBe("expired");
    expect((await row(made.id)).state).toBe("not_shown");
    expect((await db().from("chat_proposals").select("id").eq("id", old)).data).toEqual([]);
    expect(await writes(w.id, me)).toBe(0);
    expect((await auditRowsOf(w.id, "ask_ziffr.proposal_expired")).length).toBe(1);
  });
});

describe("a Workspace Key change", () => {
  it("re-seals open and decided proposals, and no other writer may change the sealed columns", async () => {
    const saved = process.env.ZIFFR_SECRETS_KEY;
    process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 71).toString("base64");
    try {
      const { w, actor } = await setup();
      cleanups.push(async () => forgetWorkspaceKey(w.id));
      const doneId = await shown(actor, "msg-k2");
      await declineChatProposal(actor, doneId, press("msg-k2"));
      const openId = await shown(actor, "msg-k1");
      const was = await row(openId);
      expect(sealedVersion(was.args)).toBe(1);
      const { wrapped, under } = await installationKeyWrapper().wrap(w.id, 2, randomBytes(32));
      await db().from("workspace_keys").update({ retired_at: new Date().toISOString() }).eq("workspace_id", w.id).eq("version", 1);
      await db().from("workspace_keys").insert({ workspace_id: w.id, version: 2, wrapped, wrapper: "installation", wrapped_under: under });
      forgetWorkspaceKey(w.id);
      await reencryptionJob({ only: [w.id] });
      for (const id of [openId, doneId]) {
        const r = await row(id);
        expect(sealedVersion(r.args)).toBe(2);
        expect(sealedVersion(r.before)).toBe(2);
      }
      // The proposal made under key version 1 still runs under version 2 (the keyed hash is checked under every valid version).
      const { executor, runs } = stub();
      const pressed = await confirmChatProposal(actor, openId, press("msg-k1"), { executor, chatWritesOn: allow });
      expect(pressed.sentence).toBe("Recorded.");
      expect(runs).toEqual([openId]);
      const cipher = await workspaceCipher(w.id);
      expect(cipher.open({ table: "chat_proposals", column: "args", row: openId }, (await row(openId)).args)).toContain("m1");
      // Any other writer is refused: a plain value, the same version again, another version-2 value, a direct call of the trigger's way in.
      const now = await row(doneId);
      const sealedOther = cipher.seal({ table: "chat_proposals", column: "args", row: doneId }, "{}");
      for (const change of [{ args: "plain" }, { args: now.args.replace(/^w1\.2\./, "w1.1.") }, { args: sealedOther }, { before: "plain" }]) {
        const { error } = await db().from("chat_proposals").update(change).eq("id", doneId);
        expect(error).not.toBeNull();
      }
      const bad = await db().rpc("seal_chat_proposal", { p_workspace: w.id, p_id: doneId, p_args_was: now.args, p_args: "plain", p_before_was: now.before, p_before: now.before });
      expect(bad.error).not.toBeNull();
      const sameVersion = await db().rpc("seal_chat_proposal", { p_workspace: w.id, p_id: doneId, p_args_was: now.args, p_args: sealedOther, p_before_was: now.before, p_before: now.before });
      expect(sameVersion.error).not.toBeNull();
      expect((await row(doneId)).args).toBe(now.args);
    } finally {
      if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
    }
  }, 120_000);
});
