#!/usr/bin/env node
// Writes the "Set up" steps of each Automation Template guide from the one place they are written
// (docs/automations/template-steps.json, spec 0043), so the guide, the screen after a download and the email say the
// same. `node scripts/automation-templates/steps-docs.mjs` writes; `--check` only reports a guide that has drifted
// (the core test runs the same comparison). The block sits between two marker lines; the first run puts it in place of
// the hand-written list under "## Set up".
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { guideBlock, GUIDE_MARKS } from "../../packages/core/src/template-steps.ts";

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
    const after = withBlock(before, t.key, t.name);
    if (after === before) continue;
    drift += 1;
    if (check) console.error(`${t.file}: the steps differ from template-steps.json; run node scripts/automation-templates/steps-docs.mjs`);
    else writeFileSync(file, after);
  }
  if (check && drift) process.exit(1);
}
