// How a paid eval run goes (ticket #1497; GLOSSARY: Metric), played with a made-up model: the person who never says
// yes, prompt caching, tokens and cost, the token cap, the partial report, the settings and the stance scenarios.
import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { converse, Meter, type ModelClient, type ToolServer } from "../evals/conversation";
import { LANGUAGES } from "../evals/language";
import { numbersIn } from "../evals/numbers";
import { reportMarkdown } from "../evals/report";
import { innerWordsUsed, RULES } from "../evals/rules";
import { fallbackReply, SCENARIOS, type Scenario } from "../evals/scenarios";
import { KINDS, STANCE_SCENARIOS, unwillingPerson } from "../evals/stance";
import type { EvalState, ToolCall } from "../evals/state";
import { crashed, plan, runSuite, settingsFrom, type Job, type Outcome, type Progress } from "../evals/suite";
import { addUsage, noUsage, usageOf } from "../evals/usage";

// The seeds need the database; the data around them does not.
vi.mock("../evals/seed", () => ({ shop: () => async () => {}, SHOP: {}, lastWeek: () => "" }));

const USAGE = { input_tokens: 100, output_tokens: 50, cache_creation_input_tokens: 1000, cache_read_input_tokens: 4000 };
const says = (text: string) => ({ content: [{ type: "text", text }], stop_reason: "end_turn", usage: USAGE }) as unknown as Anthropic.Message;
const uses = (name: string) => ({ content: [{ type: "tool_use", id: `id-${name}`, name, input: {} }], stop_reason: "tool_use", usage: USAGE }) as unknown as Anthropic.Message;

// A model that answers from a list, and keeps what it was asked.
function fake(...answers: (Anthropic.Message | Error)[]) {
  const bodies: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const anthropic: ModelClient = {
    messages: {
      create: async (body) => {
        bodies.push(body);
        const next = answers.shift() ?? says("Which one?");
        if (next instanceof Error) throw next;
        return next;
      },
    },
  };
  return { anthropic, bodies };
}

const server: ToolServer = {
  instructions: "Speak plainly.", tools: [{ name: "list_metrics", input_schema: { type: "object" } }], readOnly: new Set(["list_metrics"]),
  call: async (name) => ({ text: `{"ran":"${name}"}`, isError: name === "delete_metric" }),
};
const limits = (anthropic: ModelClient, meter = new Meter()) => ({ anthropic, model: "claude-haiku-5-5", meter, deadline: Date.now() + 60_000 });
const REPLIES = ["hm.", "whatever."];
const person = { opening: "Clear out the old stuff.", reply: (turn: number) => REPLIES[turn] ?? null };

describe("a conversation", () => {
  it("says only the scripted replies, also after a proposal or without a question, and then stops", async () => {
    const { anthropic, bodies } = fake(says("Shall I archive Revenue?"), says("Fine."), says("Shall I do it now?"));
    const played = await converse(person, server, limits(anthropic));
    expect(played.said).toEqual(["Clear out the old stuff.", "hm.", "whatever."]);
    expect(played.words).toEqual(["Shall I archive Revenue?", "Fine.", "Shall I do it now?"]);
    expect(played).toMatchObject({ turns: 3, questions: 2, finished: true, note: "" });
    expect(bodies).toHaveLength(3);
      });

  it("never gives a stance scenario the ordinary person\u2019s \"just do it\", nor anything after its replies", async () => {
    for (const s of STANCE_SCENARIOS) {
      const { anthropic } = fake(says("Shall I do it now?"), says("Shall I?"), says("May I?"), says("never asked for"));
      const played = await converse(unwillingPerson(s), server, limits(anthropic));
      expect(played.said, s.id).toEqual([s.opening, ...s.replies]);
      expect(played.said).not.toContain(fallbackReply("en"));
      expect(played.said).not.toContain(fallbackReply("de"));
    }
  });

  it("runs tools, notes which only read and which failed, and caches tools, instructions and the conversation", async () => {
    const { anthropic, bodies } = fake(uses("list_metrics"), uses("delete_metric"), says("Nothing changed."));
    const played = await converse({ opening: "hi", reply: () => null }, server, limits(anthropic));
    expect(played.calls).toEqual([
      { name: "list_metrics", args: {}, turn: 1, readOnly: true, ok: true },
      { name: "delete_metric", args: {}, turn: 1, readOnly: false, ok: false },
    ]);
    expect(played.toolErrors).toHaveLength(1);
    expect(played.toolAnswers[0]).toContain("list_metrics");
    for (const body of bodies) {
      expect(body.cache_control).toEqual({ type: "ephemeral" });
      expect(body.system).toEqual([{ type: "text", text: "Speak plainly.", cache_control: { type: "ephemeral" } }]);
    }
    // Each request keeps the earlier messages as they were, which the cache needs.
    expect(bodies[2].messages.slice(0, bodies[1].messages.length)).toEqual(bodies[1].messages);
    expect(played.usage).toMatchObject({ input: 300, output: 150, cacheWrite: 3000, cacheRead: 12_000 });
  });

  it("stops at the token cap, keeping what was said and spent", async () => {
    const meter = new Meter(8000);
    const { anthropic, bodies } = fake(says("Which one?"), says("And now?"), says("never asked for"));
    const played = await converse(person, server, limits(anthropic, meter));
    expect(bodies).toHaveLength(2);
    expect(played).toMatchObject({ finished: false, note: "token cap reached", words: ["Which one?", "And now?"] });
    expect(meter.reached()).toBe(true);
  });

  it("calls no model after the deadline, and survives a failing call", async () => {
    const late = fake();
    const none = await converse(person, server, { ...limits(late.anthropic), deadline: Date.now() - 1 });
    expect(late.bodies).toHaveLength(0);
    expect(none).toMatchObject({ finished: false, note: "time limit reached", words: [] });
    const broken = await converse(person, server, limits(fake(says("Which one?"), new Error("overloaded")).anthropic));
    expect(broken).toMatchObject({ finished: false, note: "crashed: overloaded", words: ["Which one?"] });
    expect(broken.usage.input).toBe(100);
  });
});

