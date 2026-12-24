// A warning for new text that uses an _Avoid_ word of a glossary term (GLOSSARY.md). Rule 1 of AGENTS.md: UI text and
// the user guide use the glossary term, never its Avoid words. Checks only ADDED lines (diff against the merge base
// with origin/main), so old text is never reported and no baseline is needed. It only warns: a word match is a guess.
// Words that are too common or fine in other contexts go in scripts/glossary-avoid-ignore.json, each with a reason.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/** Reads the `**Term**:` + `_Avoid_:` pairs of GLOSSARY.md into [{ term, avoid }] (one row per usable Avoid word). */
export function parseAvoid(glossary, ignored = new Set()) {
  const rows = [];
  const terms = new Set([...glossary.matchAll(/^\*\*([^*]+)\*\*:/gm)].map((m) => m[1].toLowerCase()));
  let term = null;
  for (const line of glossary.split("\n")) {
    const t = line.match(/^\*\*([^*]+)\*\*:/);
    if (t) term = t[1];
    const a = line.match(/^_Avoid_:\s*(.+)$/);
    if (!a || !term) continue;
    // Split at commas outside brackets; an entry with brackets or prose is not a plain word, skip it.
    for (const raw of a[1].replace(/\.$/, "").split(/,(?![^(]*\))/)) {
      // "Answer (an Answer is what someone replies)": the note in brackets only explains, the word is the Avoid word.
      const w = raw.replace(/\s*\([^)]*\)\s*$/, "").trim();
      if (!/^[A-Za-z][A-Za-z -]{2,}$/.test(w) || w.split(/\s+/).length > 3) continue;
      const lower = w.toLowerCase();
      // An Avoid word that is itself a glossary term elsewhere is that term's word, not a mistake.
      if (ignored.has(lower) || terms.has(lower) || lower === term.toLowerCase()) continue;
      rows.push({ term, avoid: w, re: new RegExp(`(?<![A-Za-z-])${w.replace(/[-\s]+/g, "[-\\s]+")}(?![A-Za-z-])`, "i") });
    }
  }
  return rows;
}

/** The visible text of one added line of a tsx file: JSX text, text attributes and string literals with a space. */
export function tsxTexts(line) {
  if (/^\s*(\/\/|\*|\/\*|import |export \* |export \{)/.test(line) || /\bclassName\b|\bhref\b|\bfrom\s+["']/.test(line) && !/>[^<>{}]*[a-z]/.test(line)) return [];
  const out = [...line.matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)].map((m) => m[1]);
  for (const m of line.matchAll(/(?<![A-Za-z])(?:label|title|placeholder|aria-label|description|alt|text|message|hint)\s*[=:]\s*["'`]([^"'`]+)["'`]/g)) out.push(m[1]);
  // String literals: double quotes and backticks, single quotes only after a non-letter (so apostrophes in text do not pair up).
  for (const m of line.matchAll(/(?:"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\\n]|\\.)*)`|(?<![A-Za-z])'((?:[^'\\\n]|\\.)*)')/g)) {
    const s = m[1] ?? m[2] ?? m[3];
    // Text people read has at least two words of letters; class lists, paths, ids and code-like strings do not.
    if (!/[A-Za-z]{2,} [A-Za-z]{2,}/.test(s) || /^[\w:/[\]().%#!-]+( [\w:/[\]().%#!-]+)*$/.test(s) && /[-:/[\]]/.test(s) && !/[A-Z][a-z]+ [a-z]/.test(s)) continue;
    out.push(s);
  }
  // A line of plain wrapped JSX text (no code characters).
  if (!out.length && /^\s*[A-Za-z][^<>{}=;()`]*$/.test(line) && / /.test(line.trim())) out.push(line.trim());
  return out;
}

/** The prose of one added line of Markdown, without inline code and link targets. */
export function mdText(line) {
  return line.replace(/`[^`]*`/g, " ").replace(/\]\([^)]*\)/g, "]").replace(/https?:\/\/\S+/g, " ");
}

/** Parses `git diff -U0` output into [{ file, line, text }] of added lines. */
export function addedLines(diff) {
  const out = [];
  let file = null;
  let n = 0;
  let fence = false;
  for (const l of diff.split("\n")) {
    if (l.startsWith("+++ ")) { file = l.slice(6); fence = false; continue; }
    const h = l.match(/^@@ -\S+ \+(\d+)/);
    if (h) { n = Number(h[1]); continue; }
    if (l.startsWith("+") && file) {
      const text = l.slice(1);
      if (file.endsWith(".md") && /^\s*```/.test(text)) fence = !fence;
      else if (!fence) out.push({ file, line: n, text });
      n++;
    }
  }
  return out;
}

/** Finds Avoid words in the added lines: [{ file, line, term, avoid, text }]. */
export function findAvoid(added, rows) {
  const hits = [];
  for (const { file, line, text } of added) {
    if (/\.test\.tsx$/.test(file)) continue;
    const texts = file.endsWith(".md") ? (/^\s*(#{0,6}\s*)?$/.test(text) ? [] : [mdText(text)]) : tsxTexts(text);
    for (const t of texts) for (const r of rows) if (r.re.test(t)) hits.push({ file, line, term: r.term, avoid: r.avoid, text: t.trim() });
  }
  return hits;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const base = `origin/${process.env.GITHUB_BASE_REF || "main"}`;
  const ignoreFile = JSON.parse(readFileSync(new URL("./glossary-avoid-ignore.json", import.meta.url), "utf8"));
  const rows = parseAvoid(readFileSync("GLOSSARY.md", "utf8"), new Set(Object.keys(ignoreFile.ignore).map((w) => w.toLowerCase())));
  const diff = execFileSync("git", ["diff", "-U0", "--no-color", `${base}...HEAD`, "--", "apps/web/src/*.tsx", "docs/user-guide/*.md", ":!*.test.tsx"], { encoding: "utf8", maxBuffer: 1 << 28 });
  const hits = findAvoid(addedLines(diff), rows);
  for (const h of hits) console.log(`::warning file=${h.file},line=${h.line},title=Glossary Avoid word::"${h.avoid}" is an Avoid word of the glossary term "${h.term}" (${h.file}:${h.line}: ${h.text.slice(0, 80)}). Use "${h.term}", or add the word to scripts/glossary-avoid-ignore.json with a reason.`);
  if (!hits.length) console.log("No new text uses an Avoid word of the glossary.");
}
