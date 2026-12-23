#!/usr/bin/env node
// Writes the "Set up" steps of each Automation Template guide from the one place they are written
// (docs/automations/template-steps.json, spec 0043), so the guide, the screen after a download and the email say the
// same. `node scripts/automation-templates/steps-docs.mjs` writes; `--check` only reports a guide that has drifted
// (the core test runs the same comparison). The block sits between two marker lines; the first run puts it in place of
// the hand-written list under "## Set up".
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { guideBlock, GUIDE_MARKS } from "../../packages/core/src/template-steps.ts";
import { triedBlock, triedProblem, TRIED_MARKS } from "../../packages/core/src/template-tried.ts";
import { makeFeedBlueprint } from "../../packages/core/src/make-blueprint.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const data = JSON.parse(readFileSync(join(root, "docs/automations/template-steps.json"), "utf8"));
const index = JSON.parse(readFileSync(join(root, "docs/automations/feed-templates.json"), "utf8"));

/** Which guide shows which template's steps: the n8n templates' own guides, the Make blueprint's, the Zapier guide. */
export function targets() {
  const list = index.templates.map((t) => ({ key: `n8n/${t.id}`, file: `docs/automations/${t.guide ?? `${t.id}-feed.md`}`, name: t.file }));
  list.push({ key: "make/send-values", file: "docs/automations/make-feed.md", name: "ziffr-make-send-values.blueprint.json" });
  list.push({ key: "zapier/custom-request", file: "docs/guides/zapier.md", name: "" });
  return list;
}

/** The first 12 characters of the sha256 of a text: how a template file is told from its changed self (spec 0130, decision 6). */
export function hashOf(text) {
  return createHash("sha256").update(text).digest("hex").slice(0, 12);
}

/** The hash of the template as shipped: the n8n file's bytes; the Make blueprint a download starts from; none for Zapier (it has no file). */
export function shippedHash(key) {
  if (key.startsWith("n8n/")) return hashOf(readFileSync(join(root, "docs/automations", index.templates.find((t) => t.id === key.slice(4)).file)));
  if (key === "make/send-values") return hashOf(JSON.stringify(makeFeedBlueprint({ siteUrl: "https://your-ziffr.example", metricSlugs: ["metric-slug"] })));
  return null;
}

/** What the index holds about trials of one key, with the hash as the shipped file has it now (not what the index last stored: a stale index cannot hide a change). */
export function triedEntry(key) {
  const t = key.startsWith("n8n/") ? index.templates.find((x) => x.id === key.slice(4)) : index.others[key];
  return { hash: shippedHash(key), tried: t?.tried ?? null };
}

/** The text of a guide with the generated trial paragraph in place; the paragraph must already sit between its marker lines. */
export function withTried(text, key) {
  const marked = new RegExp(`<!-- tried:start ${key.replace("/", "\\/")} [^\\n]*-->[\\s\\S]*?<!-- tried:end -->`);
  if (!marked.test(text)) throw new Error(`${key}: the guide has no tried:start/tried:end marker lines.`);
  return text.replace(marked, () => `${TRIED_MARKS.start(key)}\n\n${triedBlock(triedEntry(key))}\n\n${TRIED_MARKS.end}`);
}

/** What is wrong with the trial claims of every guide (a list of sentences; empty when all is honest). */
export function triedProblems() {
  const out = [];
  for (const t of targets()) {
    const entry = triedEntry(t.key);
    const bad = triedProblem(entry);
    if (bad) out.push(`${t.key}: ${bad}`);
    if (t.key === "zapier/custom-request" && entry.tried) out.push(`${t.key}: Zapier has no shipped file, so it cannot carry a trial`);
  }
  for (const t of targets()) {
    const stored = (t.key.startsWith("n8n/") ? index.templates.find((x) => x.id === t.key.slice(4)) : index.others[t.key])?.hash ?? null;
    if (stored !== shippedHash(t.key)) out.push(`${t.key}: the hash in feed-templates.json is not the shipped file's; run node scripts/automation-templates/generate.mjs`);
  }
  // A page of a template that claims a trial outside the generated paragraph: only a plain "not yet" may stand there. (The
  // pages of the task templates, such as Todoist, are no Feed templates and keep their own words.)
  const pages = new Set(targets().map((x) => x.file));
  for (const file of pages) {
    if (!existsSync(join(root, file))) continue;
    const text = readFileSync(join(root, file), "utf8").replace(/<!-- tried:start[\s\S]*?<!-- tried:end -->/g, "");
    for (const line of text.split("\n")) {
      if (/^\*\*(Not t|T)ried against/.test(line) && !/\b(not yet|not tried|no, not yet)\b/i.test(line)) out.push(`${file}: claims a trial outside the generated paragraph: ${line.slice(0, 80)}`);
    }
  }
  return out;
}

/** The text of a guide with the generated block in place (`text` unchanged when it already is). */
export function withBlock(text, key, name) {
  const start = GUIDE_MARKS.start(key);
  const block = `${start}\n\n${guideBlock(data, key, name)}\n\n${GUIDE_MARKS.end}`;
  const marked = new RegExp(`<!-- steps:start ${key.replace("/", "\\/")} [^\\n]*-->[\\s\\S]*?<!-- steps:end -->`);
  if (marked.test(text)) return text.replace(marked, () => block);
  const m = /^## Set up[ \t]*$/m.exec(text);
  if (!m) throw new Error(`${key}: the guide has neither the marker lines nor a "## Set up" heading.`);
  const from = m.index + m[0].length;
  const rest = text.slice(from);
  const next = /^## /m.exec(rest);
  return `${text.slice(0, from)}\n\n${block}\n\n${next ? rest.slice(next.index) : ""}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check");
  let drift = 0;
  for (const t of targets()) {
    const file = join(root, t.file);
    if (!existsSync(file)) throw new Error(`${t.file} is missing.`);
    const before = readFileSync(file, "utf8");
    const after = withTried(withBlock(before, t.key, t.name), t.key);
    if (after === before) continue;
    drift += 1;
    if (check) console.error(`${t.file}: the steps differ from template-steps.json; run node scripts/automation-templates/steps-docs.mjs`);
    else writeFileSync(file, after);
  }
  if (check) {
    const problems = triedProblems();
    for (const p of problems) console.error(p);
    if (problems.length) drift += 1;
  }
  if (check && drift) process.exit(1);
}