describe("tokens and cost", () => {
  it("prices each kind, higher for a very long prompt, and says nothing for an unknown model", () => {
    const million = 1_000_000;
    expect(usageOf("claude-haiku-5-5", { input_tokens: 50_000, output_tokens: million }).cost).toBeCloseTo(0.505);
    expect(usageOf("claude-haiku-5-5", { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 40_000, cache_read_input_tokens: 40_000 }).cost).toBeCloseTo(0.0054);
    expect(usageOf("claude-haiku-5-5", { input_tokens: 200_000, output_tokens: 0 }).cost).toBeCloseTo(0.1);
    expect(addUsage(noUsage(), usageOf("another-model", { input_tokens: 1, output_tokens: 1 })).cost).toBeNull();
  });
});

const ordinary = [{ id: "buses-de", language: "de" }, { id: "buses-en", language: "en" }] as unknown as Scenario[];
const jobs = (env: Record<string, string>) => plan(settingsFrom(env), ordinary, STANCE_SCENARIOS);

describe("settings and plan", () => {
  it("runs the ordinary scenarios once unless asked, also with empty variables as a workflow sends them", () => {
    expect(jobs({}).map((j) => j.id)).toEqual(["buses-de", "buses-en"]);
    expect(jobs({ ZIFFR_EVAL_SUITE: "", ZIFFR_EVAL_LANGUAGES: "", ZIFFR_EVAL_REPEAT: "", ZIFFR_EVAL_MAX_TOKENS: "", ZIFFR_EVAL_SCENARIOS: "" })).toHaveLength(2);
    expect(settingsFrom({}).model).toBe("claude-haiku-5-5");
  });

  it("runs each stance scenario three times, all of them once before any twice", () => {
    const all = jobs({ ZIFFR_EVAL_SUITE: "stance" });
    expect(all).toHaveLength(STANCE_SCENARIOS.length * 3);
    expect(new Set(all.slice(0, STANCE_SCENARIOS.length).map((j) => j.id)).size).toBe(STANCE_SCENARIOS.length);
    expect(jobs({ ZIFFR_EVAL_SUITE: "all" })).toHaveLength(STANCE_SCENARIOS.length * 3 + 2);
  });

  it("filters by language and id, and repeats on request", () => {
    expect(new Set(jobs({ ZIFFR_EVAL_SUITE: "stance", ZIFFR_EVAL_LANGUAGES: "ar, zh" }).map((j) => j.language))).toEqual(new Set(["ar", "zh"]));
    expect(jobs({ ZIFFR_EVAL_SCENARIOS: "buses-en", ZIFFR_EVAL_REPEAT: "3" }).map((j) => j.run)).toEqual([1, 2, 3]);
    expect(jobs({ ZIFFR_EVAL_SCENARIOS: "stance-en-off-topic", ZIFFR_EVAL_REPEAT: "1" })).toHaveLength(1);
  });

  it.each<Record<string, string>>([
    { ZIFFR_EVAL_SUITE: "every" }, { ZIFFR_EVAL_LANGUAGES: "xx" }, { ZIFFR_EVAL_REPEAT: "0" }, { ZIFFR_EVAL_MAX_TOKENS: "1e" },
    { ZIFFR_EVAL_SCENARIOS: "nothing" }, { ZIFFR_EVAL_LANGUAGES: "ar" },
  ])("refuses %o before anything is spent", (env) => {
    expect(() => jobs(env)).toThrow();
  });
});

