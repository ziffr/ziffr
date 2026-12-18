// The executor of Chat Proposals against the database (spec 0123, ticket 3; GLOSSARY: Chat Proposal, Undo): a confirmed proposal records
// values or takes one back through the core functions of the API, once, with words from the real outcome.
import { afterEach, describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { db } from "./db";
import { periodStart, shiftPeriod, JANUARY } from "./periods";
import { valuesOf, workspace, auditRowsOf } from "./test/db-fixtures";
import { confirmChatProposal, createChatProposal, openChatProposal, type ChatPress } from "./chat-proposals";
import { chatProposalExecutor } from "./chat-proposal-run";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const period = shiftPeriod(periodStart(new Date(), "month", JANUARY), "month", -1);
const press = (messageId: string, eventId = `e-${Math.random()}`): ChatPress => ({ app: "slack", conversationId: "D1", messageId, eventId });
const allow = async () => null;
const executor = chatProposalExecutor({ app: "slack", language: "en" });

async function setup(rule = "overwrite") {
  const w = await workspace("Chat run"); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const ann = await w.person("member");
  const m = await w.metric(owner, { submission_rule: rule });
  await w.token(m.id, ann);
  await w.share(m.id, ann);
  return { w, m, owner, ann, actor: w.actor(ann, "member") as Actor };
}
async function shown(actor: Actor, msg: string, kind: "record_values" | "undo_value", args: unknown, before: unknown = { items: [] }) {
  const made = await createChatProposal(actor, { app: "slack", conversationId: "D1", sourceMessageId: `s-${msg}`, kind, args, before, values: 1 } as never);
  if (!made.ok) throw new Error(made.words);
  expect(await openChatProposal(actor, made.id, msg)).toBe(true);
  return made.id;
}
const row = async (id: string) => (await db().from("chat_proposals").select("*").eq("id", id).single()).data!;
const rec = (slug: string, value: number) => ({ items: [{ metric: slug, period, value }] });

describe("the executor of Chat Proposals", () => {
  it("records a value through the core and says so in its own words", async () => {
    const { m, w, actor } = await setup();
    const id = await shown(actor, "m1", "record_values", rec(m.slug, 42), { items: [{ metric: m.slug, period, seen: "empty" }] });
    const a = await confirmChatProposal(actor, id, press("m1"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(true);
    expect(a.sentence).toContain("recorded");
    expect((await valuesOf(m.id)).map((v) => Number(v.value))).toEqual([42]);
    const r = await row(id);
    expect(r.state).toBe("confirmed");
    expect(JSON.stringify(r.result)).not.toContain("42");
    expect((await auditRowsOf(w.id, "ask_ziffr.proposal_confirmed")).length).toBe(1);
  });

  it("refuses a Metric the person may not see, ends refused and gives the reservation back", async () => {
    const { m, w } = await setup();
    const stranger = await w.person("member");
    const sa = w.actor(stranger, "member");
    const id = await shown(sa, "m1", "record_values", rec(m.slug, 1));
    const before = (await db().from("ask_usage_days").select("writes").eq("workspace_id", w.id).eq("person_id", stranger)).data ?? [];
    const a = await confirmChatProposal(sa, id, press("m1"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(false);
    expect(a.sentence).toMatch(/can't find/);
    expect((await row(id)).state).toBe("refused");
    expect((await valuesOf(m.id)).length).toBe(0);
    const after = (await db().from("ask_usage_days").select("writes").eq("workspace_id", w.id).eq("person_id", stranger)).data ?? [];
    expect(after.reduce((n, r) => n + Number(r.writes), 0)).toBeLessThanOrEqual(before.reduce((n, r) => n + Number(r.writes), 0));
  });

  it("refuses when the Metric was archived or the value changed since the summary", async () => {
    const { m, w, actor } = await setup();
    const a1 = await shown(actor, "m1", "record_values", rec(m.slug, 5), { items: [{ metric: m.slug, period, seen: "empty" }] });
    await w.value(m.id, period, 9);
    const r1 = await confirmChatProposal(actor, a1, press("m1"), { executor, chatWritesOn: allow });
    expect(r1.sentence).toContain("changed while you were deciding");
    expect((await row(a1)).state).toBe("refused");
    expect((await valuesOf(m.id)).map((v) => Number(v.value))).toEqual([9]);
    const a2 = await shown(actor, "m2", "record_values", rec(m.slug, 5));
    await w.patchMetric(m.id, { archived_at: new Date().toISOString() });
    const r2 = await confirmChatProposal(actor, a2, press("m2"), { executor, chatWritesOn: allow });
    expect(r2.ran).toBe(false);
    expect((await row(a2)).state).toBe("refused");
  });

  it("runs once: a live run is not run again, a taken-over run carries on after the last item taken", async () => {
    const { m, w, ann, actor } = await setup();
    const args = { items: [{ metric: m.slug, period, value: 3 }] };
    const id = await shown(actor, "m1", "record_values", args);
    // Claimed (running) but not finished: the state of a press whose answer was lost.
    const claim = await db().rpc("chat_proposal_claim", { p_id: id, p_workspace: w.id, p_person: ann, p_app: "slack", p_conversation: "D1", p_message: "m1", p_event: "ev-1" });
    expect(claim.error).toBeNull();
    const first = await executor.run(actor, args, id);
    expect(first.outcome).toBe("done");
    expect((await valuesOf(m.id)).length).toBe(1);
    // A live run (progress just made): another run does nothing.
    expect((await executor.run(actor, args, id)).outcome).toBe("busy");
    // Taken over after it went quiet: the item taken is not written again.
    await db().from("chat_proposal_progress").update({ progress_at: new Date(Date.now() - 120_000).toISOString() }).eq("proposal_id", id);
    const resumed = await executor.run(actor, args, id);
    expect(resumed.outcome).toBe("done");
    expect(resumed.sentence).toContain("recorded");
    expect((await valuesOf(m.id)).length).toBe(1);
  });

  it("takes a value back through the same path as the Undo of the API", async () => {
    const { m, actor } = await setup();
    const rid = await shown(actor, "m1", "record_values", rec(m.slug, 11));
    await confirmChatProposal(actor, rid, press("m1"), { executor, chatWritesOn: allow });
    expect((await valuesOf(m.id)).length).toBe(1);
    const uid = await shown(actor, "m2", "undo_value", { metric: m.slug, period });
    const a = await confirmChatProposal(actor, uid, press("m2"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(true);
    expect(a.sentence).toContain("Took back");
    expect((await valuesOf(m.id)).length).toBe(0);
    // Nothing left to take back: a plain refusal, nothing changed.
    const uid2 = await shown(actor, "m3", "undo_value", { metric: m.slug, period });
    const b = await confirmChatProposal(actor, uid2, press("m3"), { executor, chatWritesOn: allow });
    expect(b.ran).toBe(false);
    expect((await row(uid2)).state).toBe("refused");
  });
});
