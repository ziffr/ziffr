// The name check of Export as Pack (spec 0058; GLOSSARY: Pack). Before a file is handed out, every text of it is searched
// for the names, first names, email addresses, handles and phone numbers of everyone in the Workspace (former members
// and Contacts too), for Group names and for the line names of its Set up record. The download waits until each hit is
// changed for this export, or the person confirms the word is not about a person ("May", "Will").
// Security: an exported Pack leaves the Installation. The check runs on the server over the finished file, so nothing a
// browser sends can skip it; hits are shown to the exporting person only.
import { db } from "./db";
import { openRows } from "./sealed-columns";
import { getGroups } from "./access";
import { peopleIn, peopleToHide } from "./submissions";
import type { Pack } from "./pack";

/** A word of the Workspace found in a text of the file: where (`path`, and `where` in words) and the whole text. */
export type NameHit = { path: string; where: string; text: string; words: string[]; restricted?: boolean };
/** What the person decided about hits: texts changed for this export by their path, and words that are about no person. */
export type NameDecisions = { texts?: { path: string; text: string }[]; notPeople?: string[] };

/** The words the file is searched for: `exact` as written and in whole words, `any` in any capitalisation. */
/** `hidden` (lower case) are the words only an Owner or Admin may be told of: contact details, former members, Set up lines. */
export type CheckWords = { exact: string[]; any: string[]; hidden?: ReadonlySet<string> };

const longestFirst = (words: Iterable<string>) => [...new Set(words)].sort((a, b) => b.length - a.length);
const clean = (xs: readonly (string | null | undefined)[], min: number) => xs.map((x) => String(x ?? "").trim()).filter((x) => x.length >= min);
const escape = (s: string) => s.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");

/** The words of this Workspace a Pack may not carry unasked. Fails closed: what cannot be read stops the export. */
export async function checkWords(ws: string): Promise<CheckWords> {
  const [people, current, groups, lines] = await Promise.all([
    peopleToHide(ws),
    peopleIn(ws),
    getGroups(ws, true),
    db().from("pack_setup_lines").select("id, repeat_key, name").eq("workspace_id", ws),
  ]);
  if (lines.error) throw lines.error;
  const opened = await openRows("pack_setup_lines", ws, lines.data as Record<string, unknown>[] | null);
  const namesOf = (list: readonly { name?: unknown }[]) => clean(list.flatMap((p) => [String(p.name ?? ""), ...String(p.name ?? "").trim().split(/\s+/)]), 2);
  const groupNames = clean(groups.filter((g) => !g.everyone).map((g) => g.name), 2);
  const lineNames = clean(opened.map((l) => l.name as string), 2);
  // An "@" before a handle is how it is written, not part of it: it matches with and without.
  const contact = clean(people.flatMap((p) => [p.email, String(p.slack_handle ?? "").replace(/^@+/, ""), p.phone]), 3);
  const open = new Set([...namesOf(current), ...groupNames].map((w) => w.toLowerCase()));
  return {
    exact: longestFirst([...namesOf(people), ...groupNames, ...lineNames]),
    any: longestFirst(contact),
    hidden: new Set([...contact, ...[...namesOf(people), ...lineNames].filter((w) => !open.has(w.toLowerCase()))].map((w) => w.toLowerCase())),
  };
}

/** A stored phone number: digits and the signs numbers are written with, nothing else. */
const isPhone = (w: string) => /^\+?[\d\s.\-/()]+$/.test(w) && w.replace(/\D/g, "").length >= 6;
const whole = (body: string, flags: string) => new RegExp(`(?<![\\p{L}\\p{N}])@?(?:${body})(?![\\p{L}\\p{N}])`, flags);

// Digits with what may stand between them as people write a number. The two classes share no character, so the pattern
// cannot backtrack: a text typed by anyone is read once.
const RUN = /\d+(?:[\s\p{Pd}./()[\]]+\d+)*/gu;
const WORD_CHAR = /[\p{L}\p{N}]/u;

/** The stored phone numbers a text holds, however their digits are spaced, with or without one "(0)". Digit strings are
 * compared, over whole groups of digits and never more of them than the longest number has digits. */
function phonesIn(text: string, phones: readonly string[]): string[] {
  const stored = new Map(phones.map((p) => [p.replace(/\D/g, ""), p]));
  const longest = Math.max(...[...stored.keys()].map((d) => d.length));
  const found: string[] = [];
  for (const run of text.matchAll(RUN)) {
    const groups = [...run[0].matchAll(/\d+/g)].map((g) => ({ digits: g[0], from: run.index + g.index, to: run.index + g.index + g[0].length }));
    for (let i = 0; i < groups.length; i++) {
      if (WORD_CHAR.test(text.charAt(groups[i].from - 1))) continue;
      let asWritten = "";
      let zeroLeftOut = new Set<string>();
      for (let j = i; j < groups.length && asWritten.length <= longest + 1; j++) {
        const { digits, from, to } = groups[j];
        zeroLeftOut = new Set([...zeroLeftOut].map((d) => d + digits).filter((d) => d.length <= longest));
        if (digits === "0" && text[from - 1] === "(" && text[to] === ")") zeroLeftOut.add(asWritten);
        asWritten += digits;
        if (WORD_CHAR.test(text.charAt(to))) continue;
        for (const candidate of [asWritten, ...zeroLeftOut]) {
          const number = stored.get(candidate);
          if (number) found.push(number);
        }
      }
    }
  }
  return found;
}

