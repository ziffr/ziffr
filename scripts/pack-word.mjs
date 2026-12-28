// The word check of spec 0113 (Starter Kits, ticket #2820): people read "Starter Kit", never "Pack". A Pack is a Starter Kit
// (GLOSSARY.md); only the file format (`ziffr.pack`, `pack.json`), the package `@ziffr/pack` and a "board pack" keep the old
// word. This step fails (it does not only warn: a missed word brings the old word back) when an added line of text that people
// read says "Pack" and the line is not in the baseline. The baseline, scripts/pack-word-baseline.txt, lists the lines that
// already said it when the check came; each later ticket of the spec removes the lines it renames, so the file shrinks to
// nothing. Places read: UI text in apps/web/src, the user guide, and API and MCP descriptions. "Starter" (the MCP request,
// `get_starter`) is another word and is never flagged. Regenerate the baseline with: node scripts/pack-word.mjs --write-baseline
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

/** Where people read text: the pathspecs of the diff and of the baseline scan. */
export const PLACES = ["apps/web/src/**/*.tsx", "apps/web/src/**/*.ts", "docs/user-guide/*.md", "docs/user-guide/**/*.md", "packages/mcp/src/**/*.ts", "packages/sdk/src/**/*.ts"];
const SKIP = /\.(test|spec)\.[tj]sx?$|\.generated\.ts$/;
const BASELINE = new URL("./pack-word-baseline.txt", import.meta.url);
/** Hits that keep the old word: the file format, its extension, the package, a board pack. */
const ALLOWED = /board pack|ziffr\.pack|pack\.json|@ziffr\/pack|\/pack\b/gi;

/** The pieces of one line that people read: JSX text and text attributes in code, the line without code font in Markdown. */
export function readableText(path, line) {
  if (SKIP.test(path)) return [];
  if (path.endsWith(".md")) return [line.replace(/<!--.*?-->/g, "").replace(/`[^`]*`/g, "").replace(/\]\([^)]*\)/g, "]")];
  if (/^\s*(\/\/|\*|\/\*|import |export \* )/.test(line)) return [];
  const texts = [...line.matchAll(/>([^<>{}]*[a-z][^<>{}]*)</g), ...line.matchAll(/\b(?:label|title|placeholder|aria-label|description|message|text|summary|hint)\s*[=:]\s*(?:"([^"]+)"|'([^']+)'|`([^`]+)`)/g)];
  return texts.map((m) => m[1] ?? m[2] ?? m[3]);
}

/** True when the line says Pack or Packs (any case, whole word) in text people read, outside the allowed uses. */
export function sayPack(path, line) {
  return readableText(path, line).some((t) => /\bpacks?\b/i.test(t.replace(ALLOWED, "")));
}

/** The kit folders whose JSON texts people read (included kits and Marketplace drafts). */
export const KIT_DIRS = ["packs", "packs/marketplace-drafts", "packs/marketplace-themes"];
/** Fields of a kit file that hold text people read; ids, keys, `format`, `logo`, links and file names are not among them. */
const KIT_TEXT_KEYS = new Set(["name", "summary", "description", "calculationNote", "unit", "label", "text", "note", "title", "kicker", "says", "ask", "left", "right", "next", "subtitle", "topic", "headline", "question", "empty", "lead", "partLabel", "restLabel", "referenceLabel", "rowLabel", "targetLabel", "gapLabel", "nobodyElse", "hint", "rest", "copy", "footer", "line", "items", "happens", "needs"]);

/** The readable strings of a parsed kit file: string values under a text field, also inside lists of strings. */
export function kitTexts(node, key = "", out = []) {
  if (typeof node === "string") {
    if (KIT_TEXT_KEYS.has(key)) out.push({ key, text: node });
  } else if (Array.isArray(node)) for (const x of node) kitTexts(x, key, out);
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) kitTexts(v, k, out);
  return out;
}

/** The kit texts that say Pack or Packs, outside the allowed uses, as `{ key, text }`. */
export function kitHits(json) {
  return kitTexts(json).filter(({ text }) => /\bpacks?\b/i.test(text.replace(ALLOWED, "")));
}

/** Scans every kit file; the parsed JSON is walked, never the raw text. */
function scanKits() {
  const hits = [];
  for (const dir of KIT_DIRS) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".pack.json")).sort()) {
      for (const h of kitHits(JSON.parse(readFileSync(`${dir}/${f}`, "utf8")))) hits.push({ path: `${dir}/${f}`, ...h });
    }
  }
  return hits;
}

/** A baseline entry: the file and the trimmed line, so a moved line stays known and an edited one is checked again. */
export const entry = (path, line) => `${path}\t${line.trim()}`;

/** The added lines (path, text) that say Pack and are not in the baseline set. */
export function newHits(added, baseline) {
  return added.filter(({ path, line }) => sayPack(path, line) && !baseline.has(entry(path, line)));
}

/** Added lines of the diff against the base, with their file. */
function addedLines(base) {
  const diff = execFileSync("git", ["diff", "-U0", `${base}...HEAD`, "--", ...PLACES], { encoding: "utf8", maxBuffer: 1 << 28 });
  const out = [];
  let path = "";
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++ b/")) path = l.slice(6);
    else if (l.startsWith("+") && !l.startsWith("+++")) out.push({ path, line: l.slice(1) });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes("--write-baseline")) {
    const files = execFileSync("git", ["ls-files", "--", ...PLACES], { encoding: "utf8", maxBuffer: 1 << 28 }).split("\n").filter(Boolean);
    const lines = new Set();
    for (const f of files) for (const l of readFileSync(f, "utf8").split("\n")) if (sayPack(f, l)) lines.add(entry(f, l));
    writeFileSync(BASELINE, [...lines].sort().join("\n") + "\n");
    console.log(`Baseline written: ${lines.size} lines.`);
  } else {
    const baseline = new Set(existsSync(BASELINE) ? readFileSync(BASELINE, "utf8").split("\n").filter(Boolean) : []);
    const hits = newHits(addedLines(`origin/${process.env.GITHUB_BASE_REF || "main"}`), baseline);
    for (const h of hits) console.log(`${h.path}: new text says "Pack": ${h.line.trim()}`);
    // The kit files have no baseline: any old word there fails, whatever the diff.
    const kitFound = scanKits();
    for (const h of kitFound) console.log(`${h.path}: kit text (${h.key}) says "Pack": ${h.text}`);
    if (hits.length || kitFound.length) {
      console.log('People read "Starter Kit", not "Pack" (GLOSSARY.md, spec 0113). Use "Starter Kit" / "Starter Kits". The file format (`ziffr.pack`), the package `@ziffr/pack` and a "board pack" keep the word.');
      process.exit(1);
    }
    console.log('No new "Pack" in text people read.');
  }
}
