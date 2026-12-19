// The step 4 answers of Ask Ziffr against the real database (GLOSSARY: Ask Ziffr, Round-up; spec 0119): each answers only from
// what the asker may see. A Metric they may not see, and a Hidden Metric, get the unknown answer; "who has not answered" names
// no one for Metrics the asker does not own; "revenue <month>" gives the figure.
import { afterEach, describe, expect, it, vi } from "vitest";
import { answerUnasked } from "./chat-route";
import { periodStart, shiftPeriod } from "./periods";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

const thisMonth = periodStart(new Date().toISOString().slice(0, 10), "month", 1);
const back = (n: number) => shiftPeriod(thisMonth, "month", -n);
const monthName = (start: string) => new Date(`${start}T00:00:00Z`).toLocaleString("en", { month: "long", timeZone: "UTC" });

async function scene() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner"); const ann = await w.person("member");
  const revenue = await w.metric(sara, { name: "Revenue", target_min: 90 });
  const secret = await w.metric(sara, { name: "Secret margin" });
  const hidden = await w.metric(sara, { name: "Quiet number", hidden_from_lists: true });
  for (const m of [revenue, hidden]) await w.share(m.id, ann);
  await w.value(revenue.id, back(2), 80, sara); await w.value(revenue.id, back(1), 100, sara);
  await w.value(secret.id, back(1), 4321, sara); await w.value(hidden.id, back(1), 7777, sara);
  return { w, sara, ann };
}
const said = async (actor: Parameters<typeof answerUnasked>[0], text: string) => (await answerUnasked(actor, "slack", text))?.map((r) => r.text).join("\n") ?? "";

describe("Ask Ziffr: help and my Metrics (no model)", () => {
  it("lists only the Metrics the asker may see, never a hidden or unshared one, with period, latest value and the link", async () => {
    const { w, ann } = await scene();
    const text = await said(w.actor(ann, "member"), "which metrics do i have");
    expect(text).toContain("Your Metrics (1):");
    expect(text).toMatch(/- Revenue \(.+\): .*100/);
    expect(text).not.toMatch(/\(month\)/);
    expect(text).not.toMatch(/Secret margin|Quiet number|4321|7777/);
    const de = await said(w.actor(ann, "member"), "welche Metriken habe ich");
    expect(de).toContain("Deine Metriken (1):");
  });

  it("answers a call for help with the help text, which names my Metrics", async () => {
    const { w, ann } = await scene();
    for (const q of ["how can you help me", "was kannst du"]) expect(await said(w.actor(ann, "member"), q)).toMatch(/my Metrics|meine Metriken/);
  });
});

describe("Ask Ziffr step 4", () => {
  it("answers a Metric with a month by its figure, the period before and its Target", async () => {
    const { w, ann } = await scene();
    const text = await said(w.actor(ann, "member"), `Revenue ${monthName(back(1))}`);
    expect(text).toContain("Revenue");
    expect(text).toContain("100");
    expect(text).toContain("Period before");
    expect(text).toContain("Target");
    expect(text).not.toMatch(/find no number/i);
  });

  it("gives the unknown answer for a Metric the asker may not see, and for a Hidden one", async () => {
    const { w, ann } = await scene();
    for (const name of ["Secret margin", "Quiet number"]) {
      const text = await said(w.actor(ann, "member"), `${name} ${monthName(back(1))}`);
      expect(text).toBe("I do not know a Metric called that.");
      expect(text).not.toMatch(/4321|7777/);
    }
  });

  it("names no one for 'who has not answered' on Metrics the asker does not own", async () => {
    const { w, ann } = await scene();
    const text = await said(w.actor(ann, "member"), "who has not answered?");
    expect(text).toMatch(/Nobody owes/);
    expect(text).not.toMatch(/Secret margin|Quiet number/);
  });

  it("draws the Round-up and the week without a Metric the asker may not see", async () => {
    const { w, ann } = await scene();
    for (const ask of ["how are we doing?", "my week", "wie läuft es?"]) {
      const text = await said(w.actor(ann, "member"), ask);
      expect(text.length).toBeGreaterThan(10);
      expect(text).not.toMatch(/Secret margin|Quiet number|4321|7777/);
    }
  });

  it("answers help and a typed undo with nothing to take back in plain words", async () => {
    const { w, ann } = await scene();
    expect(await said(w.actor(ann, "member"), "help")).toContain("how are we doing");
    expect(await said(w.actor(ann, "member"), "undo")).toMatch(/no value of yours/);
  });
});
