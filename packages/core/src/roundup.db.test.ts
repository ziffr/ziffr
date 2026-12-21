// The Round-up against the real database (GLOSSARY: Round-up; spec 0119): it holds only what the asker may see. A person with partial
// visibility gets no Metric, count or Takeaway of one they may not see, a Hidden Metric is in no part, Polarity and Attainment are
// right for a lower-is-better Metric, and a cut part says how many more there are, counting only what the asker may see.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { periodStart, shiftPeriod } from "./periods";
import { roundupText } from "./chat-answers";
import { ROUNDUP_CUT, roundupFor } from "./roundup";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const thisMonth = periodStart(new Date().toISOString().slice(0, 10), "month", 1);
const back = (n: number) => shiftPeriod(thisMonth, "month", -n);
const takeaway = (sentence: string) => ({ kind: "answer", method: "usual", sentence, refusal: null, strength: null, strengthText: "weak", footer: "A footer line.", figures: [], numbers: [], assumptions: [], cautions: [], notes: [], range: null, basis: null, track: null, state: null, sureness: null, sees: null, help: null });

async function scene() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member");
  const revenue = await w.metric(sara, { name: "Revenue", target_min: 100 });
  const refunds = await w.metric(sara, { name: "Refunds", polarity: "lower", target_max: 50 });
  const secret = await w.metric(sara, { name: "Secret margin" });
  const hidden = await w.metric(sara, { name: "Quiet number", hidden_from_lists: true });
  const late = await w.metric(sara, { name: "Late number" });
  const lateSecret = await w.metric(sara, { name: "Late secret" });
  for (const m of [revenue, refunds, hidden, late]) await w.share(m.id, ann);
  await w.value(revenue.id, back(2), 80, sara); await w.value(revenue.id, back(1), 100, sara);
  await w.value(refunds.id, back(2), 40, sara); await w.value(refunds.id, back(1), 60, sara);
  await w.value(secret.id, back(2), 10, sara); await w.value(secret.id, back(1), 30, sara);
  await w.value(hidden.id, back(2), 1, sara); await w.value(hidden.id, back(1), 9, sara);
  // These two have nothing for the last period that is over.
  await w.value(late.id, back(3), 5, sara); await w.value(lateSecret.id, back(3), 5, sara);
  // One Workflow whose check calls a change of more than 20 % unusual, on Refunds and on the Secret.
  const { data: wf } = await db().from("workflows").insert({ workspace_id: w.id, owner_id: sara, name: "Check", config: { dueWorkingDays: 0, steps: [{ type: "check", changePct: 20, outsideTarget: false }] } }).select("id").single();
  await db().from("metrics").update({ workflow_id: wf!.id }).in("id", [refunds.id, secret.id, hidden.id]);
  return { w, sara, ann, revenue, refunds, secret, hidden, late, lateSecret };
}

