// The name check of Export as Pack (spec 0058; GLOSSARY: Pack). Before a file is handed out, every text of it is searched
// for the names, first names, email addresses, handles and phone numbers of everyone in the Workspace (former members
// and Contacts too), for Group names and for the line names of its Set up record. The download waits until each hit is
// changed for this export, or the person confirms the word is not about a person ("May", "Will").
// Security: an exported Pack leaves the Installation. The check runs on the server over the finished file, so nothing a
// browser sends can skip it; hits are shown to the exporting person only.
import { db } from "./db";
import { openRows } from "./sealed-columns";
import { getGroups } from "./access";
import { peopleToHide } from "./submissions";
import type { Pack } from "./pack";

/** A word of the Workspace found in a text of the file: where (`path`, and `where` in words) and the whole text. */
export type NameHit = { path: string; where: string; text: string; words: string[] };
/** What the person decided about hits: texts changed for this export by their path, and words that are about no person. */
export type NameDecisions = { texts?: { path: string; text: string }[]; notPeople?: string[] };

/** The words the file is searched for: `exact` as written and in whole words, `any` in any capitalisation. */
export type CheckWords = { exact: string[]; any: string[] };

const longestFirst = (words: Iterable<string>) => [...new Set(words)].sort((a, b) => b.length - a.length);
const clean = (xs: readonly (string | null | undefined)[], min: number) => xs.map((x) => String(x ?? "").trim()).filter((x) => x.length >= min);
const escape = (s: string) => s.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");

/** The words of this Workspace a Pack may not carry unasked. Fails closed: what cannot be read stops the export. */
export async function checkWords(ws: string): Promise<CheckWords> {
  const [people, groups, lines] = await Promise.all([
    peopleToHide(ws),
    getGroups(ws),
    db().from("pack_setup_lines").select("id, repeat_key, name").eq("workspace_id", ws),
  ]);
  if (lines.error) throw lines.error;
  const opened = await openRows("pack_setup_lines", ws, lines.data as Record<string, unknown>[] | null);
  return {
    exact: longestFirst([
      ...clean(people.flatMap((p) => [p.name, ...String(p.name ?? "").trim().split(/\s+/)]), 2),
      ...clean(groups.filter((g) => !g.everyone).map((g) => g.name), 2),
      ...clean(opened.map((l) => l.name as string), 2),
    ]),
    any: longestFirst(clean(people.flatMap((p) => [p.email, p.slack_handle, p.phone]), 3)),
  };
}

