#!/usr/bin/env node
// The screen check (spec 0079, #1635): no new plain `button`, `input`, `select`, `textarea` or `table` outside
// components/ui, and no new literal colour, in the app's source. What is there today is on a list per area
// (scripts/screen-check/<area>.json) that only gets shorter; what stays for good is in
// scripts/screen-check/exceptions.json, each with its reason. docs/guides/components.md explains both.
//
//   node scripts/screen-check.mjs                  check (pnpm precheck and CI)
//   node scripts/screen-check.mjs --shrink <area>  rewrite one area's list: it only removes entries
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SOURCE = "apps/web/src";
const LISTS = "scripts/screen-check";
const UI = `${SOURCE}/components/ui/`;
const GUIDE = "docs/guides/components.md";

const under = (...folders) => folders.map((folder) => `${SOURCE}/${folder}/`);
const pages = (...folders) => under(...folders.map((folder) => `app/${folder}`));

/** The areas, one per screen ticket of spec 0079. A file belongs to the first that holds it; the last holds the rest. */
export const AREAS = [
  { name: "components", ticket: 1638, folders: under("components") },
  { name: "metrics", ticket: 1639, folders: pages("metrics") },
  { name: "dashboards", ticket: 1640, folders: [...pages("dashboards", "gallery", "stories", "v"), ...under("views", "canvas")] },
  { name: "schedule", ticket: 1641, folders: pages("schedule", "actions", "submit", "paste-values", "send") },
  { name: "settings", ticket: 1642, folders: pages("settings") },
  { name: "team", ticket: 1643, folders: pages("team", "audit", "changes", "connectors", "installation", "sources") },
  { name: "workflows", ticket: 1644, folders: pages("workflows", "analyze") },
  { name: "decks", ticket: 1645, folders: [...pages("decks", "themes"), ...under("decks")] },
  { name: "getting-in", ticket: 1646, folders: pages("login", "auth", "invite", "welcome", "first-steps", "setup", "try", "demo", "oauth", "use-pack") },
  { name: "rest", ticket: 1647, folders: [] },
];

/** The area a file of the app belongs to. */
export const areaOf = (path) => (AREAS.find((area) => area.folders.some((folder) => path.startsWith(folder))) ?? AREAS.at(-1)).name;

const CONTROLS = new Set(["button", "input", "select", "textarea", "table"]);
// The browser's own control is the control: nothing in components/ui could replace it (the design guide).
const FREE_INPUTS = new Set(["file", "hidden", "color"]);