/** The words found in one text. A phone number written another way is reported as it is stored, so that what is hidden
 * stays hidden. */
export function wordsIn(text: string, words: CheckWords): string[] {
  const found = new Set<string>();
  const phones = words.any.filter(isPhone);
  for (const [list, flags] of [[words.any.filter((w) => !isPhone(w)), "giu"], [words.exact, "gu"]] as const) {
    if (!list.length) continue;
    for (const [hit] of text.matchAll(whole(list.map(escape).join("|"), flags))) found.add(hit.replace(/^@/, ""));
  }
  if (phones.length) for (const p of phonesIn(text, phones)) found.add(p);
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

/** A word as a key writes it: lower case, in tokens, with and without its accents. */
const tokensOf = (w: string) => {
  const low = w.toLowerCase();
  return [low, low.normalize("NFKD").replace(/\p{M}/gu, "")].map((s) => s.split(/[^a-z0-9]+/).filter(Boolean)).filter((t) => t.join("").length >= 2);
};

/** The tokens of a key without any word that is in `bad`, a multi-word name as a whole. `cut` says the key may end in
 * the middle of a word. */
function without(parts: string[], bad: readonly string[][], cut: boolean): string[] {
  const out: string[] = [];
  const same = (t: string, i: number, x: string) => parts[i] === x || (cut && i === parts.length - 1 && t.length >= 3 && x.startsWith(t));
  for (let i = 0; i < parts.length; ) {
    const hit = bad.find((word) => word.every((x, j) => i + j < parts.length && same(parts[i + j], i + j, x)));
    if (hit) i += hit.length;
    else out.push(parts[i++]);
  }
  return out;
}

/** The words a text names the way an address or a Tag writes them. */
const slugWords = (text: string, words: CheckWords) => {
  const parts = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return [...words.exact, ...words.any].filter((w) => tokensOf(w).some((t) => without(parts, [t], false).length < parts.length));
};

/** A key is made from a name, so one holding a word about a person is made again: the word goes, and every place that
 * names the key follows. */
function rekey(pack: Pack, words: CheckWords, allowed: ReadonlySet<string>) {
  const bad = [...words.exact, ...words.any].filter((w) => !allowed.has(w.toLowerCase())).flatMap(tokensOf).sort((a, b) => b.length - a.length);
  const keys = new Set<string>();
  const collect = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(collect);
    else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) { if (k === "key" && typeof v === "string") keys.add(v); else collect(v); }
  };
  collect(pack);
  const renamed = new Map<string, string>();
  for (const key of [...keys].sort()) {
    const parts = key.split("-").filter(Boolean);
    const kept = without(parts, bad, key.length >= 36);
    if (kept.length === parts.length) continue;
    const joined = kept.join("-") || "item";
    const base = /^[a-z]/.test(joined) ? joined : `x-${joined}`;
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
export function checkNames(pack: Pack, words: CheckWords, decided: NameDecisions = {}, all = false): NameHit[] {
  // Security: a hidden word cannot be confirmed by someone who may not be told of it, or confirming would test guesses.
  const allowed = new Set((Array.isArray(decided.notPeople) ? decided.notPeople : []).slice(0, 500).flatMap((w) => (typeof w === "string" && (all || !words.hidden?.has(w.toLowerCase())) ? [w.toLowerCase()] : [])));
  const changed = new Map((Array.isArray(decided.texts) ? decided.texts : []).slice(0, 500).flatMap((c) => (typeof c?.path === "string" && typeof c.text === "string" && c.text.length <= 20_000 ? [[c.path, c.text] as const] : [])));
  const hitsIn = (text: string, path: (string | number)[]) => [...new Set([...wordsIn(text, words), ...(path[0] === "id" || path[0] === "tags" ? slugWords(text, words) : [])])].filter((w) => !allowed.has(w.toLowerCase()));
  const texts: { path: (string | number)[]; text: string }[] = [];
  textsOf(pack, [], texts);
  const hits: NameHit[] = [];
  for (const { path, text } of texts) {
    if (!hitsIn(text, path).length) continue;
    const id = JSON.stringify(path);
    const now = changed.get(id) ?? text;
    if (now !== text) set(pack, path, now);
    const left = hitsIn(now, path);
    if (!left.length) continue;
    // Security: the check must not be a way to ask for contact details or hidden names by trying texts.
    if (!all && left.some((w) => words.hidden?.has(w.toLowerCase()))) hits.push({ path: id, where: `A text in ${WHERE[String(path[0] === "contents" ? path[1] : path[0])] ?? "the file"}`, text: "", words: [], restricted: true });
    else hits.push({ path: id, where: whereOf(pack, path), text: now, words: left });
  }
  // Only for someone who may be told every name: anyone else's keys are neutral already, and must not depend on the words.
  if (all) rekey(pack, words, allowed);
  return hits;
}