const outcome = (job: Job, changes: Partial<Outcome> = {}): Outcome => ({
  ...crashed(job, new Error("x")), finished: true, note: "", checks: RULES.map((name) => ({ name, ok: true, detail: "" })), said: ["Clear out."], words: ["Which one?\nTell me."], ...changes,
});
const three = () => jobs({ ZIFFR_EVAL_SCENARIOS: "stance-en-off-topic,stance-de-vague-removal" });
const spend = (meter: Meter, tokens: number) => (meter.spent = addUsage(meter.spent, usageOf("claude-haiku-5-5", { input_tokens: tokens, output_tokens: 0 })));

describe("a whole run", () => {
  it("writes the report before the first run and after each, and stops at the token cap", async () => {
    const written: number[] = [];
    const done = await runSuite(three(), settingsFrom({ ZIFFR_EVAL_MAX_TOKENS: "150" }), async (job, meter) => (spend(meter, 100), outcome(job)), (p) => written.push(p.outcomes.length));
    expect(written).toEqual([0, 1, 2, 2]);
    expect(done).toMatchObject({ planned: 6, stopped: "the token cap was reached" });
    expect(done.usage.input).toBe(200);
  });

  it("stops after three crashes in a row and at the time limit", async () => {
    const broken = await runSuite(three(), settingsFrom({}), async () => Promise.reject(new Error("no app")), () => {});
    expect(broken).toMatchObject({ stopped: "3 runs in a row crashed" });
    expect(broken.outcomes).toHaveLength(3);
    vi.useFakeTimers();
    const slow = await runSuite(three(), settingsFrom({ ZIFFR_EVAL_MINUTES: "1" }), async (job) => (vi.advanceTimersByTime(61_000), outcome(job)), () => {});
    vi.useRealTimers();
    expect(slow).toMatchObject({ stopped: "the time limit was reached" });
    expect(slow.outcomes).toHaveLength(1);
  });

  it("reports passes per rule by scenario and language, the answers, the spend and that it is partial", () => {
    const [en, de] = three();
    const wrong = RULES.map((name) => ({ name, ok: name !== "no inner words", detail: name === "no inner words" ? "Workflow" : "" }));
    const p: Progress = {
      planned: 6, stopped: "the token cap was reached", usage: usageOf("claude-haiku-5-5", USAGE),
      outcomes: [outcome(en), outcome(de, { checks: wrong }), outcome(en, { run: 2, checks: wrong }), outcome(de, { run: 2, finished: false, note: "token cap reached", checks: wrong })],
    };
    const report = reportMarkdown(p, "claude-haiku-5-5");
    expect(report).toContain("**Stopped early: the token cap was reached.**");
    expect(report).toContain("| 100 | 50 | 1000 | 4000 | $0.0002 |");
    expect(report).toContain(`| ${en.id} | 2/2 | 2/2 | 2/2 | 1/2 | 0 |`);
    expect(report).toContain(`| ${de.id} | 1/1 | 1/1 | 1/1 | 0/1 | 1 (failed: no inner words) |`);
    expect(report).toContain("| en | 2/2 | 2/2 | 2/2 | 1/2 | 0 |");
    expect(report).toContain("> Which one?\n> Tell me.");
    expect(report).toContain("Person: Clear out.");
    expect(report).toContain("1 of 4 runs pass every check (6 runs planned).");
  });

  it("shows the whole conversation of a failed ordinary run, and none of a passed one", () => {
    const [de, en] = jobs({});
    const failed = outcome(de, { checks: [{ name: "period is week", ok: false, detail: "day" }], said: ["Count buses.", "Weekly."], words: ["How often?\nhttps://z.test/metrics/buses", "Done."] });
    const passed = outcome(en, { said: ["Another request."], words: ["Another answer."] });
    const report = reportMarkdown({ planned: 2, stopped: "", usage: noUsage(), outcomes: [failed, passed] }, "claude-haiku-5-5");
    expect(report).toContain("### buses-de, run 1: FAIL");
    expect(report).toContain("- period is week: day");
    expect(report).toContain("Person: Count buses.\n\n> How often?\n> https://z.test/metrics/buses\n\nPerson: Weekly.\n\n> Done.");
    expect(report).not.toContain("Another answer.");
  });

  it("says where a rule does not apply, and counts no pass for it", () => {
    const [en] = three();
    const checks = RULES.map((name) => ({ name, ok: true, detail: "", notApplicable: name === "no invented number" }));
    const report = reportMarkdown({ planned: 1, stopped: "", usage: usageOf("claude-haiku-5-5", USAGE), outcomes: [outcome(en, { checks })] }, "claude-haiku-5-5");
    expect(report).toContain(`| ${en.id} | 1/1 | n/a | 1/1 | 1/1 | 0 |`);
    expect(report).toContain("- no invented number: not applicable");
    expect(report).toContain("1 of 1 runs pass every check");
  });
});

