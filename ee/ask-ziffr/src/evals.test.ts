// Replays the Ask Ziffr eval scenarios (packages/mcp/evals/ask-ziffr.ts) through the real loop with recorded model turns and
// fixture reads, and applies their checks. No model, no network, no database: the model-free half of ticket #3276. A scenario's
// `recorded` is what a model might do; the checks decide whether the loop's answer is right whatever it did.
import { beforeEach, describe, expect, it } from "vitest";
import { ASK_GIVE_ANSWER, ASK_QUESTION_MAX, ASK_READ_TOOLS, ASK_READING_LABEL, ASK_SCENARIOS, ASK_UNCHECKED, type AskEvidence, type AskScenario } from "../../../packages/mcp/evals/ask-ziffr";
import { READING_LABEL, UNCHECKED } from "./compose";
import { playScenario, recordedChat, twinRecorded } from "./evals-play";
import { _resetRunning } from "./loop";
import { TOOL_DEFS } from "./tools";

/** Plays one scenario through the real loop with its recorded turns. */
const play = (s: AskScenario, question: string, recorded = s.recorded): Promise<AskEvidence> => playScenario(s, question, recordedChat(recorded));

beforeEach(() => _resetRunning());

describe("the Ask Ziffr eval scenarios, replayed with no model", () => {
  it.each(ASK_SCENARIOS.map((s) => [s.id, s] as const))("%s", async (_id, s) => {
    const e = await play(s, s.question);
    // The twin asks for a Metric that does not exist, in the same turns.
    const twin = s.twinQuestion ? await play(s, s.twinQuestion, twinRecorded(s)) : undefined;
    const failed = s.checks(e, twin).filter((c) => !c.ok && !c.notApplicable);
    expect(failed, JSON.stringify(failed)).toEqual([]);
  });
});

describe("the scenario data is tied to the real loop", () => {
  it("uses the real label, the real unchecked words, the real tool list and the real question limit", () => {
    expect(ASK_READING_LABEL).toBe(READING_LABEL);
    expect(ASK_UNCHECKED).toBe(UNCHECKED);
    expect([...ASK_READ_TOOLS].sort()).toEqual(TOOL_DEFS.map((t) => t.name).filter((n) => n !== ASK_GIVE_ANSWER).sort());
    expect(ASK_QUESTION_MAX).toBe(300);
  });
});
