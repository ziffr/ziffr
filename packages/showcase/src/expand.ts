// Applies a Showcase File's loops (GLOSSARY: Showcase File; spec 0098 "Size: any number of Workspaces"): "for each
// company in this list, make a Workspace like this", so one file can say 4 or 40 companies. Pure; a loop only fills in
// text and values from its list, it never runs anything.
import { LoopSchema, type ShowcaseFile } from "./format.js";
import { LIMITS } from "./vocabulary.js";

/** One thing wrong in a file: where, what, what would be allowed, and what to do. */
export type Mistake = { path: string; line?: number; message: string; allowed?: string[]; limit?: string; fix: string; didYouMean?: string };

/** Where an expanded Workspace came from in the file as written. */
export type Origin = { source: number; item?: number; slug?: string; as?: string };

/** The Workspaces with loops applied, where each came from, and what was wrong with a loop itself. */
export type Expansion = { workspaces: unknown[]; origins: Origin[]; mistakes: Mistake[]; loopIssues: { path: (string | number)[]; issue: unknown }[] };

/** Most Workspaces the loops are expanded to, whatever an Installation allows: a file is read from outside, so the work is bounded. */
const EXPANSION_CAP = 500;
/** Most values and keys, in all the copies of all the loops together, that expanding may make: the work follows the size, not only the count. */
const NODE_BUDGET = 600_000;
/** Most mistakes the expansion keeps; the rest is said in one line. */
const MISTAKE_CAP = 200;
/** Most characters of text, in all the copies together, that expanding may make. */
const CHAR_BUDGET = 5_000_000;
/** The longest text a Showcase File may hold anywhere; a longer one in a template is refused before it is copied. */
const MAX_TEXT = Math.max(LIMITS.text, LIMITS.formula);
/** The longest key a template may hold anywhere. */
const MAX_KEY = 64;

/** How many values, keys and entries a template holds (given up past `stop`), and whether a text in it is longer than any legal one. */
function scanTemplate(root: unknown, stop: number): { nodes: number; tooLong: boolean; keyChars: number } {
  let nodes = 0;
  let tooLong = false;
  let keyChars = 0;
  const todo: unknown[] = [root];
  while (todo.length && nodes <= stop) {
    const v = todo.pop();
    nodes++;
    if (typeof v === "string") { if (v.length > MAX_TEXT) tooLong = true; }
    else if (Array.isArray(v)) { for (const x of v) todo.push(x); }
    else if (isObject(v)) { for (const [k, x] of Object.entries(v)) { keyChars += k.length; if (k.length > MAX_KEY) tooLong = true; todo.push(x); } }
  }
  return { nodes, tooLong, keyChars };
}
const WHOLE = /^\{([a-z][a-z0-9-]*)\.([A-Za-z0-9_.-]+)\}$/;
const INLINE = /\{([a-z][a-z0-9-]*)\.([A-Za-z0-9_.-]+)\}/g;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Whether a Workspaces entry is written as a loop (and so is to be read as one). */
export function looksLikeLoop(entry: unknown): boolean {
  return isObject(entry) && ("forEach" in entry || ("workspace" in entry && !("slug" in entry)));
}

function trait(item: Record<string, unknown>, dotted: string): unknown {
  let at: unknown = item;
  for (const part of dotted.split(".")) {
    if (!isObject(at) || !Object.prototype.hasOwnProperty.call(at, part)) return undefined;
    at = at[part];
  }
  return at;
}

function traitsOk(v: unknown, depth: number): boolean {
  if (v === null || ["string", "number", "boolean"].includes(typeof v)) return typeof v !== "string" || v.length <= LIMITS.text;
  if (depth >= 3 || !isObject(v) || Object.keys(v).length > 40) return false;
  return Object.values(v).every((x) => traitsOk(x, depth + 1));
}

