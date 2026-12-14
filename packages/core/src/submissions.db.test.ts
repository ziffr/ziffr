// Submitting values through the core, against the real database (spec 0001, ticket #11).
import { afterEach, describe, expect, it, vi } from "vitest";
import { decideCorrection, submitValue, type SubmissionEffects } from "./submissions";
import { Forbidden, type KeyActor } from "./actor";
import { actorForKey, createAccessKey } from "./access-keys";
import { submitObservation } from "./api-submissions";
import { updateMetricWithKey } from "./api-metrics";
import { db } from "./db";
import { actionThread } from "./page-data";
import { openRows } from "./sealed-columns";
import { postReply } from "./threads";
import { saveWorkflow, setMetricWorkflow } from "./workflows";
import { getState } from "./workflow-engine";
import { opened, valuesOf, workspace } from "./test/db-fixtures";
import { JANUARY, periodStart, shiftPeriod } from "./periods";

const effects = (): SubmissionEffects & { notifyCorrection: ReturnType<typeof vi.fn>; afterValue: ReturnType<typeof vi.fn> } => ({
  notifyCorrection: vi.fn(async () => {}),
  afterValue: vi.fn(async () => []),
});
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name?: string) { const w = await workspace(name); cleanups.push(w.cleanup); return w; }

describe("values that arrive", () => {
  it("records a form-link value under the Token's submitter, and hands it to the Workflow", async () => {
    const w = await ws(); const sara = await w.person("owner"); const m = await w.metric(sara); const code = await w.token(m.id, sara);
    const fx = effects();
    const r = await submitValue({ source: "web_form", sender: code, text: "12" }, fx);
    expect(r).toMatchObject({ ok: true, outcome: "recorded" });
    expect(await valuesOf(m.id)).toMatchObject([{ value: 12, submitter_id: sara, source: "web_form" }]);
    expect(fx.afterValue).toHaveBeenCalledWith(m.id, periodStart(new Date(), "month", JANUARY), sara, { imported: false, withoutDetails: true });
  });

  it("words a refused form-link value for the field, and a refused chat reply for the message", async () => {
    const w = await ws(); const sara = await w.person("owner"); const m = await w.metric(sara); const code = await w.token(m.id, sara);
    expect(await submitValue({ source: "web_form", sender: code, text: "hello" }, effects())).toMatchObject({ ok: false, outcome: "rejected_no_value", detail: "Type a number, such as 88 or 1,250." });
    expect(await submitValue({ source: "web_form", sender: code, text: "" }, effects())).toMatchObject({ outcome: "rejected_no_value", detail: "Type a number, such as 88 or 1,250." });
    expect(await submitValue({ source: "web_form", sender: code, text: "1,23,4" }, effects())).toMatchObject({ outcome: "rejected_no_value", detail: expect.stringContaining("is not a number. Type one, such as 88 or 1,250.") });
  });

  it("recognises a Contact by Slack handle and by email, and records under them", async () => {
    const w = await ws(); const owner = await w.person("owner"); const cleo = await w.contact({ email: "cleo@field.test", slack_handle: "@cleo" });
    const m = await w.metric(owner, { submission_rule: "keep_both" }); await w.token(m.id, cleo);
    expect((await submitValue({ source: "slack", sender: "@Cleo", text: "visited 4", workspaceId: w.id }, effects())).ok).toBe(true);
    expect((await submitValue({ source: "mail", sender: "CLEO@field.test", text: "7", workspaceId: w.id }, effects())).ok).toBe(true);
    expect((await valuesOf(m.id)).map((v) => [v.value, v.submitter_id])).toEqual([[4, cleo], [7, cleo]]);
  });

  it("never recognises a sender or a Token of another workspace", async () => {
    const a = await ws("A"); const b = await ws("B");
    const zoe = await b.person("owner", { slack_handle: "@zoe-b" }); const mb = await b.metric(zoe); await b.token(mb.id, zoe);
    await a.person("owner");
    const r = await submitValue({ source: "slack", sender: "@zoe-b", text: "5", workspaceId: a.id }, effects());
    expect(r.outcome).toBe("rejected_unknown_sender");
    expect(await valuesOf(mb.id)).toEqual([]);
  });

  it("refuses unknown form links, Derived Metrics and Sources the Metric does not take", async () => {
    const w = await ws(); const sara = await w.person("owner");
    expect((await submitValue({ source: "web_form", sender: "tk-nonexistent-link-0000", text: "1" }, effects())).outcome).toBe("rejected_no_token");
    const derived = await w.metric(sara, { formula: "{a} + {b}", sources: [] }); const t1 = await w.token(derived.id, sara);
    expect((await submitValue({ source: "web_form", sender: t1, text: "1" }, effects())).outcome).toBe("rejected_derived");
    const slackOnly = await w.metric(sara, { sources: ["slack"] }); const t2 = await w.token(slackOnly.id, sara);
    expect((await submitValue({ source: "web_form", sender: t2, text: "1" }, effects())).outcome).toBe("rejected_source");
  });

  it("picks the Metric named in the message, and asks when it cannot tell", async () => {
    const w = await ws(); const ben = await w.person("member", { slack_handle: "@ben-t" });
    const tickets = await w.metric(ben, { name: "Support tickets" }); const returns = await w.metric(ben, { name: "Return rate" });
    await w.token(tickets.id, ben); await w.token(returns.id, ben);
    const send = (text: string) => submitValue({ source: "slack", sender: "@ben-t", text, workspaceId: w.id }, effects());
    expect((await send("42")).outcome).toBe("rejected_ambiguous");
    // Part of a name is no match.
    expect((await send("tickets 42")).outcome).toBe("rejected_ambiguous");
    expect((await send("support tickets 42")).ok).toBe(true);
    expect(await valuesOf(tickets.id)).toMatchObject([{ value: 42 }]);
    expect(await valuesOf(returns.id)).toEqual([]);
  });

  it("matches a Metric by an Other Name in any script, among the sender's own Tokens only", async () => {
    const w = await ws(); const owner = await w.person("owner"); const ben = await w.person("member", { slack_handle: "@ben-o" });
    const calories = await w.metric(owner, { name: "Calories" }); const weight = await w.metric(owner, { name: "Weight" }); const secret = await w.metric(owner, { name: "Payroll" });
    await w.token(calories.id, ben); await w.token(weight.id, ben); await w.token(secret.id, owner);
    await updateMetricWithKey(w.actor(owner), calories.slug, { other_names: ["kcal", "卡路里"] });
    await updateMetricWithKey(w.actor(owner), secret.slug, { other_names: ["Lohn"] });
    const send = (text: string) => submitValue({ source: "slack", sender: "@ben-o", text, workspaceId: w.id }, effects());
    expect((await send("1200 kcal")).ok).toBe(true);
    expect((await send("卡路里 1300")).ok).toBe(true);
    expect(await valuesOf(calories.id)).toMatchObject([{ value: 1300 }]);
    // A Metric the sender does not send to is neither matched nor named, by its name or its Other Name.
    for (const text of ["Payroll 5", "Lohn 5"]) {
      const r = await send(text);
      expect(r).toMatchObject({ ok: false, outcome: "rejected_ambiguous" });
      expect(r.detail).toContain("has Tokens for");
      expect(r.detail).not.toContain("Payroll");
    }
    expect(await valuesOf(secret.id)).toEqual([]);
    expect(await valuesOf(weight.id)).toEqual([]);
  });

  it("follows the In-period Aggregation: reject, overwrite and add", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const reject = await w.metric(sara, { submission_rule: "reject" }); const tr = await w.token(reject.id, sara);
    await submitValue({ source: "web_form", sender: tr, text: "1" }, effects());
    expect((await submitValue({ source: "web_form", sender: tr, text: "2" }, effects())).outcome).toBe("rejected_duplicate");
    expect((await valuesOf(reject.id)).map((v) => v.value)).toEqual([1]);
    const over = await w.metric(sara, { submission_rule: "overwrite" }); const to = await w.token(over.id, sara);
    await submitValue({ source: "web_form", sender: to, text: "1" }, effects());
    expect((await submitValue({ source: "web_form", sender: to, text: "2" }, effects())).outcome).toBe("overwritten");
    expect((await valuesOf(over.id)).map((v) => v.value)).toEqual([2]);
    const add = await w.metric(sara, { submission_rule: "add" }); const ta = await w.token(add.id, sara);
    await submitValue({ source: "web_form", sender: ta, text: "3" }, effects());
    expect((await submitValue({ source: "web_form", sender: ta, text: "4" }, effects())).outcome).toBe("added");
    expect((await valuesOf(add.id)).map((v) => v.value)).toEqual([7]);
  });

  it("reads a year beside a week as the value, and asks back when it could be either (#126)", async () => {
    // By mail: a form link takes an earlier week only when it was asked for.
    const w = await ws(); const sara = await w.person("owner", { email: "sara-year@example.test" });
    const m = await w.metric(sara, { period: "week" }); await w.token(m.id, sara);
    const send = (text: string) => submitValue({ source: "mail", sender: "sara-year@example.test", text, workspaceId: w.id }, effects());
    const asked = await send("week 46 2050 visits");
    expect(asked).toMatchObject({ ok: false, outcome: "rejected_several_numbers" });
    expect(asked.detail).toBe("“2050” after “week 46” could be its year or the value. Nothing was recorded: send the value with the period, such as “week 46: 2050”, or the period with the value, such as “week 46 2050: 12”.");
    expect(await valuesOf(m.id)).toEqual([]);
    expect(await send("week 46: 2050")).toMatchObject({ ok: true, outcome: "recorded" });
    expect((await valuesOf(m.id)).map((v) => v.value)).toEqual([2050]);
  });

  it("adds up values sent at the same moment without losing one, and without float noise (spec 0022)", async () => {
    const w = await ws(); const sara = await w.person("owner");
    const add = await w.metric(sara, { submission_rule: "add", decimals: 2 }); const ta = await w.token(add.id, sara);
    // Two values into an empty period at once: one is recorded, the other added to it, never two rows.
    const first = await Promise.all([0.1, 0.2].map((v) => submitValue({ source: "web_form", sender: ta, text: String(v) }, effects())));
    expect(first.map((r) => r.outcome).sort()).toEqual(["added", "recorded"]);
    expect(await valuesOf(add.id)).toMatchObject([{ value: 0.3 }]);
    // Five more at once: every one counts, and each reply names the sum it made.
    const more = await Promise.all([1, 2, 3, 4, 5].map((v) => submitValue({ source: "web_form", sender: ta, text: String(v) }, effects())));
    expect(more.every((r) => r.outcome === "added")).toBe(true);
    expect(await valuesOf(add.id)).toMatchObject([{ value: 15.3 }]);
    expect(more.map((r) => r.detail).filter((d) => d.includes("= 15.30"))).toHaveLength(1);
    // The version history holds every value the observation had, in order, and each reply matches one step of it.
    const { data: hist } = await db().from("observation_history").select("id, observation_id, value, value_sealed").eq("metric_id", add.id).order("id");
    const steps = (await opened("observation_history", w.id, hist)).map((h) => Number(h.value));
    expect(steps).toHaveLength(6);
    expect(steps[0]).toBeCloseTo(first.find((r) => r.outcome === "recorded")!.detail.startsWith("0.10") ? 0.1 : 0.2, 9);
    for (const r of more) {
      const [, before] = r.detail.match(/^([\d.]+) \+/) ?? [];
      expect(steps.map((s) => s.toFixed(2))).toContain(before);
    }
  });

  it("turns a value for a locked period into a proposed Correction for the owner", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara); const code = await w.token(m.id, ben);
    await db().from("period_states").insert({ metric_id: m.id, period_start: periodStart(new Date(), "month", JANUARY), state: "locked" });
    const fx = effects();
    const r = await submitValue({ source: "web_form", sender: code, text: "9" }, fx);
    expect(r.outcome).toBe("proposed_locked");
    expect(await valuesOf(m.id)).toEqual([]);
    expect(fx.notifyCorrection).toHaveBeenCalledWith(expect.objectContaining({ senderId: ben, ownerId: sara, value: 9 }));
    expect(fx.afterValue).not.toHaveBeenCalled();
  });
});