/** The words found in one text. */
export function wordsIn(text: string, words: CheckWords): string[] {
  const found = new Set<string>();
  for (const [list, flags] of [[words.any, "giu"], [words.exact, "gu"]] as const) {
    if (!list.length) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}@])(?:${list.map(escape).join("|")})(?![\\p{L}\\p{N}])`, flags);
    for (const [hit] of text.matchAll(re)) found.add(hit);
  }
  return [...found];
}

// Fields that hold no words of anyone: fixed values of the format, the picture, and the author, who travels on purpose.
const SKIPPED = new Set(["format", "ziffr", "license", "logo", "author", "key"]);

/** Every text of the file with its path. */
function textsOf(value: unknown, path: (string | number)[], out: { path: (string | number)[]; text: string }[]) {
  if (typeof value === "string") out.push({ path, text: value });
  else if (Array.isArray(value)) value.forEach((x, i) => textsOf(x, [...path, i], out));
  else if (value && typeof value === "object") for (const [k, x] of Object.entries(value)) if (!SKIPPED.has(k)) textsOf(x, [...path, k], out);
}

const WHERE: Record<string, string> = { metrics: "Metric", dashboards: "Dashboard Template", decks: "Deck Template", workflows: "Workflow Template", widgets: "Widget Template", views: "View Design", themes: "Theme", looks: "App Look", hierarchies: "Hierarchy", positions: "Position name", repeats: "Repeat", guide: "Guide", tags: "Tag", setUp: "Set-up question", summary: "Summary", name: "Starter Kit name", id: "Starter Kit address" };

/** Where a path lies, in words: the kind of thing, its name, and the field. */
function whereOf(pack: Pack, path: (string | number)[]): string {
  const [first, second, third] = path;
  if (first !== "contents") return WHERE[String(first)] ?? String(first);
  const item = (pack.contents as Record<string, unknown[]>)[String(second)]?.[Number(third)] as Record<string, { name?: unknown }> | undefined;
  const named = item && Object.values(item).find((x) => typeof x?.name === "string");
  return `${WHERE[String(second)] ?? String(second)}${named ? ` “${String(named.name)}”` : ""}, ${String(path.at(-1))}`;
}

const set = (root: unknown, path: (string | number)[], value: string) => {
  let at = root as Record<string | number, unknown>;
  for (const k of path.slice(0, -1)) at = at[k] as Record<string | number, unknown>;
  at[path.at(-1)!] = value;
};

const KEYED = /[\p{L}\p{N}]+/gu;

/** A key is made from a name, so one holding a word about a person is made again: the word goes, and every place that
 * names the key follows. */
function rekey(pack: Pack, words: CheckWords, allowed: ReadonlySet<string>) {
  const bad = new Set([...words.exact, ...words.any].map((w) => w.toLowerCase()).filter((w) => !allowed.has(w)));
  const keys = new Set<string>();
  const collect = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(collect);
    else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) { if (k === "key" && typeof v === "string") keys.add(v); else collect(v); }
  };
  collect(pack);
  const renamed = new Map<string, string>();
  for (const key of [...keys].sort()) {
    const parts = key.match(KEYED) ?? [];
    if (!parts.some((p) => bad.has(p.toLowerCase()))) continue;
    const base = parts.filter((p) => !bad.has(p.toLowerCase())).join("-") || "item";
    let next = base;
    for (let n = 2; keys.has(next); n++) next = `${base}-${n}`;
    keys.add(next);
    renamed.set(key, next);
  }
  if (!renamed.size) return;
  const walk = (x: unknown): unknown => {
    if (typeof x === "string") return renamed.get(x) ?? x.replace(/\{([a-z0-9-]+)\}/g, (all, k: string) => (renamed.has(k) ? `{${renamed.get(k)}}` : all));
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)]));
    return x;
  };
  Object.assign(pack, walk({ ...pack }) as Pack);
}

/** Puts the person's changed texts into the file and says what is still found. A changed text is taken only for a path
 * that had a hit, so a browser cannot write anywhere else into the file. */
export function checkNames(pack: Pack, words: CheckWords, decided: NameDecisions = {}): NameHit[] {
  const allowed = new Set((Array.isArray(decided.notPeople) ? decided.notPeople : []).slice(0, 500).flatMap((w) => (typeof w === "string" ? [w.toLowerCase()] : [])));
  const changed = new Map((Array.isArray(decided.texts) ? decided.texts : []).slice(0, 500).flatMap((c) => (typeof c?.path === "string" && typeof c.text === "string" && c.text.length <= 20_000 ? [[c.path, c.text] as const] : [])));
  const hitsIn = (text: string) => wordsIn(text, words).filter((w) => !allowed.has(w.toLowerCase()));
  const texts: { path: (string | number)[]; text: string }[] = [];
  textsOf(pack, [], texts);
  const hits: NameHit[] = [];
  for (const { path, text } of texts) {
    if (!hitsIn(text).length) continue;
    const id = JSON.stringify(path);
    const now = changed.get(id) ?? text;
    if (now !== text) set(pack, path, now);
    const left = hitsIn(now);
    if (left.length) hits.push({ path: id, where: whereOf(pack, path), text: now, words: left });
  }
  rekey(pack, words, allowed);
  return hits;
}