/** Applies every loop of the file's `workspaces`; entries that are not loops pass through unchanged. */
export function expandLoops(workspaces: unknown): Expansion {
  const out: Expansion = { workspaces: [], origins: [], mistakes: [], loopIssues: [] };
  if (!Array.isArray(workspaces)) return out;
  let capped = false;
  let nodes = 0;
  let chars = 0;
  let stopped = false;
  let told = false;
  const seenMistakes = new Set<string>();
  let moreMistakes = false;
  // One mistake of a kind is said once (the same placeholder missing in every entry), and only so many are kept.
  const push = (m: Mistake) => {
    const k = `${m.path}|${m.message.replace(/“[^”]*”/, "")}`;
    if (seenMistakes.has(k)) return;
    seenMistakes.add(k);
    if (out.mistakes.length < MISTAKE_CAP) out.mistakes.push(m);
    else if (!moreMistakes) { moreMistakes = true; stopped = true; out.mistakes.push({ path: "workspaces", message: "There are more mistakes in the loops than are listed here.", fix: "Fix the ones listed and check again." }); }
  };
  workspaces.forEach((entry, source) => {
    if (!looksLikeLoop(entry)) {
      out.workspaces.push(entry);
      out.origins.push({ source });
      return;
    }
    const parsed = LoopSchema.safeParse(entry);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) out.loopIssues.push({ path: ["workspaces", source, ...issue.path.map((p) => (typeof p === "symbol" ? String(p) : p))], issue });
      return;
    }
    const { as, in: list } = parsed.data.forEach;
    const scan = scanTemplate(parsed.data.workspace, NODE_BUDGET);
    const templateNodes = scan.nodes;
    if (scan.tooLong) {
      push({ path: `workspaces[${source}].workspace`, message: `The template holds a text longer than ${MAX_TEXT} characters or a field name longer than ${MAX_KEY}.`, limit: `texts up to ${MAX_TEXT} characters, field names up to ${MAX_KEY}`, fix: "Shorten the long text or field name." });
      return;
    }
    const stop = () => {
      stopped = true;
      if (told) return;
      told = true;
      out.mistakes.unshift({ path: `workspaces[${source}]`, message: "The loops would make more than this check reads; they are not read further.", limit: "a fixed amount of values and text in all the copies together", fix: "Make the template shorter or the lists the loops go through fewer." });
    };
    list.forEach((item, j) => {
      if (out.workspaces.length >= EXPANSION_CAP) {
        if (!capped) { capped = true; out.mistakes.unshift({ path: `workspaces[${source}]`, message: `The loops make more than ${EXPANSION_CAP} Workspaces; they are not read further.`, limit: `at most ${EXPANSION_CAP}`, fix: "Cut the lists the loops go through." }); }
        return;
      }
      if (stopped) return;
      if (nodes + templateNodes > NODE_BUDGET) { stop(); return; }
      nodes += templateNodes;
      chars += scan.keyChars;
      if (chars > CHAR_BUDGET) { stop(); return; }
      const at = `workspaces[${source}].forEach.in[${j}]`;
      if (!traitsOk(item, 0)) {
        push({ path: at, message: `The entry for “${item.slug}” holds a trait that is too long, too deep or not text, a number or true or false.`, limit: `texts up to ${LIMITS.text} characters, objects up to 3 levels and 40 keys`, fix: "Shorten the trait or leave it out." });
        return;
      }
      const fill = (v: unknown, path: string): unknown => {
        if (stopped) return v;
        if (typeof v === "string") {
          const whole = WHOLE.exec(v);
          if (whole) {
            if (whole[1] !== as) { push({ path, message: `“${v}” uses the loop word “${whole[1]}”, but this loop's word is “${as}”.`, allowed: [as], fix: `Write {${as}.${whole[2]}}.` }); return v; }
            const found = trait(item, whole[2]);
            if (found === undefined) push({ path, message: `The entry for “${item.slug}” has no trait “${whole[2]}”, which “${v}” asks for.`, fix: `Add “${whole[2]}” to the entries of the list, or use another trait.` });
            if (isObject(found) || Array.isArray(found)) {
              // A trait that is a group is copied whole: it is charged by its size, per placeholder.
              nodes += scanTemplate(found, NODE_BUDGET).nodes;
              if (nodes > NODE_BUDGET) stopped = true;
            }
            return found;
          }
          chars += v.length;
          if (chars > CHAR_BUDGET) { stopped = true; return v; }
          return v.replace(INLINE, (m, word: string, dotted: string) => {
            if (stopped) return "";
            if (word !== as) { push({ path, message: `“${m}” uses the loop word “${word}”, but this loop's word is “${as}”.`, allowed: [as], fix: `Write {${as}.${dotted}}.` }); return m; }
            const found = trait(item, dotted);
            if (found === undefined || isObject(found) || Array.isArray(found)) { push({ path, message: `The entry for “${item.slug}” has no text or number trait “${dotted}”, which “${m}” asks for.`, fix: `Add “${dotted}” to the entries of the list, or use another trait.` }); return m; }
            chars += String(found).length;
            if (chars > CHAR_BUDGET) { stopped = true; return ""; }
            return String(found);
          });
        }
        if (Array.isArray(v)) return v.map((x, k) => fill(x, `${path}[${k}]`));
        if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, `${path}.${k}`)]));
        return v;
      };
      const made = fill(parsed.data.workspace, `workspaces[${source}].workspace`);
      if (stopped) { stop(); return; }
      out.workspaces.push(made);
      out.origins.push({ source, item: j, slug: item.slug, as });
    });
  });
  return out;
}

/** The file as `showcase explain` and the Runner read it: loops applied. Mistakes are not looked for; use `check` first. */
export function expandedWorkspaces(file: Pick<ShowcaseFile, "workspaces">): unknown[] {
  return expandLoops(file.workspaces).workspaces;
}