describe("the Round-up", () => {
  it("holds only Metrics the asker may see: no name, count, Heads-up or Takeaway of one they may not", async () => {
    const s = await scene();
    const all = await roundupFor(s.w.actor(s.sara));
    expect(all.moved.items.map((m) => m.name)).toContain("Secret margin");
    expect(all.missing.count).toBe(2);
    const mine = await roundupFor(s.w.actor(s.ann, "member"));
    const text = JSON.stringify(mine);
    for (const name of ["Secret margin", "Late secret"]) expect(text).not.toContain(name);
    expect(mine.moved.items.map((m) => m.name).sort()).toEqual(["Refunds", "Revenue"]);
    // The count follows the same rule: one missing Metric is visible to her, not two.
    expect(mine.missing.count).toBe(1);
    expect(mine.missing.items.map((m) => m.name)).toEqual(["Late number"]);
    expect(mine.unusual.items.map((m) => m.name)).toEqual(["Refunds"]);
    expect(mine.moved.more).toBe(0);
    expect(mine.workspace).toBeNull();
  });

  it("leaves a Hidden Metric out of every part, though she may see it", async () => {
    const s = await scene();
    const mine = await roundupFor(s.w.actor(s.ann, "member"));
    expect(JSON.stringify(mine)).not.toContain("Quiet number");
    // The owner, who sees every Metric, gets none of it either: hidden is hidden from lists.
    expect(JSON.stringify(await roundupFor(s.w.actor(s.sara)))).not.toContain("Quiet number");
  });

  it("reads Polarity and Attainment right for a lower-is-better Metric", async () => {
    const s = await scene();
    const mine = await roundupFor(s.w.actor(s.ann, "member"));
    const refunds = mine.moved.items.find((m) => m.name === "Refunds")!;
    // Up 50 %, which is the wrong way for Refunds; 60 against a limit of 50 is 83.3 % of the way.
    expect(refunds).toMatchObject({ direction: "up", way: "wrong", changePct: 50, previous: 40, value: 60 });
    expect(refunds.attainment).toBeCloseTo(83.33, 1);
    const revenue = mine.moved.items.find((m) => m.name === "Revenue")!;
    expect(revenue).toMatchObject({ direction: "up", way: "good", changePct: 25 });
    expect(revenue.attainment).toBe(100);
    // The biggest move comes first.
    expect(mine.moved.items[0].name).toBe("Refunds");
    expect(refunds.path).toBe(`/metrics/${s.refunds.slug}`);
  });

  it("says the change of a percentage in points, also around zero", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner");
    const margin = await w.metric(sara, { name: "Margin", unit: "%", format: "percent", decimals: 1 });
    await w.value(margin.id, back(2), 28.4, sara); await w.value(margin.id, back(1), -0.2, sara);
    const r = await roundupFor(w.actor(sara));
    expect(r.moved.items[0]).toMatchObject({ changePct: null, changeText: "−28.6 pts", direction: "down", way: "wrong" });
    expect(roundupText(r, "en", "https://example.test")).toContain("(−28.6 pts, the wrong way)");
  });

  it("quotes only her own saved Takeaways, and only over Metrics she sees", async () => {
    const s = await scene();
    const { data: board } = await db().from("dashboards").insert({ name: "Mine", owner_id: s.ann, workspace_id: s.w.id }).select("id").single();
    const pinned = (metric: number, sentence: string, by: string) => ({ analysis: { entry: "usual", slots: { metric: [metric] }, settings: {}, kept: { on: "2026-12-01", takeaway: takeaway(sentence), by } } });
    // Sara's own Dashboard is shared with nobody: a result on it is not Ann's to be told, even one marked as hers.
    const { data: closed } = await db().from("dashboards").insert({ name: "Closed", owner_id: s.sara, workspace_id: s.w.id }).select("id").single();
    const put = (metric: number, sentence: string, by: string, on = board!.id) => db().from("widgets").insert({ owner_id: s.ann, dashboard_id: on, template: "analysis", metric_ids: [], settings: pinned(metric, sentence, by), workspace_id: s.w.id });
    await put(s.revenue.id, "Revenue is steady.", s.ann);
    await put(s.secret.id, "The secret margin is rising.", s.ann, closed!.id);
    await put(s.revenue.id, "Someone else saved this.", s.sara);
    const t = (await roundupFor(s.w.actor(s.ann, "member"))).takeaways;
    expect(t.items.map((x) => x.sentence)).toEqual(["Revenue is steady."]);
    expect(t.items[0]).toMatchObject({ strengthText: "weak", footer: "A footer line.", on: "2026-12-01" });
    expect(t.more).toBe(0);
    expect(JSON.stringify(t)).not.toContain("secret margin");
  });

  it("cuts each part and counts only what the asker may see in its 'N more'", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const sara = await w.person("owner"); const ann = await w.person("member");
    const extra = ROUNDUP_CUT.moved + 2;
    for (let i = 0; i < extra + 3; i++) {
      const m = await w.metric(sara, { name: `Metric ${String(i).padStart(2, "0")}` });
      await w.value(m.id, back(2), 10, sara); await w.value(m.id, back(1), 20 + i, sara);
      if (i < extra) await w.share(m.id, ann);
    }
    const theirs = await roundupFor(w.actor(ann, "member"));
    expect(theirs.moved.items).toHaveLength(ROUNDUP_CUT.moved);
    expect(theirs.moved.more).toBe(2);
    const owners = await roundupFor(w.actor(sara));
    expect(owners.moved.more).toBe(extra + 3 - ROUNDUP_CUT.moved);
  });

  it("names the Workspace only once the person belongs to more than one", async () => {
    const s = await scene();
    const other = await workspace(); cleanups.push(other.cleanup);
    await db().from("memberships").insert({ workspace_id: other.id, user_id: s.ann, role: "member" });
    const { data } = await db().from("workspaces").select("name").eq("id", s.w.id).single();
    expect((await roundupFor(s.w.actor(s.ann, "member"))).workspace).toBe(data!.name);
  });
});
