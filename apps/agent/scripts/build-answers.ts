// Offline step of the Sales Agent (spec 0099): asks the model each known question once and writes build/answers.json, which the
// service loads at start into its answer cache. The live service never writes the cache, so a crafted visitor message can never
// store an answer. Run it yourself, after `pnpm build:digest`, with your key in the environment of this one command:
//   ANTHROPIC_API_KEY=... pnpm --filter @ziffr/agent build:answers
// It costs about one answer per known question (40 or so calls). Read build/answers.json before deploying: it is what visitors get.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { answer } from "../src/agent.ts";
import { digestHash } from "../src/cache.ts";
import type { Chunk } from "../src/chunks.ts";
import { filterMessage } from "../src/guard.ts";
import { buildIndex, searchDocs } from "../src/search.ts";
import { loadConfig } from "../src/config.ts";

if (!process.env.ANTHROPIC_API_KEY) { console.error("Set ANTHROPIC_API_KEY in the environment of this command."); process.exit(1); }
const here = dirname(fileURLToPath(import.meta.url));
const build = resolve(here, "../build");
const digest = readFileSync(join(build, "digest.md"), "utf8");
const index = buildIndex(JSON.parse(readFileSync(join(build, "chunks.json"), "utf8")) as Chunk[]);
const suggested = JSON.parse(readFileSync(join(here, "../content/suggested.json"), "utf8")) as string[];
const more = JSON.parse(readFileSync(join(here, "../content/cache-questions.json"), "utf8")) as string[];
const cfg = loadConfig({ SESSION_SECRET: "x", IP_SALT: "x", TURNSTILE_SECRET: "x" });
const client = new Anthropic({ maxRetries: 1, timeout: 30_000 });

const answers: Record<string, string> = {};
let cost = 0;
for (const q of new Set([...suggested, ...more])) {
  if (filterMessage(q) !== null) { console.warn(`skipped (the live filter would refuse it): ${q}`); continue; }
  const r = await answer({ client, digest, search: (s) => searchDocs(index, s), sessionTokens: 0, sessionTokenCap: cfg.sessionTokenCap, bookingUrl: cfg.bookingUrl, captureLead: () => ({ ok: false, reason: "offline" }) }, [{ role: "user", content: q }]);
  cost += r.costUsd;
  // Only clean answers are kept: no cut-off, no lead, and not an "I do not have it" answer.
  if (r.cut !== null || r.leadCaptured || /do not have (the|an) (price|answer)/i.test(r.text)) { console.warn(`not stored (${r.cut ?? "no answer"}): ${q}`); continue; }
  answers[q] = r.text;
}
writeFileSync(join(build, "answers.json"), JSON.stringify({ digestHash: digestHash(digest), answers }, null, 2));
console.log(`${Object.keys(answers).length} answers written to build/answers.json (about $${cost.toFixed(3)}).`);
