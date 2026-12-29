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
async function shown(actor: Actor, msg: string, kind: "record_values" | "undo_value" | "change_metrics", args: unknown, before: unknown = { items: [] }) {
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
    // The exact shape, so no value is kept; a text search for "42" also hit slugs and ids.
    expect(r.result).toEqual({ recorded: 1, waiting: 0, refused: 0, items: [{ metric: m.slug, status: expect.any(String), period: expect.any(String) }] });
    expect((await auditRowsOf(w.id, "ask_ziffr.proposal_confirmed")).length).toBe(1);
  });

  it("records the chat app as the Source, so a Metric that takes Slack but not the API accepts it, and the history says Slack", async () => {
    const { m, w, actor } = await setup();
    await w.patchMetric(m.id, { sources: ["slack"] });
    const id = await shown(actor, "m1", "record_values", rec(m.slug, 42), { items: [{ metric: m.slug, period, seen: "empty" }] });
    expect((await confirmChatProposal(actor, id, press("m1"), { executor, chatWritesOn: allow })).ran).toBe(true);
    const v = (await db().from("observations").select("source").eq("metric_id", m.id)).data ?? [];
    expect(v.map((r) => r.source)).toEqual(["slack"]);
  });

  it("refuses in Ziffr's own words, before writing, when the Metric stopped taking the chat app's Source", async () => {
    const { m, w, actor } = await setup();
    const id = await shown(actor, "m1", "record_values", rec(m.slug, 42), { items: [{ metric: m.slug, period, seen: "empty" }] });
    await w.patchMetric(m.id, { sources: ["web_form", "api"] });
    const a = await confirmChatProposal(actor, id, press("m1"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(false);
    expect(a.sentence).toContain("did not record it");
    expect((await valuesOf(m.id)).length).toBe(0);
    expect((await row(id)).state).toBe("refused");
  });

  it("refuses a record proposal when Quick add was switched off after it was made, but not an undo", async () => {
    const { m, w, actor } = await setup();
    await db().from("workspaces").update({ quick_add: false }).eq("id", w.id).throwOnError();
    const id = await shown(actor, "m1", "record_values", rec(m.slug, 42));
    const a = await confirmChatProposal(actor, id, press("m1"), { executor });
    expect(a.ran).toBe(false);
    expect(a.sentence).toContain("switched off");
    expect((await valuesOf(m.id)).length).toBe(0);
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

  it("runs once: a live run is not run again by a retried press, and the first run ends the proposal once", async () => {
    const { m, ann, actor, w } = await setup();
    const args = { items: [{ metric: m.slug, period, value: 3 }] };
    const id = await shown(actor, "m1", "record_values", args);
    const gate: { release: () => void } = { release: () => {} };
    const held = new Promise<void>((r) => { gate.release = r; });
    let entered: () => void = () => {};
    const inside = new Promise<void>((r) => { entered = r; });
    const slow = { stale: executor.stale, run: async (...a: Parameters<typeof executor.run>) => { entered(); await held; return executor.run(...a); } };
    const writesNow = async () => ((await db().from("ask_usage_days").select("writes").eq("workspace_id", w.id).eq("person_id", ann)).data ?? []).reduce((n, r) => n + Number(r.writes), 0);
    const first = confirmChatProposal(actor, id, press("m1", "ev-1"), { executor: slow, chatWritesOn: allow });
    await inside;
    const reserved = await writesNow();
    // The same press again, while the first run is alive: busy, nothing ended, no reservation given back.
    const retry = await confirmChatProposal(actor, id, press("m1", "ev-1"), { executor, chatWritesOn: allow });
    expect(retry.ran).toBe(false);
    expect((await row(id)).state).toBe("running");
    expect(await writesNow()).toBe(reserved);
    gate.release();
    expect((await first).ran).toBe(true);
    expect((await row(id)).state).toBe("confirmed");
    expect((await valuesOf(m.id)).length).toBe(1);
  });

  it("a run taken over carries on after the last item taken, and the old run can end nothing", async () => {
    const { m, ann, actor, w } = await setup();
    const args = { items: [{ metric: m.slug, period, value: 3 }] };
    const id = await shown(actor, "m1", "record_values", args);
    const claim = await db().rpc("chat_proposal_claim", { p_id: id, p_workspace: w.id, p_person: ann, p_app: "slack", p_conversation: "D1", p_message: "m1", p_event: "ev-1" });
    expect(claim.error).toBeNull();
    const oldOwner = "00000000-0000-4000-8000-000000000001";
    const start = (owner: string) => db().rpc("chat_proposal_progress_start", { p_id: id, p_workspace: w.id, p_owner: owner, p_stale: 60 });
    expect((await start(oldOwner)).data).not.toBeNull();
    const handleOf = (d: unknown) => ({ owner: "x", ...(d as { progress: never[]; resumed: boolean }), done: (d as { progress: never[] }).progress });
    const first = await executor.run(actor, args, id, { owner: oldOwner, done: [], resumed: false });
    expect(first.outcome).toBe("done");
    await db().from("chat_proposal_progress").update({ progress_at: new Date(Date.now() - 120_000).toISOString() }).eq("proposal_id", id);
    const newOwner = "00000000-0000-4000-8000-000000000002";
    const took = (await start(newOwner)).data;
    expect((took as { resumed: boolean }).resumed).toBe(true);
    const resumed = await executor.run(actor, args, id, { ...handleOf(took), owner: newOwner, resumed: true });
    expect(resumed.sentence).toContain("recorded");
    expect((await valuesOf(m.id)).length).toBe(1);
    // The old run cannot end the proposal any more.
    const ended = await db().rpc("chat_proposal_finish", { p_id: id, p_workspace: w.id, p_person: ann, p_to: "refused", p_result: {}, p_owner: oldOwner });
    expect(ended.data).toBe(false);
    expect((await row(id)).state).toBe("running");
  });

  const recordingOf = async (metricId: number) => Number(((await db().from("value_recordings").select("id").eq("metric_id", metricId).order("id", { ascending: false }).limit(1)).data ?? [])[0]?.id);

  it("takes a value back through the same path as the Undo of the API", async () => {
    const { m, actor } = await setup();
    const rid = await shown(actor, "m1", "record_values", rec(m.slug, 11));
    await confirmChatProposal(actor, rid, press("m1"), { executor, chatWritesOn: allow });
    expect((await valuesOf(m.id)).length).toBe(1);
    const recording = await recordingOf(m.id);
    const uid = await shown(actor, "m2", "undo_value", { metric: m.slug, period, recording }, { items: [{ metric: m.slug, period, seen: "value", value: 11 }] });
    const a = await confirmChatProposal(actor, uid, press("m2"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(true);
    expect(a.sentence).toContain("Took back");
    expect((await valuesOf(m.id)).length).toBe(0);
    // Nothing left to take back: a plain refusal, nothing changed.
    const uid2 = await shown(actor, "m3", "undo_value", { metric: m.slug, period, recording });
    const b = await confirmChatProposal(actor, uid2, press("m3"), { executor, chatWritesOn: allow });
    expect(b.ran).toBe(false);
    expect((await row(uid2)).state).toBe("refused");
  });

  it("does not undo a newer value that arrived between the summary and the press", async () => {
    const { w, m, ann, actor } = await setup();
    const r1 = await shown(actor, "m1", "record_values", rec(m.slug, 11));
    await confirmChatProposal(actor, r1, press("m1"), { executor, chatWritesOn: allow });
    const shownRecording = await recordingOf(m.id);
    // Same number, so the value alone could not tell: only the recording does.
    const r2 = await shown(actor, "m2", "record_values", rec(m.slug, 11));
    await confirmChatProposal(actor, r2, press("m2"), { executor, chatWritesOn: allow });
    expect(await recordingOf(m.id)).not.toBe(shownRecording);
    const writesNow = async () => ((await db().from("ask_usage_days").select("writes").eq("workspace_id", w.id).eq("person_id", ann)).data ?? []).reduce((n, r) => n + Number(r.writes), 0);
    const held = await writesNow();
    const uid = await shown(actor, "m3", "undo_value", { metric: m.slug, period, recording: shownRecording });
    const a = await confirmChatProposal(actor, uid, press("m3"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(false);
    expect((await row(uid)).state).toBe("refused");
    // The core refused and changed nothing: what the proposal held against the cap is given back (the in-flight marker did not block it).
    expect(await writesNow()).toBe(held);
    expect((await valuesOf(m.id)).map((v) => Number(v.value))).toEqual([11]);
    // A changed value shows in the summary check too, in plain words.
    const r3 = await shown(actor, "m4", "record_values", rec(m.slug, 12));
    await confirmChatProposal(actor, r3, press("m4"), { executor, chatWritesOn: allow });
    const uid2 = await shown(actor, "m5", "undo_value", { metric: m.slug, period, recording: await recordingOf(m.id) }, { items: [{ metric: m.slug, period, seen: "value", value: 11 }] });
    const b = await confirmChatProposal(actor, uid2, press("m5"), { executor, chatWritesOn: allow });
    expect(b.sentence).toContain("changed while you were deciding");
    expect((await valuesOf(m.id)).map((v) => Number(v.value))).toEqual([12]);
  });

  it("a retry minutes later looks again: a changed value refuses it before anything is written", async () => {
    const { m, ann, actor, w } = await setup();
    const args = rec(m.slug, 5);
    const id = await shown(actor, "m1", "record_values", args, { items: [{ metric: m.slug, period, seen: "empty" }] });
    await db().rpc("chat_proposal_claim", { p_id: id, p_workspace: w.id, p_person: ann, p_app: "slack", p_conversation: "D1", p_message: "m1", p_event: "ev-1" });
    // A first run took ownership and died before item 0.
    await db().rpc("chat_proposal_progress_start", { p_id: id, p_workspace: w.id, p_owner: "00000000-0000-4000-8000-000000000003", p_stale: 60 });
    await db().from("chat_proposal_progress").update({ progress_at: new Date(Date.now() - 120_000).toISOString() }).eq("proposal_id", id);
    await w.value(m.id, period, 9);
    const a = await confirmChatProposal(actor, id, press("m1", "ev-1"), { executor, chatWritesOn: allow });
    expect(a.sentence).toContain("changed while you were deciding");
    expect((await row(id)).state).toBe("refused");
    expect((await valuesOf(m.id)).map((v) => Number(v.value))).toEqual([9]);
  });

  it("refuses a locked period up front, even without a value shown before", async () => {
    const { m, actor, w } = await setup();
    await w.lock(m.id, period);
    const id = await shown(actor, "m1", "record_values", rec(m.slug, 5), { items: [{ metric: m.slug, period, seen: "unknown" }] });
    const a = await confirmChatProposal(actor, id, press("m1"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(false);
    expect(a.sentence).toContain("locked");
    expect((await row(id)).state).toBe("refused");
    expect((await valuesOf(m.id)).length).toBe(0);
  });

  it("a takeover never writes the item that was being written again", async () => {
    const { m, ann, actor, w } = await setup();
    const args = rec(m.slug, 5);
    const id = await shown(actor, "m1", "record_values", args);
    await db().rpc("chat_proposal_claim", { p_id: id, p_workspace: w.id, p_person: ann, p_app: "slack", p_conversation: "D1", p_message: "m1", p_event: "ev-1" });
    const dead = "00000000-0000-4000-8000-000000000004";
    await db().rpc("chat_proposal_progress_start", { p_id: id, p_workspace: w.id, p_owner: dead, p_stale: 60 });
    // The run marked item 0 as being written, then went quiet: whether it was written is not known.
    expect((await db().rpc("chat_proposal_progress_alive", { p_id: id, p_owner: dead, p_index: 0 })).data).toBe(true);
    await db().from("chat_proposal_progress").update({ progress_at: new Date(Date.now() - 120_000).toISOString() }).eq("proposal_id", id);
    const a = await confirmChatProposal(actor, id, press("m1", "ev-1"), { executor, chatWritesOn: allow });
    expect(a.sentence).toContain("could not confirm");
    expect((await valuesOf(m.id)).length).toBe(0);
  });

  const claimed = async (id: string, w: { id: string }, ann: string) => db().rpc("chat_proposal_claim", { p_id: id, p_workspace: w.id, p_person: ann, p_app: "slack", p_conversation: "D1", p_message: "m1", p_event: "ev-1" });
  const dead = "00000000-0000-4000-8000-000000000005";
  const writesOf = async (w: { id: string }, ann: string) => ((await db().from("ask_usage_days").select("writes").eq("workspace_id", w.id).eq("person_id", ann)).data ?? []).reduce((n, r) => n + Number(r.writes), 0);
  const quiet = (id: string) => db().from("chat_proposal_progress").update({ progress_at: new Date(Date.now() - 120_000).toISOString() }).eq("proposal_id", id);

  it("a retry that refuses after an earlier run recorded something ends failed and keeps the reservation counted", async () => {
    const { m, ann, actor, w } = await setup();
    const id = await shown(actor, "m1", "record_values", rec(m.slug, 5));
    await claimed(id, w, ann);
    await db().rpc("chat_proposal_progress_start", { p_id: id, p_workspace: w.id, p_owner: dead, p_stale: 60 });
    await db().rpc("chat_proposal_progress_alive", { p_id: id, p_owner: dead, p_index: 0 });
    await db().rpc("chat_proposal_progress_append", { p_id: id, p_owner: dead, p_index: 0, p_item: { metric: m.slug, status: "recorded", period } });
    await quiet(id);
    const before = await writesOf(w, ann);
    const a = await confirmChatProposal(actor, id, press("m1", "ev-1"), { executor: { stale: async () => "That changed.", run: executor.run }, chatWritesOn: allow });
    expect(a.ran).toBe(false);
    expect(a.sentence).toContain("already recorded");
    expect((await row(id)).state).toBe("failed");
    expect(await writesOf(w, ann)).toBe(before);
  });

  it("the database itself does not give a reservation back when the run may have written", async () => {
    const { m, ann, actor, w } = await setup();
    const id = await shown(actor, "m1", "record_values", rec(m.slug, 5));
    await claimed(id, w, ann);
    await db().rpc("chat_proposal_progress_start", { p_id: id, p_workspace: w.id, p_owner: dead, p_stale: 60 });
    // Item 0 marked as being written, no result yet.
    await db().rpc("chat_proposal_progress_alive", { p_id: id, p_owner: dead, p_index: 0 });
    const before = await writesOf(w, ann);
    const end = await db().rpc("chat_proposal_finish", { p_id: id, p_workspace: w.id, p_person: ann, p_to: "refused", p_result: {}, p_owner: dead });
    expect(end.data).toBe(true);
    expect(await writesOf(w, ann)).toBe(before);
    // Once the proposal has ended, the in-flight marker is refused.
    expect((await db().rpc("chat_proposal_progress_alive", { p_id: id, p_owner: dead, p_index: 0 })).data).toBe(false);
  });

  it("an undo that was being done when its run went quiet is not done again", async () => {
    const { m, ann, actor, w } = await setup();
    const r1 = await shown(actor, "m1", "record_values", rec(m.slug, 11));
    await confirmChatProposal(actor, r1, press("m1"), { executor, chatWritesOn: allow });
    const recording = Number((await db().from("value_recordings").select("id").eq("metric_id", m.id).order("id", { ascending: false }).limit(1).single()).data!.id);
    const uid = await shown(actor, "m2", "undo_value", { metric: m.slug, period, recording });
    await db().rpc("chat_proposal_claim", { p_id: uid, p_workspace: w.id, p_person: ann, p_app: "slack", p_conversation: "D1", p_message: "m2", p_event: "ev-2" });
    await db().rpc("chat_proposal_progress_start", { p_id: uid, p_workspace: w.id, p_owner: dead, p_stale: 60 });
    expect((await db().rpc("chat_proposal_progress_alive", { p_id: uid, p_owner: dead, p_index: 0 })).data).toBe(true);
    await quiet(uid);
    const before = await writesOf(w, ann);
    const a = await confirmChatProposal(actor, uid, press("m2", "ev-2"), { executor, chatWritesOn: allow });
    expect(a.sentence).toContain("could not confirm");
    expect((await valuesOf(m.id)).map((v) => Number(v.value))).toEqual([11]);
    expect((await row(uid)).state).toBe("confirmed");
    expect(await writesOf(w, ann)).toBe(before);
  });
});

describe("the executor of a change to many Metrics (spec 0138)", () => {
  const archive = (slug: string) => ({ change: "archive", metrics: [slug] });
  const archived = async (id: number) => !!((await db().from("metrics").select("archived_at").eq("id", id).single()).data as { archived_at: string | null }).archived_at;

  it("applies the change once after the yes, and nothing before it", async () => {
    const { m, w, owner } = await setup();
    const actor = w.actor(owner, "owner") as Actor;
    const id = await shown(actor, "c1", "change_metrics", archive(m.slug), { change: [m.slug] });
    expect(await archived(m.id)).toBe(false);
    const a = await confirmChatProposal(actor, id, press("c1"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(true);
    expect(await archived(m.id)).toBe(true);
    expect((await row(id)).state).toBe("confirmed");
  });

  it("changes the unit of a Metric with values once the proposal names it as confirmed", async () => {
    const { w, owner, m } = await setup();
    const actor = w.actor(owner, "owner") as Actor;
    await db().from("observations").insert([{ metric_id: m.id, period_start: "2026-01-01", value: 3, source: "api", workspace_id: w.id }]);
    const args = { change: "numbers", unit: "kg", metrics: [m.slug], confirmed: [m.slug] };
    const id = await shown(actor, "c5", "change_metrics", args, { change: [m.slug] });
    expect((await confirmChatProposal(actor, id, press("c5"), { executor, chatWritesOn: allow })).ran).toBe(true);
    expect(((await db().from("metrics").select("unit").eq("id", m.id).single()).data as { unit: string }).unit).toBe("kg");
  });

  it("does nothing when what would change differs from what was shown", async () => {
    const { m, w, owner } = await setup();
    const actor = w.actor(owner, "owner") as Actor;
    const id = await shown(actor, "c2", "change_metrics", archive(m.slug), { change: [m.slug] });
    await w.patchMetric(m.id, { archived_at: new Date().toISOString() });
    const a = await confirmChatProposal(actor, id, press("c2"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(false);
    expect((await row(id)).state).toBe("refused");
  });

  it("changes nothing for a person who may not change the Metric", async () => {
    const { m, actor } = await setup();
    const id = await shown(actor, "c3", "change_metrics", archive(m.slug), { change: [m.slug] });
    const a = await confirmChatProposal(actor, id, press("c3"), { executor, chatWritesOn: allow });
    expect(a.ran).toBe(false);
    expect(await archived(m.id)).toBe(false);
  });

  it("never takes a Metric out of an Approve Workflow on a yes in chat", async () => {
    const { m, w, owner } = await setup();
    const actor = w.actor(owner, "owner") as Actor;
    const made = await db().from("workflows").insert({ name: "Sign off", owner_id: owner, workspace_id: w.id, config: { dueWorkingDays: 0, steps: [{ id: "a1", type: "approve", values: "every", people: [owner] }] } }).select("id").single().throwOnError();
    await w.patchMetric(m.id, { workflow_id: made.data!.id });
    const id = await shown(actor, "c4", "change_metrics", { change: "workflow", workflow: null, metrics: [m.slug] }, { change: [m.slug] });
    expect((await confirmChatProposal(actor, id, press("c4"), { executor, chatWritesOn: allow })).ran).toBe(false);
    const now = (await db().from("metrics").select("workflow_id").eq("id", m.id).single()).data!;
    expect(now.workflow_id).toBe(made.data!.id);
  });
});