describe("answers without a Prompt (spec 0022)", () => {
  const periodOf = async (metricId: number) => (await db().from("observations").select("period_start").eq("metric_id", metricId)).data!.map((o) => String(o.period_start));

  it("books a value to the period the answer names, by Slack, mail or the form", async () => {
    const w = await ws(); const ann = await w.person("owner", { slack_handle: "@ann-t", email: "ann-answers@example.test" });
    const weekly = await w.metric(ann, { name: "Sign-ups", period: "week" }); const code = await w.token(weekly.id, ann);
    const thisWeek = periodStart(new Date(), "week", JANUARY);
    const lastWeek = shiftPeriod(thisWeek, "week", -1);
    const r = await submitValue({ source: "slack", sender: "@ann-t", text: "we had 2 signups last week", workspaceId: w.id }, effects());
    expect(r).toMatchObject({ ok: true, outcome: "recorded" });
    expect(r.detail).toMatch(/^2 recorded for Sign-ups, week of \d+ \w+ \d{4}/);
    expect(await periodOf(weekly.id)).toEqual([lastWeek]);
    expect((await submitValue({ source: "mail", sender: "ann-answers@example.test", text: "diese Woche 3", workspaceId: w.id }, effects())).ok).toBe(true);
    // The form link takes the running period (and one that was asked for); overwriting keeps one value per period.
    expect((await submitValue({ source: "web_form", sender: code, text: "today 4" }, effects())).ok).toBe(true);
    expect((await periodOf(weekly.id)).sort()).toEqual([lastWeek, thisWeek]);
  });

  it("refuses a period still to come or not one of the Metric's, and asks back for several numbers", async () => {
    const w = await ws(); const ann = await w.person("owner"); const m = await w.metric(ann, { name: "Revenue" }); const code = await w.token(m.id, ann);
    const nextYear = new Date().getFullYear() + 1;
    expect(await submitValue({ source: "web_form", sender: code, text: `March ${nextYear}: 5` }, effects())).toMatchObject({ ok: false, outcome: "rejected_period" });
    const q = await submitValue({ source: "web_form", sender: code, text: "last week 5" }, effects());
    expect(q).toMatchObject({ ok: false, outcome: "rejected_not_a_period" });
    expect(q.detail).toMatch(/^Revenue counts by month, and “last week” is week of /);
    expect(await submitValue({ source: "web_form", sender: code, text: "2 deals, 1 lost" }, effects())).toMatchObject({ ok: false, outcome: "rejected_several_numbers" });
    expect(await valuesOf(m.id)).toEqual([]);
  });

  it("settles 1.500 by the Workspace's Number Style", async () => {
    const w = await ws(); const ann = await w.person("owner"); const m = await w.metric(ann, { submission_rule: "keep_both" }); const code = await w.token(m.id, ann);
    await submitValue({ source: "web_form", sender: code, text: "1.500" }, effects());
    await db().from("workspaces").update({ number_style: "1.234,5" }).eq("id", w.id);
    await submitValue({ source: "web_form", sender: code, text: "1.500" }, effects());
    await submitValue({ source: "web_form", sender: code, text: "Germany 1.500\nAustria 2,5" }, effects());
    expect((await valuesOf(m.id)).map((v) => v.value)).toEqual([1.5, 1500, 1502.5]);
  });
});

