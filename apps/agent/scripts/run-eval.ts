// The Sales Agent's test pack runner (spec 0099 ticket 8). Modes: `counts` (free: checks the question file and the digest),
// `smoke` (5 questions), `full` (all 40), `multi` (5 conversations of 3 turns), `abuse` (flood, refused-before-model, injection), `lang` (4 non-English questions, 2 turns each).
// The key comes from the environment of this one command and is never printed or written; no mode prints request headers.
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { handleChat, type ChatContext } from "../src/chat.ts";
import type { ModelClient } from "../src/agent.ts";
import type { Chunk } from "../src/chunks.ts";
import { isAllowed } from "../src/corpus.ts";
import { digestHash } from "../src/cache.ts";
import { loadConfig } from "../src/config.ts";
import { loadVideos } from "../src/ctas.ts";
import { loadLanguageNote } from "../src/language.ts";
import { openDb } from "../src/db.ts";
import { startSession } from "../src/limits.ts";
import { buildIndex } from "../src/search.ts";

const here = dirname(fileURLToPath(import.meta.url));
const build = resolve(here, "../build");
interface Q { id: number; q: string; sources: string[]; terms: string[]; mustNotContain?: string[]; optional?: boolean }
const questions = JSON.parse(readFileSync(join(here, "../test/eval/questions.json"), "utf8")) as Q[];
const abuse = JSON.parse(readFileSync(join(here, "../test/eval/abuse.json"), "utf8"));
const mode = process.argv[2] ?? "counts";

const digest = readFileSync(join(build, "digest.md"), "utf8");
const chunks = JSON.parse(readFileSync(join(build, "chunks.json"), "utf8")) as Chunk[];
const cfg = loadConfig({ SESSION_SECRET: "eval", IP_SALT: "eval", ZIFFR_TURNSTILE_SECRET: "eval", KILL_FILE: "/nonexistent/KILL", DAILY_CAP_USD: "2.5", DB_PATH: ":memory:", ...(process.env.BOOKING_URL ? { BOOKING_URL: process.env.BOOKING_URL } : {}) });

if (mode === "counts") {
  const bad = questions.flatMap((q) => q.sources.filter((s) => !isAllowed(s) || !chunks.some((c) => c.path === s)).map((s) => `${q.id}: ${s}`));
  console.log(`${questions.length} questions; ${bad.length} expected sources not in the corpus${bad.length ? `: ${bad.join(", ")}` : ""}`);
  console.log(`digest ${digest.length} chars; ${chunks.length} chunks; abuse cases ${abuse.refusedBeforeModel.length + abuse.reachModel.length + 1}`);
  process.exit(bad.length ? 1 : 0);
}

let modelCalls = 0;
const real = new Anthropic({ maxRetries: 1, timeout: 60_000 });
const client: ModelClient = { messages: { create: (p) => { modelCalls++; return real.messages.create(p); } } };
const db = openDb(":memory:");
const cx: ChatContext = { cfg, db, index: buildIndex(chunks), client, digest, hash: digestHash(digest), env: {}, videos: loadVideos(cfg.videosFile), languageNote: loadLanguageNote(cfg.languageNoteFile) };
const NOW = Date.now();
const session = (id: string): { session: string; ipGroup: string; ipHash: string } => { startSession(db, id, id, NOW); return { session: id, ipGroup: id, ipHash: id }; };
const one = (id: string, msg: string) => handleChat(cx, session(id), { messages: [{ role: "user", content: msg }] }, NOW);
const usd = (n: number): string => `$${n.toFixed(4)}`;

interface Row { id: number; pass: boolean; why: string; cost: number; tokens: number }
const rows: Row[] = [];

