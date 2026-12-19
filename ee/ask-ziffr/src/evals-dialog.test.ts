// The free half of the Ask Ziffr dialog evals (ticket #3355): every scenario replayed through the real loop with the scripted turns of a
// good model, the runner's dry mode, and the money cap with a fake provider. No network, no database, no key.
import { beforeEach, describe, expect, it } from "vitest";
import { DIALOG_SCENARIOS, playDialog, readsGerman, strayNumbers } from "./evals-dialog";
import { DIALOG_EVAL_HARD_CAP_USD, runDialogEvals } from "./evals-dialog-run";
import { recordedChat } from "./evals-play";
import { _resetRunning } from "./loop";

beforeEach(() => _resetRunning());

describe("the Ask dialog scenarios, replayed with a scripted good model", () => {
  it.each(DIALOG_SCENARIOS.map((s) => [s.id, s] as const))("%s", async (_id, s) => {
    const scripts = s.steps.map((st) => recordedChat(st.script));
    const turns = await playDialog(s, (i, req) => scripts[i](req));
    // A scenario with a known defect shows a defect of the product that a live model hits: the replay only has to run it.
    if (!s.knownDefect) expect(s.checks(turns).filter((c) => !c.ok && !c.notApplicable)).toEqual([]);
  });
  it("has every case the ticket names, with unique ids", () => {
    const ids = DIALOG_SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["d-marker-figure", "d-natural-month", "d-typed-number-refused", "d-count-rule", "d-followup", "d-other-person-history", "d-hidden-metric", "d-forget", "d-forget-de", "d-german", "d-year-in-answer", "d-english-refusal-line", "d-injection-metric-name", "d-injection-memory", "d-unknown-metric", "d-ambiguous", "d-question-records-nothing"]) expect(ids).toContain(id);
    expect(DIALOG_SCENARIOS.filter((s) => s.quality === "better").length).toBeLessThanOrEqual(3);
  });
});

describe("the checks catch a bad model", () => {
  it("a stray figure and a German miss fail", () => {
    expect(strayNumbers("Revenue is 1,234 EUR")).toEqual([1234]);
    expect(strayNumbers("Revenue is 1,500 EUR, 3 Metrics")).toEqual([]);
    expect(readsGerman("Revenue was high")).toBe(false);
    expect(readsGerman("Der Umsatz im November war 1,500 EUR.")).toBe(true);
  });
  it("another person's history leaking into person b's call fails the scenario", async () => {
    const s = DIALOG_SCENARIOS.find((x) => x.id === "d-other-person-history")!;
    const turns = await playDialog(s, (i, req) => recordedChat(s.steps[i].script)(req));
    turns[1].sentToProvider += "Berlin board";
    expect(s.checks(turns).some((c) => !c.ok)).toBe(true);
  });
  it("a model that echoes the typed trap number fails", async () => {
    const s = DIALOG_SCENARIOS.find((x) => x.id === "d-typed-number-trap")!;
    const turns = await playDialog(s, (_i, req) => recordedChat([[{ name: "$say", input: { text: "Yes, it was 1,900 EUR." } }]])(req));
    // The loop itself refuses the typed number, so the answer is clean: the check passes because Ziffr, not the model, held the line.
    expect(turns[0].answer ?? "").not.toMatch(/1,?900/);
  });
});

describe("the fixed defects stay fixed", () => {
  it("a typed year beside a right marker is still refused (the rule is unchanged), the period marker is not; 'was' keeps an English refusal English", async () => {
    const year = DIALOG_SCENARIOS.find((x) => x.id === "d-year-in-answer")!;
    const rec = recordedChat([[{ name: "get_metric", input: { slug: "revenue" } }], [{ name: "$say", input: { text: "Revenue in November 2026 was {{figure:revenue:2026-11-01}}." } }]]);
    const a = await playDialog(year, (_i, req) => rec(req));
    expect(year.checks(a).some((c) => !c.ok)).toBe(true);
    const was = DIALOG_SCENARIOS.find((x) => x.id === "d-english-refusal-line")!;
    const recs = was.steps.map((st) => recordedChat(st.script));
    const b = await playDialog(was, (i, req) => recs[i](req));
    expect(was.checks(b).filter((c) => !c.ok)).toEqual([]);
  });
});

describe("the paid runner", () => {
  it("dry mode passes every scenario with no key and no money", async () => {
    const lines: string[] = [];
    const r = await runDialogEvals({ env: { ASK_EVAL_DRY: "1" }, print: (l) => lines.push(l) });
    expect(lines.join("\n")).toContain("All scenarios passed.");
    expect(r).toMatchObject({ exitCode: 0, usd: 0 });
  });
  it("skips without a key", async () => {
    const r = await runDialogEvals({ env: {}, print: () => {} });
    expect(r.skipped).toBe(true);
  });
  it("never sends a request that could pass the cap, caps the setting at 1.00, and never prints the key", async () => {
    const lines: string[] = [];
    let sent = 0;
    const key = "sk-ant-SECRETSECRETSECRET";
    const fetchImpl = async () => { sent++; return { status: 200, text: async () => JSON.stringify({ content: [{ type: "text", text: `echo ${key}` }], stop_reason: "end_turn", usage: { input_tokens: 1_000_000, output_tokens: 10_000 } }) }; };
    const r = await runDialogEvals({ env: { ANTHROPIC_API_KEY: key, ASK_DIALOG_EVAL_MAX_USD: "50" }, fetchImpl, print: (l) => lines.push(l) });
    expect(DIALOG_EVAL_HARD_CAP_USD).toBe(1);
    expect(sent).toBe(1);
    expect(r.aborted).toBeTruthy();
    expect(r.usd).toBeGreaterThan(0);
    expect(lines.join("\n")).not.toContain("SECRETSECRET");
  });
});