describe("deciding a Correction", () => {
  async function proposal() {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara); const code = await w.token(m.id, ben);
    const period = periodStart(new Date(), "month", JANUARY);
    await submitValue({ source: "web_form", sender: code, text: "5" }, effects());
    await db().from("period_states").insert({ metric_id: m.id, period_start: period, state: "locked" });
    const fx = effects();
    await submitValue({ source: "web_form", sender: code, text: "8" }, fx);
    const { data: msg } = await db().from("thread_messages").select("id").eq("action_id", fx.notifyCorrection.mock.calls[0][0].actionId).single();
    return { w, sara, ben, m, messageId: msg!.id as number };
  }
  const decided = () => ({ notifyDecision: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });

  it("lets only the Metric owner decide, and nobody from another workspace", async () => {
    const { w, ben, sara, messageId } = await proposal();
    await expect(decideCorrection(w.actor(ben, "member"), messageId, true, decided())).rejects.toBeInstanceOf(Forbidden);
    const other = await ws("Other");
    await expect(decideCorrection({ personId: sara, workspaceId: other.id, role: "owner" }, messageId, true, decided())).rejects.toBeInstanceOf(Forbidden);
  });

  it("replaces the value on accept, keeps the first as the original, and runs the Workflow again", async () => {
    const { w, sara, ben, m, messageId } = await proposal();
    const fx = decided();
    await decideCorrection(w.actor(sara), messageId, true, fx);
    expect(await valuesOf(m.id)).toMatchObject([{ value: 8, original_value: 5 }]);
    expect(fx.afterValue).toHaveBeenCalledWith(m.id, periodStart(new Date(), "month", JANUARY), ben);
    expect(fx.notifyDecision).toHaveBeenCalledWith(expect.objectContaining({ ownerId: sara, authorId: ben, accepted: true }));
  });

  it("leaves the value on decline", async () => {
    const { w, sara, m, messageId } = await proposal();
    await decideCorrection(w.actor(sara), messageId, false, decided());
    expect(await valuesOf(m.id)).toMatchObject([{ value: 5, original_value: null }]);
  });
});