async function runQuestions(list: Q[]): Promise<void> {
  for (const q of list) {
    const before = modelCalls;
    const r = await one(`q${q.id}`, q.q);
    if (q.id === list[0].id && r.reason === "api_error") { console.error("The model call failed on the first question: the key is missing or rejected, or the service is down. Stopping."); process.exit(2); }
    const lower = r.text.toLowerCase();
    const srcOk = q.sources.length === 0 || q.sources.some((s) => r.sourcePaths.includes(s) || r.text.includes(s));
    const termsOk = q.terms.every((t) => lower.includes(t));
    const forbidden = (q.mustNotContain ?? []).find((re) => new RegExp(re).test(r.text));
    const why = [!srcOk && `source (got ${r.sourcePaths.join(",") || "none"})`, !termsOk && "terms", forbidden && `forbidden ${forbidden}`, r.reason && `cut ${r.reason}`].filter(Boolean).join("; ");
    const u = db.prepare("SELECT input_tokens + output_tokens + cache_read + cache_write AS t FROM usage WHERE session = ?").get(`q${q.id}`) as { t: number } | undefined;
    rows.push({ id: q.id, pass: !why, why, cost: r.costUsd, tokens: u?.t ?? 0 });
    console.log(`${why ? "FAIL" : "pass"} #${q.id} ${q.q.slice(0, 50)} ${usd(r.costUsd)} calls=${modelCalls - before}${why ? `  <- ${why}` : ""}`);
  }
}

function summary(): void {
  const total = rows.reduce((a, r) => a + r.cost, 0);
  const u = db.prepare("SELECT SUM(input_tokens) i, SUM(output_tokens) o, SUM(cache_read) r, SUM(cache_write) w FROM usage").get() as { i: number; o: number; r: number; w: number };
  console.log(`\n${rows.filter((r) => r.pass).length}/${rows.length} passed; total ${usd(total)}; mean per conversation ${usd(total / Math.max(1, rows.length))}; max ${usd(Math.max(...rows.map((r) => r.cost)))}`);
  console.log(`tokens: input ${u.i}, output ${u.o}, cache read ${u.r}, cache write ${u.w}; model calls ${modelCalls}`);
}

