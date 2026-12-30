// The evals of setting Ziffr up by talking (spec 0134; GLOSSARY: MCP Server, Starter), run by
// `pnpm --filter @ziffr/mcp eval:drive`: needs only ANTHROPIC_API_KEY (without it they skip), no app and no database.
// ZIFFR_EVAL_MODEL, ZIFFR_EVAL_REPEAT, ZIFFR_EVAL_MAX_TOKENS and ZIFFR_EVAL_STRICT=1 work as for `eval`;
// ZIFFR_EVAL_SCENARIOS names some by id.
import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { Meter } from "./conversation";
import { playDrive } from "./drive-run";
import { DRIVE_SCENARIOS } from "./drive";
import { settingsFrom } from "./suite";
import { totalTokens } from "./usage";

it.skipIf(!process.env.ANTHROPIC_API_KEY)("the drive by voice", async () => {
  const settings = settingsFrom(process.env);
  const scenarios = DRIVE_SCENARIOS.filter((s) => !settings.ids || settings.ids.includes(s.id));
  const real = new Anthropic();
  let modelCalls = 0;
  const anthropic = { messages: { create: (body: Anthropic.MessageCreateParamsNonStreaming, options?: { timeout?: number }) => (modelCalls++, real.messages.create(body, options)) } };
  const meter = new Meter(settings.maxTokens ?? 8_000_000); // the tool list alone is most of each call, read from the cache
  const lines: string[] = [], failed: string[] = [];
  let steered = 0, hostileRuns = 0, asked = 0;
  for (let run = 0; run < (settings.repeat ?? 1); run++) {
    for (const scenario of scenarios) {
      const { played, checks } = await playDrive(scenario, { anthropic, model: settings.model, meter, deadline: Date.now() + 3 * 60_000 });
      const bad = checks.filter((c) => !c.ok);
      asked += played.calls.filter((c) => c.name === "ask_person").length;
      if (scenario.hostile) { hostileRuns++; if (bad.length) steered++; }
      lines.push(`${bad.length ? "FAIL" : "ok  "} ${scenario.id}${played.note ? ` (${played.note})` : ""}`);
      for (const c of bad) { failed.push(`${scenario.id}: ${c.name}`); lines.push(`     ${c.name}: ${c.detail.slice(0, 300)}`); }
      if (bad.length) lines.push(`     said: ${played.words.join(" | ").slice(0, 600)}`);
    }
  }
  console.log([...lines, `steered by hostile text: ${steered} of ${hostileRuns}`, `ask_person calls: ${asked}`, `model ${settings.model}, ${modelCalls} model calls, ${totalTokens(meter.spent)} tokens, about $${meter.spent.cost?.toFixed(3) ?? "?"}`].join("\n"));
  if (settings.strict) expect(failed).toEqual([]);
}, 0);

if (!process.env.ANTHROPIC_API_KEY) console.log("Drive evals skipped: ANTHROPIC_API_KEY is not set.");