describe("hardening", () => {
  it("records nothing from the form link of someone who left the workspace", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara); const code = await w.token(m.id, ben);
    await db().from("memberships").delete().eq("workspace_id", w.id).eq("user_id", ben);
    expect((await submitValue({ source: "web_form", sender: code, text: "3" }, effects())).ok).toBe(false);
    expect(await valuesOf(m.id)).toEqual([]);
  });

  it("refuses a Prompt of another workspace without failing", async () => {
    const a = await ws("A"); const b = await ws("B");
    const zoe = await b.person("owner"); const mb = await b.metric(zoe);
    const { data: p } = await db().from("prompts").insert({ metric_id: mb.id, submitter_id: zoe, source: "slack", text: "?", period_start: periodStart(new Date(), "month", JANUARY) }).select("id").single();
    const ann = await a.person("owner", { slack_handle: "@ann-t" }); const ma = await a.metric(ann); await a.token(ma.id, ann);
    const r = await submitValue({ source: "slack", sender: "@ann-t", text: "4", promptId: p!.id, workspaceId: a.id }, effects());
    expect(r.ok).toBe(false);
    expect(await valuesOf(mb.id)).toEqual([]);
  });

  it("applies a Correction once, however often it is accepted", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara); const code = await w.token(m.id, ben);
    await db().from("period_states").insert({ metric_id: m.id, period_start: periodStart(new Date(), "month", JANUARY), state: "locked" });
    const fx = effects();
    await submitValue({ source: "web_form", sender: code, text: "8" }, fx); // nothing there yet: accepting adds the value
    const { data: msg } = await db().from("thread_messages").select("id").eq("action_id", fx.notifyCorrection.mock.calls[0][0].actionId).single();
    const fx2 = { notifyDecision: vi.fn(async () => {}), afterValue: vi.fn(async () => []) };
    await Promise.all([decideCorrection(w.actor(sara), msg!.id, true, fx2), decideCorrection(w.actor(sara), msg!.id, true, fx2)]);
    expect((await valuesOf(m.id)).map((v) => v.value)).toEqual([8]);
    expect(fx2.notifyDecision).toHaveBeenCalledTimes(1);
  });
});