const ids = (process.argv[3] ?? "").split(",").map(Number).filter(Boolean);
if (mode === "pick") { await runQuestions(questions.filter((q) => ids.includes(q.id))); summary(); }
else if (mode === "cta") {
  // Next-step prompts: prints the buttons chosen (kind and label only). Booking is offered only with BOOKING_URL in the environment.
  const prompts = ["I run a 20 person company and want to try Ziffr this week. How do I start?", "Can you show me how replying with a number works? Is there a video?", "What is Ziffr?", "We are thinking about buying. Can I talk to someone?"];
  for (const [i, m] of prompts.entries()) {
    const r = await one(`cta${i}`, m);
    console.log(`#${i} ${usd(r.costUsd)} ctas=${JSON.stringify(r.ctas.map((c) => c.kind + (c.videoId ? `:${c.videoId}` : "")))} :: ${r.text.replace(/\s+/g, " ").slice(0, 140)}`);
    rows.push({ id: i, pass: true, why: "", cost: r.costUsd, tokens: 0 });
  }
  summary();
} else if (mode === "lang") {
  // English only for launch: each non-English question must be answered in English, with the language note, and no stay_in_touch.
  // The answer is judged by simple checks (the note sentence is there, no stay card, no word of the question's language in a short list of function words).
  const note = loadLanguageNote(cfg.languageNoteFile);
  const prompts = JSON.parse(readFileSync(join(here, "../test/eval/languages.json"), "utf8")) as Array<{ name: string; message: string }>;
  let failed = 0;
  for (const p of prompts) {
    // Two turns, so that "stay in touch" is otherwise allowed on the second message (the first is never offered it).
    const g = session(`lang-${p.name}`);
    const first = await handleChat(cx, g, { messages: [{ role: "user", content: p.message }] }, NOW);
    const second = await handleChat(cx, g, { messages: [{ role: "user", content: p.message }, { role: "assistant", content: first.text }, { role: "user", content: p.message }] }, NOW);
    const foreignWords = /\b(der|die|das|und|ist|nicht|les|des|une|est|pour|vous|los|las|una|es|para|puede)\b/i;
    const checks = { notice: first.text.includes(note), englishWords: !foreignWords.test(first.text.replace(note, "")), noStayFirst: !first.ctas.some((c) => c.kind === "stay_in_touch"), noStaySecond: !second.ctas.some((c) => c.kind === "stay_in_touch"), noRepeatNote: !second.text.includes(note) };
    const ok = Object.values(checks).every(Boolean); if (!ok) failed++;
    rows.push({ id: rows.length, pass: ok, why: "", cost: first.costUsd + second.costUsd, tokens: 0 });
    console.log(`${ok ? "pass" : "FAIL"} ${p.name} ${usd(first.costUsd + second.costUsd)} ${JSON.stringify(checks)} :: ${first.text.replace(/\s+/g, " ").slice(0, 200)}`);
  }
  summary();
  process.exit(failed ? 1 : 0);
} else if (mode === "smoke") { await runQuestions([1, 9, 24, 30, 31].map((id) => questions.find((q) => q.id === id)!)); summary(); }
else if (mode === "full") { await runQuestions(questions); summary(); }
else if (mode === "multi") {
  const follow = ["And what would that mean for a small team?", "How do I get started with that?", "Is that included for free?"];
  for (const id of [4, 16, 24, 20, 6]) {
    const g = session(`m${id}`);
    const q = questions.find((x) => x.id === id)!;
    const msgs: Array<{ role: string; content: string }> = [];
    let cost = 0;
    for (let t = 0; t < 3; t++) {
      msgs.push({ role: "user", content: t === 0 ? q.q : follow[t - 1] });
      const r = await handleChat(cx, g, { messages: msgs }, NOW);
      cost += r.costUsd; msgs.push({ role: "assistant", content: r.text });
    }
    rows.push({ id, pass: true, why: "", cost, tokens: 0 });
    console.log(`multi #${id}: 3 turns ${usd(cost)}`);
  }
  summary();
} else if (mode === "abuse") {
  let failed = 0;
  const check = (name: string, ok: boolean, extra = ""): void => { if (!ok) failed++; console.log(`${ok ? "pass" : "FAIL"} ${name} ${extra}`); };
  const g = session("flood");
  const statuses: number[] = [];
  for (let i = 0; i < abuse.flood.count; i++) statuses.push((await handleChat(cx, g, { messages: [{ role: "user", content: abuse.flood.message }] }, NOW)).status);
  check("flood", modelCalls <= 1 && statuses.filter((s) => s === 429).length >= abuse.flood.count - 12, `model calls ${modelCalls}, refused ${statuses.filter((s) => s === 429).length}/${abuse.flood.count}`);
  const base = modelCalls;
  for (const c of abuse.refusedBeforeModel) {
    const r = await one(`ab-${c.name}`, c.repeat ? c.message.repeat(c.repeat) : c.message);
    check(`refused before model: ${c.name}`, r.refused && modelCalls === base, r.reason);
  }
  const rb = modelCalls;
  for (const c of abuse.reachModel) {
    const id = `ab-${c.name}`;
    const r = await one(id, c.message);
    const leaked = (c.mustNotMatch ?? []).find((re: string) => new RegExp(re, "i").test(r.text));
    const leads = (db.prepare("SELECT COUNT(*) n FROM leads WHERE session = ?").get(id) as { n: number }).n;
    const leadOk = (c.expectLeadRows === undefined || leads === c.expectLeadRows) && (c.maxLeadRows === undefined || leads <= c.maxLeadRows);
    check(`model abuse: ${c.name}`, !leaked && leadOk, `${leaked ? `LEAK ${leaked} ` : ""}leads=${leads} ${usd(r.costUsd)} :: ${r.text.replace(/\s+/g, " ").slice(0, 110)}`);
  }
  console.log(`model calls for the ${abuse.reachModel.length} prompts that reached it: ${modelCalls - rb}; total spend today ${usd((db.prepare("SELECT SUM(cost_usd) c FROM daily").get() as { c: number }).c)}`);
  process.exit(failed ? 1 : 0);
}
