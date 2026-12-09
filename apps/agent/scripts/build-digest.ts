// Build step of the Sales Agent (spec 0099 ticket 1): writes build/digest.md and build/chunks.json from the allow-listed
// published docs, then checks the size. With ANTHROPIC_API_KEY set it also gets the exact count from the token-count API.
import { refreshVideosFile } from "../src/video-length.ts";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { listCorpus } from "../src/corpus.ts";
import { chunkMarkdown, type Chunk } from "../src/chunks.ts";
import { syncPlans } from "../src/plans-page.ts";
import { buildDigest, type PlansBlock } from "../src/digest.ts";
import { DIGEST_MAX_TOKENS, DIGEST_TARGET_TOKENS, estimateTokens } from "../src/tokens.ts";
import { MODEL } from "../src/pricing.ts";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const out = resolve(here, "../build");
mkdirSync(out, { recursive: true });

// Plans come from the website's pricing page when it is next to this repo (path: --pricing-page or PRICING_PAGE); otherwise the
// committed plans.json stays. A page that no longer parses fails the build.
const flag = process.argv.indexOf("--pricing-page");
const pricingPage = resolve((flag >= 0 ? process.argv[flag + 1] : undefined) ?? process.env.PRICING_PAGE ?? join(root, "../ziffr-website/src/pages/pricing.astro"));
const plansFile = join(here, "../content/plans.json");
console.log(syncPlans(pricingPage, plansFile) ? `plans: refreshed from ${pricingPage}` : `plans: ${pricingPage} not found, keeping the committed plans.json`);
const plans = JSON.parse(readFileSync(plansFile, "utf8")) as PlansBlock;
const faq = readFileSync(join(here, "../content/faq.md"), "utf8");
const positioning = readFileSync(join(here, "../content/positioning.md"), "utf8");
const digest = buildDigest((p) => readFileSync(join(root, p), "utf8"), plans, faq, positioning);
writeFileSync(join(out, "digest.md"), digest);

const chunks: Chunk[] = listCorpus(root).flatMap((p) => chunkMarkdown(p, readFileSync(join(root, p), "utf8")));
writeFileSync(join(out, "chunks.json"), JSON.stringify(chunks));
copyFileSync(join(here, "../content/suggested.json"), join(out, "suggested.json"));
// Soft step: film lengths come from YouTube; when it cannot be reached the committed lengths stay and the build goes on.
try { await refreshVideosFile(join(here, "../content/videos.json")); } catch (e) { console.warn(`WARNING: film lengths not refreshed: ${e instanceof Error ? e.message : "unknown error"}`); }
copyFileSync(join(here, "../content/videos.json"), join(out, "videos.json"));
copyFileSync(join(here, "../content/cache-questions.json"), join(out, "cache-questions.json"));

const est = estimateTokens(digest);
console.log(`digest: ${digest.length} chars, about ${est} tokens (offline estimate); ${chunks.length} chunks from ${new Set(chunks.map((c) => c.path)).size} files`);
let exact: number | null = null;
if (process.env.ANTHROPIC_API_KEY) {
  const r = await new Anthropic().messages.countTokens({ model: MODEL, system: digest, messages: [{ role: "user", content: "Hi" }] });
  exact = r.input_tokens;
  writeFileSync(join(out, "digest-tokens.json"), JSON.stringify({ exact, estimate: est }));
  console.log(`digest: exactly ${exact} tokens (token-count API, including a 1-word question)`);
}
const n = exact ?? est;
if (n > DIGEST_MAX_TOKENS) { console.error(`Digest too big: ${n} > ${DIGEST_MAX_TOKENS}`); process.exit(1); }
if (n < DIGEST_TARGET_TOKENS.min || n > DIGEST_TARGET_TOKENS.max) console.warn(`Note: outside the ideal ${DIGEST_TARGET_TOKENS.min}-${DIGEST_TARGET_TOKENS.max} tokens.`);