const NAMED = "white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|silver|navy|teal|maroon|olive|lime|aqua|fuchsia|crimson|gold|coral|tomato";
const HUES = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const HEX = /(?<=^|[\s(:,[=])(?<!url\()#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})(?![\w-])/gi;
// A function counts when its numbers are written out; `rgb(${red} …)` is computed.
const FUNCTION = /(?<![\w-])(?:rgba?|hsla?|hwb|oklab|oklch|lab|lch)(?=\(\s*(?:from\s|[+-]?\.?\d))/gi;
const PALETTE = new RegExp(
  `(?<![\\w-])(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|outline|(?:inset-|drop-)?shadow|decoration|accent|caret|divide|placeholder)-(?:white|black|(?:${HUES})-(?:950|[1-9]00|50))(?![\\w-])`,
  "g",
);
const NAMED_ONLY = new RegExp(`^(?:${NAMED})$`, "i");
const NAMED_IN_CSS = new RegExp(`(?<![\\w-])(?:${NAMED})(?![\\w-])`, "gi");
const COLOUR_PROPS = new Set(["color", "background", "backgroundColor", "borderColor", "outlineColor", "fill", "stroke", "stopColor", "caretColor", "accentColor", "textDecorationColor"]);
// A `#add` in one of these, or in an address, is a place on a page and not a colour.
const ADDRESS_PROPS = new Set(["href", "id", "htmlFor", "hash", "src", "to", "anchor"]);

/** The hex colours in a text. "#1234" is the number of an issue or an order; "#000" and "#333" are colours. */
const hexColours = (text) => [...text.matchAll(HEX)].map((m) => m[0].toLowerCase()).filter((hex) => !/^#(?!(\d)\1+$)\d{3,4}$/.test(hex));

/** The colours written as functions or hex digits. */
const writtenColours = (text) => [...hexColours(text), ...[...text.matchAll(FUNCTION)].map((m) => `${m[0].toLowerCase()}()`)];

/** The literal colours in one string of a script, given the name of the attribute or property that holds it. */
function stringColours(text, holder) {
  if (ADDRESS_PROPS.has(holder) || /^(?:\/|https?:)/.test(text)) return [];
  const named = COLOUR_PROPS.has(holder) && NAMED_ONLY.test(text) ? [text.toLowerCase()] : [];
  return [...writtenColours(text), ...[...text.matchAll(PALETTE)].map((m) => m[0]), ...named];
}

/** The literal colours of a stylesheet: in values and `@apply`, not in comments or selectors. */
function scanCss(text, add) {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
  const line = (index) => code.slice(0, index).split("\n").length;
  for (const m of code.matchAll(/([\w-]+)\s*:\s*([^;{}]*)(?=[;}])/g)) {
    const colourful = /^--|color|background|border|outline|shadow|^fill$|^stroke$/.test(m[1]);
    for (const found of [...writtenColours(m[2]), ...(colourful ? m[2].match(NAMED_IN_CSS) ?? [] : [])]) add(found.toLowerCase(), line(m.index));
  }
  for (const m of code.matchAll(PALETTE)) add(m[0], line(m.index));
}

let typescript;
/** TypeScript's parser, from the app's own dependencies: it knows a comment and a sentence in JSX from a string. */
const ts = () => (typescript ??= createRequire(join(ROOT, "apps/web/package.json"))("typescript"));

/** The name of the JSX attribute or object property a string is the value of, through braces, `?:` and `??`. */
function holderOf(node) {
  const t = ts();
  let at = node.parent;
  while (at && (t.isJsxExpression(at) || t.isConditionalExpression(at) || t.isBinaryExpression(at) || t.isParenthesizedExpression(at) || t.isTemplateExpression(at) || t.isTemplateSpan(at))) at = at.parent;
  if (at && (t.isJsxAttribute(at) || t.isPropertyAssignment(at))) return at.name.getText().replace(/^["']|["']$/g, "");
  return "";
}

/** The fixed `type` of an `<input>`, if it has one. */
function inputType(element) {
  const t = ts();
  const type = element.attributes.properties.find((p) => t.isJsxAttribute(p) && p.name.getText() === "type");
  const value = type?.initializer && t.isJsxExpression(type.initializer) ? type.initializer.expression : type?.initializer;
  return value && t.isStringLiteralLike(value) ? value.text : undefined;
}

/** The plain controls and literal colours of a script. Plain controls are free in components/ui. */
function scanScript(path, text, add) {
  const t = ts();
  const source = t.createSourceFile(path, text, t.ScriptTarget.Latest, true, path.endsWith(".tsx") ? t.ScriptKind.TSX : t.ScriptKind.TS);
  const line = (node) => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const visit = (node) => {
    if ((t.isJsxOpeningElement(node) || t.isJsxSelfClosingElement(node)) && !path.startsWith(UI)) {
      const tag = node.tagName.getText();
      if (CONTROLS.has(tag) && !(tag === "input" && FREE_INPUTS.has(inputType(node)))) add(`<${tag}>`, line(node));
    }
    if (t.isStringLiteralLike(node) || t.isTemplateHead(node) || t.isTemplateMiddleOrTemplateTail(node)) {
      for (const found of stringColours(node.text, holderOf(node))) add(found, line(node));
    }
    t.forEachChild(node, visit);
  };
  visit(source);
}

/** What one file holds that the check is about: each plain control and literal colour with the lines it is on. */
export function scanSource(path, text) {
  const found = {};
  const add = (what, line) => (found[what] ??= []).push(line);
  if (path.endsWith(".css")) scanCss(text, add);
  else scanScript(path, text, add);
  return found;
}

// Tests, their helpers and sample files, and generated files are no screens.
const SKIPPED_FOLDERS = /(?:^|\/)(?:node_modules|test|__drawings__|decks\/slides\/check)$/;
/** Whether a file of the app is looked at. */
export const isChecked = (path) => /\.(?:tsx?|css)$/.test(path) && !/\.(?:test|test-data|generated)\.|\.d\.ts$/.test(path);

/** Everything found in the app: file to what it holds. */
export function scanApp(root = ROOT) {
  const found = {};
  const walk = (folder) => {
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
      const path = `${folder}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!SKIPPED_FOLDERS.test(path)) walk(path);
      } else if (isChecked(path)) {
        const file = scanSource(path, readFileSync(join(root, path), "utf8"));
        if (Object.keys(file).length) found[path] = file;
      }
    }
  };
  walk(SOURCE);
  return found;
}

const isControl = (what) => what.startsWith("<");
const covers = (exception, path) => (exception.path.endsWith("/") ? path.startsWith(exception.path) : path === exception.path);
const allows = (allowed, what) => allowed === what || (allowed === "controls" && isControl(what)) || (allowed === "colours" && !isControl(what));

/** What is left to answer for after the permanent exceptions. */
export function applyExceptions(found, exceptions) {
  const excepted = (path, what) => exceptions.some((e) => covers(e, path) && e.allow.some((allowed) => allows(allowed, what)));
  const left = {};
  for (const [path, file] of Object.entries(found)) {
    for (const [what, lines] of Object.entries(file)) {
      if (!excepted(path, what)) (left[path] ??= {})[what] = lines;
    }
  }
  return left;
}

const listFile = (area) => `${LISTS}/${area}.json`;

/** The new cases and the listed ones that are gone, as messages that say what to do. `lists`: area to file to counts. */
export function compare(left, lists) {
  const added = [];
  const gone = [];
  for (const [path, file] of Object.entries(left)) {
    const area = areaOf(path);
    for (const [what, lines] of Object.entries(file)) {
      const listed = lists[area]?.[path]?.[what] ?? 0;
      if (lines.length > listed) added.push(`${path}: ${lines.length} × ${what}, ${listed} listed in ${listFile(area)} (lines ${lines.join(", ")})`);
    }
  }
  for (const [area, files] of Object.entries(lists)) {
    for (const [path, counts] of Object.entries(files)) {
      for (const [what, listed] of Object.entries(counts)) {
        const there = areaOf(path) === area ? left[path]?.[what]?.length ?? 0 : 0;
        if (there >= listed) continue;
        const action = there ? `change "${what}": ${listed} to ${there}` : `delete "${what}": ${listed}`;
        gone.push(`${listFile(area)}, "${path}": ${action} (or run node scripts/screen-check.mjs --shrink ${area})`);
      }
    }
  }
  return { added, gone };
}

/** One area's list without what is gone. It never adds an entry and never raises a count. */
export function shrink(area, files, left) {
  const result = {};
  for (const [path, counts] of Object.entries(files)) {
    const kept = Object.entries(counts)
      .map(([what, listed]) => [what, areaOf(path) === area ? Math.min(listed, left[path]?.[what]?.length ?? 0) : 0])
      .filter(([, count]) => count > 0);
    if (kept.length) result[path] = Object.fromEntries(kept);
  }
  return result;
}

const sorted = (object) => Object.keys(object).sort().map((key) => [key, object[key]]);

/** A list as it is written: one line per file, in order, so that two changes seldom touch the same line. */
export function formatList(area, files) {
  const lines = sorted(files).map(([path, counts]) => {
    const entries = sorted(counts).map(([what, count]) => `${JSON.stringify(what)}: ${count}`);
    return `    ${JSON.stringify(path)}: { ${entries.join(", ")} }`;
  });
  const body = lines.length ? `{\n${lines.join(",\n")}\n  }` : "{}";
  return `{\n  "ticket": ${AREAS.find((a) => a.name === area).ticket},\n  "files": ${body}\n}\n`;
}

const readJson = (path) => JSON.parse(readFileSync(join(ROOT, path), "utf8"));
const readList = (area) => (existsSync(join(ROOT, listFile(area))) ? readJson(listFile(area)).files : {});
const names = () => AREAS.map((area) => area.name);

function main([flag, area]) {
  if (flag !== undefined && (flag !== "--shrink" || !names().includes(area))) {
    console.error(`Usage: node scripts/screen-check.mjs [--shrink <area>]\nAreas: ${names().join(", ")}`);
    return 2;
  }
  const exceptions = readJson(`${LISTS}/exceptions.json`);
  const left = applyExceptions(scanApp(), exceptions);
  if (flag === "--shrink") {
    writeFileSync(join(ROOT, listFile(area)), formatList(area, shrink(area, readList(area), left)));
    console.log(`Rewrote ${listFile(area)}.`);
  }
  const lists = Object.fromEntries(names().map((name) => [name, readList(name)]));
  const { added, gone } = compare(left, lists);
  // After a rewrite, only that area is answered for: others may be in work elsewhere.
  const mine = (message) => flag === undefined || message.includes(listFile(area));
  const report = (title, messages) => messages.length && console.error(`${title}\n${messages.map((m) => `  ${m}`).join("\n")}\n`);
  const lost = flag ? [] : exceptions.filter((e) => !existsSync(join(ROOT, e.path))).map((e) => `${LISTS}/exceptions.json: delete the entry for "${e.path}", or give it the new path`);
  const problems = [added.filter(mine), gone.filter(mine), lost];
  report(`New plain controls or literal colours. Use a shared component and a colour name (${GUIDE}). A file you moved: move its line in the list to the new path.`, problems[0]);
  report("Listed, but gone. The lists only get shorter:", problems[1]);
  report("Exceptions for a path that is not there:", problems[2]);
  if (problems.some((p) => p.length)) return 1;
  console.log(flag ? `${area}: nothing new.` : "Screen check fine: no new plain controls or literal colours.");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