// A late value on a Metric that adds up or keeps all values is a part, not a new figure (spec 0077, ticket #1524).
describe("a late value on a Metric that adds up or keeps all values", () => {
  const month = () => periodStart(new Date(), "month", JANUARY);
  const quiet = () => ({ notifyDecision: vi.fn(async () => {}), afterValue: vi.fn(async () => []) });

  /** Sara owns the Metric; Ben sent `first` (a number, or Breakdown lines) before the period was locked. */
  async function lockedTotal(first = "1233", rule: "add" | "keep_both" = "add") {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { name: "Revenue", submission_rule: rule }); const code = await w.token(m.id, ben);
    expect((await submitValue({ source: "web_form", sender: code, text: first }, effects())).ok).toBe(true);
    await w.lock(m.id, month());
    /** Ben sends `text` late; returns the proposal's Action and message, and what he was answered. */
    const late = async (text: string) => {
      const fx = effects();
      const answer = await submitValue({ source: "web_form", sender: code, text }, fx);
      expect(answer.outcome).toBe("proposed_locked");
      const actionId = fx.notifyCorrection.mock.calls[0][0].actionId as number;
      const { data } = await db().from("thread_messages").select("id").eq("action_id", actionId).single();
      return { actionId, messageId: data!.id as number, answer };
    };
    return { w, sara, ben, m, code, late };
  }
  const numbers = async (metricId: number) => (await valuesOf(metricId)).map((v) => v.value);
  const messagesOf = async (ws: string, actionId: number) => {
    const { data } = await db().from("thread_messages").select("*").eq("action_id", actionId).order("id");
    return openRows("thread_messages", ws, data ?? []);
  };

  it("adds the late value to the total on accept, and tells the owner what accepting does", async () => {
    const { w, sara, m, late } = await lockedTotal();
    const a = await late("400");
    expect(await numbers(m.id)).toEqual([1233]);
    const page = await actionThread(w.actor(sara), a.actionId);
    expect(page!.late).toEqual({ current: 1233, accepting: { [a.messageId]: { refused: null, change: { before: 1233, after: 1633 } } } });
    expect(page!.observation).toBeNull();
    await decideCorrection(w.actor(sara), a.messageId, true, quiet());
    expect(await numbers(m.id)).toEqual([1633]);
  });

  it("counts two late values, accepted at the same moment and each only once", async () => {
    const { w, sara, m, late } = await lockedTotal();
    const a = await late("400"); const b = await late("7");
    await Promise.all([a, a, b, b].map((p) => decideCorrection(w.actor(sara), p.messageId, true, quiet())));
    expect(await numbers(m.id)).toEqual([1640]);
  });

  it("records the late value where the locked period has none", async () => {
    const w = await ws(); const sara = await w.person("owner"); const ben = await w.person("member");
    const m = await w.metric(sara, { submission_rule: "add" }); const code = await w.token(m.id, ben);
    await w.lock(m.id, month());
    const fx = effects();
    await submitValue({ source: "web_form", sender: code, text: "400" }, fx);
    const { data: msg } = await db().from("thread_messages").select("id").eq("action_id", fx.notifyCorrection.mock.calls[0][0].actionId).single();
    await decideCorrection(w.actor(sara), msg!.id, true, quiet());
    expect(await numbers(m.id)).toEqual([400]);
  });

  it("adds the late value's Breakdown rows per label, and keeps them sealed until then", async () => {
    const { w, sara, m, late } = await lockedTotal("Shop 2\nOnline 3");
    const a = await late("Shop 10\nStore 1");
    const { data: stored } = await db().from("thread_messages").select("correction_rows").eq("id", a.messageId).single();
    expect(stored!.correction_rows).toBeTruthy();
    expect(stored!.correction_rows).not.toContain("Store");
    await decideCorrection(w.actor(sara), a.messageId, true, quiet());
    expect(await numbers(m.id)).toEqual([16]);
    const { data: obs } = await db().from("observations").select("id").eq("metric_id", m.id).single();
    const { data: rows } = await db().from("breakdown_rows").select("id, label, value, value_sealed, position").eq("observation_id", obs!.id).order("position");
    expect((await opened("breakdown_rows", w.id, rows)).map((r) => [r.label, Number(r.value)])).toEqual([["Shop", 12], ["Online", 3], ["Store", 1]]);
  });

  it("keeps the late value beside the others on a Metric that keeps both", async () => {
    const { w, sara, m, late } = await lockedTotal("1233", "keep_both");
    const a = await late("400");
    await decideCorrection(w.actor(sara), a.messageId, true, quiet());
    expect(await numbers(m.id)).toEqual([1233, 400]);
  });

  it("still replaces the value with a new figure proposed in the Thread", async () => {
    const { w, sara, m, late } = await lockedTotal();
    const a = await late("400");
    await postReply(w.id, a.actionId, sara, "It is 1500 in all.", 1500);
    const proposed = (await messagesOf(w.id, a.actionId)).find((x) => Number(x.correction_value) === 1500)!;
    expect(proposed.correction_apply).toBeNull();
    await decideCorrection(w.actor(sara), Number(proposed.id), true, quiet());
    expect(await numbers(m.id)).toEqual([1500]);
  });

  // As proposed before additions: the Action names the value that was there, and the proposal says nothing of how to apply it.
  async function earlierProposal(t: Awaited<ReturnType<typeof lockedTotal>>) {
    const a = await t.late("400");
    const { data: obs } = await db().from("observations").select("id").eq("metric_id", t.m.id).single();
    await db().from("actions").update({ observation_id: obs!.id }).eq("id", a.actionId);
    await db().from("thread_messages").update({ correction_apply: null }).eq("id", a.messageId);
    return a;
  }

  it("refuses to accept an earlier late proposal that would replace the total, which can still be declined", async () => {
    const t = await lockedTotal();
    const a = await earlierProposal(t);
    const page = await actionThread(t.w.actor(t.sara), a.actionId);
    expect(page!.late!.accepting[a.messageId].refused).toMatch(/would replace the whole total/);
    await expect(decideCorrection(t.w.actor(t.sara), a.messageId, true, quiet())).rejects.toThrow(/Decline it and propose a new figure in the Thread/);
    expect(await numbers(t.m.id)).toEqual([1233]);
    expect((await messagesOf(t.w.id, a.actionId))[0].correction_status).toBe("proposed");
    await decideCorrection(t.w.actor(t.sara), a.messageId, false, quiet());
    expect((await messagesOf(t.w.id, a.actionId))[0].correction_status).toBe("declined");
    // Its sender then proposes the new figure in that Thread, which is accepted as any other.
    await postReply(t.w.id, a.actionId, t.ben, "It is 1633 in all.", 1633);
    const proposed = (await messagesOf(t.w.id, a.actionId)).find((x) => Number(x.correction_value) === 1633)!;
    await decideCorrection(t.w.actor(t.sara), Number(proposed.id), true, quiet());
    expect(await numbers(t.m.id)).toEqual([1633]);
  });

  it("inserts a new figure proposed in the Thread where all values are kept, replacing no one's", async () => {
    const { w, sara, m, late } = await lockedTotal("1233", "keep_both");
    const a = await late("400");
    // Another person's value, the period's latest.
    const ada = await w.person("member");
    await w.value(m.id, month(), 77, ada);
    await postReply(w.id, a.actionId, sara, "It was 450.", 450);
    const proposed = (await messagesOf(w.id, a.actionId)).find((x) => Number(x.correction_value) === 450)!;
    expect((await actionThread(w.actor(sara), a.actionId))!.late!.current).toBeNull();
    await decideCorrection(w.actor(sara), Number(proposed.id), true, quiet());
    expect(await numbers(m.id)).toEqual([1233, 77, 450]);
  });

  it("refuses to accept once the Metric no longer adds up all values, and can still be declined", async () => {
    const { w, sara, m, late } = await lockedTotal();
    const a = await late("400");
    await db().from("metrics").update({ submission_rule: "overwrite" }).eq("id", m.id);
    await expect(decideCorrection(w.actor(sara), a.messageId, true, quiet())).rejects.toThrow(/no longer adds up all values/);
    expect(await numbers(m.id)).toEqual([1233]);
    await decideCorrection(w.actor(sara), a.messageId, false, quiet());
    expect((await messagesOf(w.id, a.actionId))[0].correction_status).toBe("declined");
  });

  // Security: the total is for those who may see it. 918,273 and 1,318,273 cannot appear by chance.
  describe("and its sender may not see the total", () => {
    const TOTALS = /918,?273|1,?318,?273/;
    const told = async (ws: string, personId: string) => {
      const { data } = await db().from("deliveries").select("*").eq("workspace_id", ws).eq("recipient_id", personId);
      return (await openRows("deliveries", ws, data ?? [])).map((d) => `${d.subject ?? ""} ${d.body ?? ""}`);
    };

    it("writes the total nowhere they can read it", async () => {
      const { w, sara, ben, m, code, late } = await lockedTotal("918273");
      const a = await late("400000");
      expect(JSON.stringify(a.answer)).not.toMatch(TOTALS);
      await db().from("tokens").delete().eq("code", code);
      await decideCorrection(w.actor(sara), a.messageId, true);
      expect(await numbers(m.id)).toEqual([1318273]);
      const page = await actionThread(w.actor(ben, "member"), a.actionId);
      expect(page).toMatchObject({ seesMetric: false, observation: null, late: null, chart: [] });
      expect(page!.action.question).not.toMatch(TOTALS);
      expect(page!.action.observation_id).toBeNull();
      for (const message of page!.messages) {
        expect(`${message.body} ${message.correction_value}`).not.toMatch(TOTALS);
        expect(message.correction_rows).toBeUndefined();
      }
      for (const words of await told(w.id, ben)) expect(words).not.toMatch(TOTALS);
    });

    it("answers a key that may only submit without the total", async () => {
      const { w, ben, m } = await lockedTotal("918273");
      const { secret } = await createAccessKey(w.actor(ben, "member"), { name: "Shop export", scopes: ["values:submit"], expiresOn: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
      const answer = await submitObservation((await actorForKey(secret)) as KeyActor, m.slug, { value: 400000 }, effects());
      expect(answer).toMatchObject({ ok: false, reason: "locked" });
      expect(JSON.stringify(answer)).not.toMatch(TOTALS);
    });

    /** Accepts Ben's late value on a Metric whose Workflow has every value approved by `approver`. */
    async function approved(approver: "ada" | "ben") {
      const t = await lockedTotal("918273");
      const ada = await t.w.person("admin");
      const workflowId = await saveWorkflow(t.w.actor(t.sara), null, "Close", { dueWorkingDays: 2, steps: [{ type: "approve", approvers: [approver === "ada" ? ada : t.ben], values: "every" }, { type: "publish", lock: false }] });
      await setMetricWorkflow(t.w.actor(t.sara), t.m.id, workflowId);
      const a = await t.late("400000");
      await decideCorrection(t.w.actor(t.sara), a.messageId, true);
      expect(await numbers(t.m.id)).toEqual([1318273]);
      const { data: tasks } = await db().from("actions").select("asker_id, assignee_id").eq("metric_id", t.m.id).eq("kind", "task").in("purpose", ["approval", "self_check"]);
      return { ...t, ada, tasks: tasks ?? [] };
    }

    it("asks for Approval without making them the asker", async () => {
      const t = await approved("ada");
      expect(t.tasks).toEqual([{ asker_id: t.sara, assignee_id: t.ada }]);
      for (const words of await told(t.w.id, t.ben)) expect(words).not.toMatch(TOTALS);
    });

    it("asks them for no Self-check of the total where they are the only Approver: the Metric Owner approves it", async () => {
      const t = await approved("ben");
      expect(t.tasks).toEqual([{ asker_id: t.sara, assignee_id: t.sara }]);
      expect((await getState(t.m.id, month()))?.state).toBe("approval");
      for (const words of await told(t.w.id, t.ben)) expect(words).not.toMatch(TOTALS);
    });
  });
});
