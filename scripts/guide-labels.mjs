// Checks that the labels a user guide chapter names exist in the app (ticket #1744). CI only checked that a changed
// screen touches its chapter, so a chapter could name a button that is gone. This takes the bold labels and the quoted
// button, tab and menu names of every chapter and of docs/guides (ticket #1779) and looks for each in the app's strings
// (apps/web, packages/core, packages/mcp). Labels that are deliberately no literal string are in guide-labels-allow.json,
// each with a reason. Conservative on purpose: a bold word in a sentence is only taken when it looks like a label.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { listFiles, readChapters } from "./guide-screens.mjs";

const SOURCE_DIRS = ["apps/web/src", "packages/core/src", "packages/mcp/src"];
const SOURCE_FILE = /\.(tsx?|json)$/;

/** The allow-list: label -> reason, from guide-labels-allow.json (keys starting with `_` are notes). */
export function readAllow() {
  const raw = JSON.parse(readFileSync(new URL("./guide-labels-allow.json", import.meta.url), "utf8"));
  return Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith("_")));
}

/** Text of a label as people see it: no trailing punctuation, "→" paths split into their steps. */
const clean = (s) => s.replace(/[\s.,:;!?…]+$/g, "").replace(/^[\s]+/, "");

/** The labels a chapter's markdown names: `**bold**` text of one to five words, and "quoted" names next to the word
 * button, tab, menu, link or option. Code blocks and inline code are not read. */
export function labelsOf(markdown) {
  const text = markdown.replace(/<!--[\s\S]*?-->/g, "").replace(/```[\s\S]*?```/g, "").replace(/`[^`]*`/g, "");
  const found = new Set();
  const add = (raw) => {
    for (const part of raw.split(/\s*(?:→|▸|->|>)\s*/)) {
      const label = clean(part).replace(/^\+\s*/, "");
      // Conservative: short, starts like a name, no sentence punctuation inside, not a bare number or placeholder.
      if (label.length < 3 || label.split(/\s+/).length > 5) continue;
      if (/[(){}\[\]=<>|/\\…]|^\d|\bN\b/.test(label) || /[.:;!?]/.test(label)) continue;
      found.add(label);
    }
  };
  // A bold phrase that opens a paragraph, a list item or a table cell is the guide's own lead-in or term, not a name
  // from the screen; skip it. Bold inside a sentence is how the guide names controls.
  for (const m of text.matchAll(/\*\*([^*\n]+)\*\*/g)) {
    const before = text.slice(Math.max(0, m.index - 6), m.index);
    if (/(^|\n)\s*(?:[-*]|\d+\.)?\s*(?:\|\s*)?$/.test(before) || /\|\s*$/.test(before)) continue;
    add(m[1]);
  }
  const QUOTE = `["“„']([^"”“'\\n]{3,40})["”“']`;
  const KIND = "(?:button|tab|menu|link|option|toggle|switch)";
  for (const m of text.matchAll(new RegExp(`${KIND}\\s+${QUOTE}|${QUOTE}\\s+${KIND}`, "gi"))) add(m[1] ?? m[2]);
  return [...found];
}

/** All the app's strings as one lower-case text (labels are compared without case and with plain spaces). */
export function sourceCorpus(root) {
  const parts = [];
  for (const dir of SOURCE_DIRS) {
    for (const f of listFiles(root, dir)) {
      if (!SOURCE_FILE.test(f) || /\.(test|spec)\.tsx?$/.test(f)) continue;
      parts.push(readFileSync(path.join(root, f), "utf8"));
    }
  }
  return normalise(parts.join("\n"));
}

const normalise = (s) => s.toLowerCase().replace(/&apos;|&#39;|&rsquo;|[’‘]/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

/** Every file whose labels are checked: all the user guide chapters (with or without a `screens:` line) and the guides in docs/guides. */
export function checkedFiles(root) {
  const guides = readdirSync(path.join(root, "docs/guides")).filter((f) => f.endsWith(".md")).sort().map((f) => `docs/guides/${f}`);
  return [...readChapters(root).map((c) => c.file), ...guides];
}

/** Labels of the checked files that appear in no string of the app and are not allowed, as "file: label". */
export function missingLabels(root, files = checkedFiles(root), corpus = sourceCorpus(root), allow = readAllow()) {
  const out = [];
  for (const file of files) {
    for (const label of labelsOf(readFileSync(path.join(root, file), "utf8"))) {
      if (label in allow) continue;
      if (!corpus.includes(normalise(label))) out.push(`${file}: ${label}`);
    }
  }
  return out;
}

/** Allow-list entries without a reason, or whose label no chapter names any more. */
export function badAllow(root, files = checkedFiles(root), allow = readAllow()) {
  const named = new Set(files.flatMap((f) => labelsOf(readFileSync(path.join(root, f), "utf8"))));
  return Object.entries(allow).flatMap(([label, reason]) =>
    !String(reason).trim() ? [`${label}: needs a reason`] : !named.has(label) ? [`${label}: no chapter names it, remove it`] : []);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const missing = missingLabels(".");
  const bad = badAllow(".");
  for (const m of missing) console.log(`not in the app: ${m}`);
  for (const b of bad) console.log(`allow-list: ${b}`);
  if (missing.length || bad.length) {
    console.log("\nA label in the user guide is found in no string of the app. Fix the chapter, or (when the label is built from parts)\nlist it with a reason in scripts/guide-labels-allow.json.");
    process.exit(1);
  }
  console.log("Every label the guide names is in the app.");
}
