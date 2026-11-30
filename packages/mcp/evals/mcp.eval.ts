// The MCP scenario evals (tickets #614 and #1497; GLOSSARY: Metric), run by `pnpm --filter @ziffr/mcp eval`: needs the
// app (ZIFFR_TEST_URL, default http://localhost:3000) and its local Supabase running, and ANTHROPIC_API_KEY in the
// environment (without it the evals say so and skip). The settings are listed in ../README.md. Failing scenarios do
// not fail the run (the report says what failed); ZIFFR_EVAL_STRICT=1 makes them.
import { writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { runScenario } from "./harness";
import { reportMarkdown } from "./report";
import { SCENARIOS } from "./scenarios";
import { STANCE_SCENARIOS } from "./stance";
import { plan, runSuite, settingsFrom } from "./suite";

// No test timeout: a long run would be thrown away by it. Each run has its own limit, ZIFFR_EVAL_MINUTES bounds the
// whole run, and the report is written after every run (suite.ts).
it.skipIf(!process.env.ANTHROPIC_API_KEY)("the scenarios", async () => {
  const settings = settingsFrom(process.env);
  const jobs = plan(settings, SCENARIOS, STANCE_SCENARIOS);
  const anthropic = new Anthropic();
  const progress = await runSuite(
    jobs, settings,
    (job, meter, deadline) => runScenario(job, { url: settings.url, model: settings.model, anthropic, meter, deadline }),
    (p) => writeFileSync(settings.report, reportMarkdown(p, settings.model)),
  );
  console.log(reportMarkdown(progress, settings.model));
  if (settings.strict) expect(progress.outcomes.flatMap((o) => o.checks).filter((c) => !c.ok)).toEqual([]);
}, 0);

if (!process.env.ANTHROPIC_API_KEY) console.log("MCP evals skipped: ANTHROPIC_API_KEY is not set.");