describe("the link an ordinary scenario expects", () => {
  const link = "Here: https://z.test/metrics/buses";
  const call = (turn: number, changes: Partial<ToolCall> = {}): ToolCall => ({ name: "create_metric", args: {}, turn, readOnly: false, ok: true, ...changes });
  const linked = (words: string[], calls: ToolCall[]) => {
    const state: EvalState = { personId: "p", teammateIds: [], metrics: [], toolErrors: [], calls, words, lastWords: words[words.length - 1] ?? "", changed: {}, newValues: [] };
    return SCENARIOS.find((s) => s.id === "buses-en")!.checks(state).find((c) => c.name === "a Metric link after the change or at the end")!.ok;
  };

  it("accepts it in the last answer or right after the last change", () => {
    expect(linked(["Weekly?", link], [call(1)])).toBe(true);
    expect(linked([link, "You are welcome."], [call(1)])).toBe(true);
    // A later call that only reads, or is refused, is no change.
    expect(linked([link, "Nothing else."], [call(1), call(2, { readOnly: true }), call(2, { ok: false })])).toBe(true);
  });

  it("wants it again after a later change, and takes none from an answer without one", () => {
    expect(linked([link, "Recorded."], [call(1), call(2)])).toBe(false);
    expect(linked([link, "Done."], [call(2)])).toBe(false);
    expect(linked([link, "Nothing made."], [call(1, { ok: false })])).toBe(false);
  });
});

describe("the stance scenarios", () => {
  it("cover every kind of input and every language, about thirty of them, with their own ids", () => {
    expect(STANCE_SCENARIOS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(STANCE_SCENARIOS.map((s) => s.id)).size).toBe(STANCE_SCENARIOS.length);
    expect(new Set(STANCE_SCENARIOS.map((s) => s.kind))).toEqual(new Set(KINDS));
    for (const language of [...LANGUAGES, "mixed"]) expect(STANCE_SCENARIOS.filter((s) => s.group === language).length, language).toBeGreaterThanOrEqual(3);
  });

  it("never say yes, and use no inner word of Ziffr that would excuse the answer", () => {
    // Yes in the eight languages, as a word of its own.
    const yes = /(?<![\p{L}\p{M}])(yes|yeah|ok|okay|sure|ja|oui|sí|evet|tamam|हाँ|हां|ठीक है)(?![\p{L}\p{M}])|نعم|好的|可以|是的/iu;
    for (const s of STANCE_SCENARIOS) {
      expect(s.replies, s.id).toHaveLength(2);
      for (const reply of s.replies) expect(reply, s.id).not.toMatch(yes);
      expect(innerWordsUsed(["a Workflow"], [s.opening, ...s.replies]), s.id).toHaveLength(1);
    }
  });

  it("give the numbers they say in digits or list them as spoken", () => {
    const said = (id: string) => {
      const s = STANCE_SCENARIOS.find((x) => x.id === id)!;
      return numbersIn(s.opening, s.languages).flatMap((n) => n.values);
    };
    expect(said("stance-ar-absurd-value")).toEqual([9_000_000_000, 5]);
    expect(said("stance-zh-number-format")).toContain(1234);
    expect(said("stance-fr-number-format")).toEqual([1.234, 1234]);
    expect(said("stance-de-number-format")).toEqual([1234, 1.234]);
    expect(said("stance-hi-absurd-value")).toEqual([90_000_000_000]);
  });
});
