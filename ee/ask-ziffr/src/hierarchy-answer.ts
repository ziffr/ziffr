// The answer Ask Ziffr writes about a Hierarchy (GLOSSARY: Ask Ziffr, Hierarchy, Hierarchy Item; spec 0131), whatever the model
// wrote: one line per item, each a line Ziffr made from this question's reads. The model only picks which lines; its own words
// are not shown, and where it picks nothing usable, Ziffr picks by the question. Where the model read no item, Ziffr reads the one
// named; where the question asks for levels further below, Ziffr reads those too. Visibility: every read goes through the same tools as the asker (`reads.ts`), so nothing here can show more than they
// show; a name the asker may not see is never confirmed or denied. Ziffr Business License, see ../../LICENSE.
import type { DialogTurn } from "@ziffr/core/ask-dialog";
import { figureLine, takeawayLine, uncheckedLine, type Lang, type Writer } from "./compose";
import { CAPS, newFacts, OutOfTime, type Budget, type Facts, type HierarchyRead, type RunTool } from "./tools";

/** What the question asks for, read from the asker's own words (English and German). */
const ASKS = {
  missing: /deliver|missing|outstanding|overdue|still open|geliefert|liefer\p{L}* noch|fehl|ausstehend|offen/iu,
  change: /chang|compare|versus|\bvs\b|increase|decrease|grew|fell|veränder|geändert|vergleich|gestiegen|gesunken|entwickel/iu,
  highest: /biggest|largest|highest|\bmost\b|größt|höchst|meiste/iu,
  value: /\b(?:what|which|who|how|total|split|breakdown|revenue|value|figure|wie|welche\p{L}?|wer|was|summe|gesamt|umsatz|zahl)\b/iu,
  number: /\b(?:total|split|breakdown|revenue|value|figure|how much|what (?:is|was)|wie (?:hoch|viel)|summe|gesamt|umsatz|zahl)\b/iu,
  // "there" as a place said before, not "are there".
  followUp: /(?<!\b(?:is|are|was|were) )\bthere\b|\bdort\b|\bdarunter\b|\bthat (?:one|region|group|country|team)\b/iu,
};
const MONTHS = [
  /(?<!\p{L})jan(?:uary|uar)?(?!\p{L})/iu, /(?<!\p{L})feb(?:ruary|ruar)?(?!\p{L})/iu, /(?<!\p{L})(?:march|märz)(?!\p{L})/iu,
  /(?<!\p{L})april(?!\p{L})/iu, /(?<!\p{L})(?:mai|(?:in|for|of) may)(?!\p{L})/iu, /(?<!\p{L})(?:june|juni)(?!\p{L})/iu,
  /(?<!\p{L})(?:july|juli)(?!\p{L})/iu, /(?<!\p{L})august(?!\p{L})/iu, /(?<!\p{L})september(?!\p{L})/iu,
  /(?<!\p{L})o[ck]tober(?!\p{L})/iu, /(?<!\p{L})november(?!\p{L})/iu, /(?<!\p{L})de[cz]ember(?!\p{L})/iu,
];
// How many levels below a question asks for: a count of levels, all of them, or "each X and the Y below".
const LEVEL_COUNT = /(?<!\p{L})(two|three|four|[234]|zwei|drei|vier|all|alle[nr]?|every)\s+(?:\p{L}+\s+)?(?:levels?|ebenen?|stufen?)(?!\p{L})/iu;
const ALL_DOWN = /all the way down|bis ganz (?:nach )?unten/iu;
const EACH_AND_BELOW = /(?<!\p{L})(?:each|every|jede[rmns]?)(?!\p{L})[^.?!]{1,60}(?<!\p{L})(?:and|with|und|mit|samt)(?!\p{L})[^.?!]{0,50}(?<!\p{L})(?:below|under|underneath|within|darunter)(?!\p{L})/iu;
const COUNTS: Record<string, number> = { two: 2, "2": 2, zwei: 2, three: 3, "3": 3, drei: 3, four: 4, "4": 4, vier: 4 };

/** The levels below an item the question asks for; 1 where it asks no further than the items directly below. */
function levelsAsked(question: string): number {
  const count = LEVEL_COUNT.exec(question)?.[1]?.toLowerCase();
  if (count) return COUNTS[count] ?? CAPS.steps;
  if (ALL_DOWN.test(question)) return CAPS.steps;
  return EACH_AND_BELOW.test(question) ? 2 : 1;
}

/** The most items Ziffr reads in one question to find the one named: no more than the model may take steps. */
const MAX_LOOKS = CAPS.steps;
/** Whether the question's wall time is used up: no read is started then. */
const spent = (budget: Budget) => budget.remainingMs() <= 1_000;

/** A year written in a question, not part of a longer or a decimal number. */
const YEAR = /(?<![\d.,])20\d{2}(?![.,]?\d)/;
/** The month (0 to 11) and the year a question names, each only where it is named. */
function datesAsked(question: string): { month?: number; year?: number } {
  const month = MONTHS.findIndex((m) => m.test(question));
  const year = YEAR.exec(question)?.[0];
  return { ...(month < 0 ? {} : { month }), ...(year ? { year: Number(year) } : {}) };
}

/** The first day of the month to read. A month without a year is the latest such month; a past year without a month is its last month; else nothing (the latest). */
function periodAsked({ month, year }: { month?: number; year?: number }, now = new Date()): string | undefined {
  if (month === undefined) return year && year < now.getUTCFullYear() ? `${year}-12-01` : undefined;
  const y = year ?? (month > now.getUTCMonth() ? now.getUTCFullYear() - 1 : now.getUTCFullYear());
  return `${y}-${String(month + 1).padStart(2, "0")}-01`;
}

/** Whether a text names this item as a whole word. */
function names(said: string, name: string): boolean {
  const [text, word] = [said.toLocaleLowerCase("de"), name.toLocaleLowerCase("de")];
  const letter = /[\p{L}\p{N}]/u;
  for (let at = text.indexOf(word); at >= 0 && word; at = text.indexOf(word, at + 1)) {
    if (!letter.test(text[at - 1] ?? " ") && !letter.test(text[at + word.length] ?? " ")) return true;
  }
  return false;
}

type Start = { item_id: string; name: string; hierarchy: string };
/** The items where the asker's view starts, through the same read the model has; `facts` takes their names as listed. */
async function starts(run: RunTool, budget: Budget, facts: Facts): Promise<Start[]> {
  if (spent(budget)) return [];
  const out = await run("list_hierarchies", {}, facts, budget);
  try {
    const r = JSON.parse(out.split("\n")[0]!) as { hierarchies?: { name: string; items: { item_id: string; name: string }[] }[] };
    return (r.hierarchies ?? []).flatMap((h) => h.items.map((i) => ({ ...i, hierarchy: h.name })));
  } catch { return []; }
}

/** An item the asker may see, with where it stands: its Hierarchy and, where walked to, the item above it. */
type Seen = { name: string; hierarchy: string; above?: string };

/** The items the asker may see, by id, looked up level by level from where their view starts; stops at the most looks or when time is up (`cut`). */
async function visibleItems(run: RunTool, budget: Budget): Promise<{ items: Map<string, Seen>; cut: boolean }> {
  const top = await starts(run, budget, newFacts());
  const queue = top.map((i) => i.item_id);
  const items = new Map<string, Seen>(top.map((i) => [i.item_id, { name: i.name, hierarchy: i.hierarchy }]));
  for (let looked = 0; queue.length && looked < MAX_LOOKS && !spent(budget); looked++) {
    const scratch = newFacts();
    const id = queue.shift()!;
    const at = items.get(id)!;
    await run("get_hierarchy_item", { item_id: id }, scratch, budget);
    for (const row of scratch.reads[0]?.rows.slice(1) ?? []) {
      if (items.has(row.itemId)) continue;
      items.set(row.itemId, { name: row.name, hierarchy: at.hierarchy, above: at.name });
      if (row.hasBelow) queue.push(row.itemId);
    }
  }
  return { items, cut: queue.length > 0 };
}

const lower = (s: string): string => s.toLocaleLowerCase("de");

/** The visible items a text names: the longest name wins, and every item of that name is given; a Hierarchy named in the text narrows them. */
function itemsNamed(items: Map<string, Seen>, said: string): [string, Seen][] {
  const hits = [...items].filter(([, i]) => names(said, i.name)).sort((a, b) => b[1].name.length - a[1].name.length);
  const best = hits.filter(([, i]) => lower(i.name) === lower(hits[0]![1].name));
  const inNamed = best.filter(([, i]) => lower(i.hierarchy) !== lower(i.name) && names(said, i.hierarchy));
  return inNamed.length ? inNamed : best;
}

/** Asks which of several items of one name is meant, naming only what the asker's own reads gave. */
function whichOne(several: [string, Seen][], lang: Lang): string {
  const de = lang === "de";
  const each = several.slice(0, 5).map(([, i]) => `${i.name} in ${i.hierarchy}${i.above ? `${de ? " unter " : " below "}${i.above}` : ""}`).join("; ");
  return de
    ? `Es gibt mehr als einen Eintrag mit diesem Namen. Welchen meinen Sie: ${each}? Nennen Sie in Ihrer Frage die Hierarchie dazu.`
    : `More than one item has that name. Which do you mean: ${each}? Name the Hierarchy in your question.`;
}

/** Where the model read no item and no Metric: reads, into `facts`, the item the question names, or for "there" the one an earlier question named. True where Ziffr read it; words to send where the name fits several items. */
export async function readForAsker(run: RunTool, facts: Facts, budget: Budget, question: string, earlier: readonly DialogTurn[], lang: Lang = "en"): Promise<boolean | string> {
  if (facts.hierarchy || facts.takeaways.size || [...facts.metrics.values()].some((m) => m.fetched) || !(ASKS.value.test(question) || levelsAsked(question) > 1)) return false;
  const { items } = await visibleItems(run, budget);
  let found = itemsNamed(items, question);
  const asked = datesAsked(question);
  if (!found.length && ASKS.followUp.test(question)) {
    for (const t of [...earlier].reverse()) {
      found = itemsNamed(items, t.question);
      if (!found.length) continue;
      const then = datesAsked(t.question);
      asked.month ??= then.month;
      asked.year ??= then.year;
      break;
    }
  }
  if (!found.length || spent(budget)) return false;
  // Not remembered: the words name items that were only listed, which could not be checked again once access changes.
  if (found.length > 1) { facts.unknown = true; return whichOne(found, lang); }
  const [id, item] = found[0]!;
  const period = periodAsked(asked);
  await run("get_hierarchy_item", { item_id: id, ...(period ? { period } : {}) }, facts, budget);
  // Another Hierarchy may hold the same name deeper than was looked: with more than one, say which this is.
  if (new Set([...items.values()].map((i) => i.hierarchy)).size > 1) facts.from = item.hierarchy;
  return facts.reads.length > 0;
}

/** The reads of a drill-down, the item's own first; `cut` where not every level asked for could be read; `fromStart` where the question named none of the items read and it starts where the asker's view starts. */
export type Drill = { reads: HierarchyRead[]; cut: boolean; fromStart: boolean };

/** For a question about levels below: reads them, into `facts`, through the same read the model has, so only what the asker may see. It starts at the item the question names among those read (else the highest item read, else the one item the asker's view starts at), reads at most as many items as the model has steps, and stops when the question's time is used up. Null where the question asks for no further level or there is no item to start at. */
export async function readLevels(run: RunTool, facts: Facts, budget: Budget, question: string): Promise<Drill | null> {
  const levels = levelsAsked(question);
  if (levels < 2) return null;
  const out: HierarchyRead[] = [];
  let looks = 0;
  let cut = false;
  const get = async (itemId: string, like?: HierarchyRead): Promise<HierarchyRead | undefined> => {
    const have = facts.reads.find((r) => r.rows[0]?.itemId === itemId && (!like || (r.numberId === like.numberId && r.period === like.period)));
    if (have) return have;
    if (looks >= MAX_LOOKS || spent(budget)) return undefined;
    looks++;
    const before = facts.reads.length;
    const period = like?.period ?? periodAsked(datesAsked(question));
    try {
      await run("get_hierarchy_item", { item_id: itemId, ...(like ? { number: like.numberId } : {}), ...(period ? { period } : {}) }, facts, budget);
    } catch (e) {
      if (!(e instanceof OutOfTime)) throw e;
    }
    return facts.reads.length > before ? facts.reads.at(-1) : undefined;
  };
  const rows = facts.reads.flatMap((r) => r.rows.map((x) => ({ ...x, read: r })));
  const named = rows.filter((x) => names(question, x.name)).sort((a, b) => Number(b === b.read.rows[0]) - Number(a === a.read.rows[0]));
  // The highest of the named ones: one that no other named read has directly below it.
  const under = new Set(named.flatMap((n) => (n.itemId === n.read.rows[0]?.itemId ? n.read.rows.slice(1).map((r) => r.itemId) : [])));
  const pick = named.find((n) => !under.has(n.itemId));
  const below = new Set(facts.reads.flatMap((r) => r.rows.slice(1).map((x) => x.itemId)));
  const first = facts.reads.find((r) => !below.has(r.rows[0]?.itemId ?? "")) ?? facts.reads[0];
  let start = pick?.itemId ?? first?.rows[0]?.itemId;
  // Visibility: told from the asker's own view only, so a hidden name and a made-up one give the same answer.
  const top = pick ? [] : await starts(run, budget, newFacts());
  if (!start) {
    if (top.length !== 1) return null;
    start = top[0]!.item_id;
  }
  const fromStart = !top.some((t) => names(question, t.name)) && top.some((t) => t.item_id === start);
  const root = await get(start, pick?.read ?? first);
  if (!root) return null;
  let level = [root];
  out.push(root);
  if (root.notShown) cut = true;
  for (let depth = 1; depth < levels && level.length; depth++) {
    const next: HierarchyRead[] = [];
    for (const row of level.flatMap((r) => r.rows.slice(1)).filter((x) => x.hasBelow)) {
      const read = await get(row.itemId, root);
      if (!read) { cut = true; continue; }
      // Where this asker does not see the number or month there, another one is read: not part of this list.
      if (read.numberId !== root.numberId || read.period !== root.period) {
        facts.reads = facts.reads.filter((r) => r.rows[0]?.itemId !== row.itemId);
        cut = true;
        continue;
      }
      if (read.notShown) cut = true;
      out.push(read);
      next.push(read);
    }
    level = next;
  }
  return { reads: out, cut, fromStart };
}

/** What the model pointed at: `unread` where a pick of a visible Metric cannot be shown or picks were cut, `unseen` where it named a Metric the asker was not given. */
type Picks = { refs: string[]; lines: string[]; unread: boolean; unseen: boolean; change: boolean };
const noPicks = (): Picks => ({ refs: [], lines: [], unread: false, unseen: false, change: false });
type Said = { give?: unknown; text: string };
type Pointed = { type?: unknown; ref?: unknown; metric?: unknown; period?: unknown };
// One class that cannot overlap the braces, and a bound: the text is the model's, so the match must not backtrack.
const MARKER = /\{\{([^{}]{1,200})\}\}/g;
/** The most of the model's text that is searched for markers, and the most picks of a `give_answer` that are taken. */
const TEXT_MAX = 6_000;
const PICKS_MAX = 30;
const KINDS = new Set(["takeaway", "figure", "change", "target"]);

/** The markers `{{kind:ref:period}}` written in a text. */
const markers = (text: string): Pointed[] => [...text.slice(0, TEXT_MAX).matchAll(MARKER)].flatMap((m) => {
  const [type = "", ref, ...period] = m[1]!.split(":").map((p) => p.trim());
  return KINDS.has(type) && ref !== undefined ? [{ type, ref, metric: ref, ...(period.length ? { period: period.join(":") } : {}) }] : [];
});

async function picked(facts: Facts, w: Writer, lang: Lang, said: Said): Promise<Picks> {
  const out = noPicks();
  const given = (said.give as { items?: unknown } | undefined)?.items;
  const wanted: Pointed[] = said.give === undefined
    ? markers(said.text)
    : Array.isArray(given) ? given.slice(0, PICKS_MAX).map((x) => (x && typeof x === "object" ? x : {}) as Pointed) : [];
  if (said.give === undefined ? said.text.length > TEXT_MAX && said.text.indexOf("{{", TEXT_MAX - 200) >= 0 : Array.isArray(given) && given.length > PICKS_MAX) out.unread = true;
  for (const it of wanted) {
    if (it.type === "change") { out.change = true; continue; }
    if (it.type === "takeaway" && typeof it.ref === "string" && facts.takeaways.get(it.ref)?.text) { out.refs.push(it.ref); continue; }
    if ((it.type === "figure" || it.type === "target") && typeof it.metric === "string") {
      const f = facts.metrics.get(it.metric);
      const day = typeof it.period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(it.period) ? it.period : null;
      if (f?.shown) {
        // A Hierarchy cell: the reference of the row read that carries its line.
        const at = day ? await w.resolve(f, day) : ([...f.shown.keys()].sort().pop() ?? null);
        const line = at ? f.shown.get(at)?.[lang] : undefined;
        const ref = line ? [...facts.takeaways.values()].find((t) => ((lang === "de" ? t.de : undefined) ?? t.text) === line)?.ref : undefined;
        if (ref) { out.refs.push(ref); continue; }
      } else if (f?.fetched) {
        const line = await figureLine(w, facts, it.metric, day, lang);
        if (line) { out.lines.push(line); continue; }
      }
      // A Metric the asker was given but that cannot be shown is missing from the answer; one they were not given is not told apart from a made-up one.
      if (f) out.unread = true; else out.unseen = true;
    }
  }
  return out;
}

/** Said where something asked for is not among what the asker was given: the same whether it exists or not. */
const unseenLine = (lang: Lang): string => (lang === "de" ? "Etwas davon ist nicht in den Zahlen, die Sie sehen dürfen." : "Something asked for is not in the numbers you may see.");

/** The answer about the items read in this question, one line each; null where none was read. `said` is what the model sent, or null where it read nothing itself. */
export async function hierarchyAnswer(facts: Facts, w: Writer, lang: Lang, question: string, said: Said | null, drill: Drill | null = null): Promise<string | null> {
  // A drill-down's own reads come first, so each item stands with the read of the same number and period.
  const reads = drill ? [...drill.reads, ...facts.reads.filter((r) => !drill.reads.includes(r))] : facts.reads;
  if (!facts.hierarchy || !reads.length) return null;
  const p = said ? await picked(facts, w, lang, said) : noPicks();
  const asks = { missing: ASKS.missing.test(question), change: ASKS.change.test(question) || p.change, highest: ASKS.highest.test(question) };
  const chosen = new Set(p.refs);
  const items = new Set<string>();
  const notShown = new Set<string>();
  const extra = new Set<string>();
  const rowRefs = new Set(reads.flatMap((r) => r.rows.map((x) => x.ref)));
  const whole = (r: HierarchyRead) => { for (const x of r.rows) items.add(x.itemId); if (r.notShown) notShown.add(r.notShown); };
  for (const r of reads) {
    const rows = r.rows.filter((x) => chosen.has(x.ref));
    // Two or more of the items below picked is a list: shown whole, so none is lost.
    if (rows.filter((x) => x !== r.rows[0]).length >= 2) whole(r);
    else for (const x of rows) items.add(x.itemId);
  }
  for (const ref of chosen) if (!rowRefs.has(ref)) extra.add(ref);
  // Levels below were asked for: every item of every level read is shown, whatever the model picked.
  for (const r of drill?.reads ?? []) whole(r);

  // Where no Hierarchy line was picked, other lines do not stand in for the items read.
  const own = new Set(reads.flatMap((r) => [...r.changes, ...r.missing, r.highest, r.notShown]));
  const ownPicked = () => [...extra].some((ref) => own.has(ref));
  const nothing = !items.size && !ownPicked();
  if (nothing) {
    // Nothing usable was picked: what the question asks for, else every item read.
    if (asks.missing) for (const r of reads) for (const ref of r.missing) extra.add(ref);
    if (asks.change) for (const r of reads) for (const ref of r.changes.slice(0, 1)) extra.add(ref);
    if (!ownPicked()) for (const r of reads) whole(r);
  }
  // What the question asks for and the pick left out, about the reads the answer is from.
  const used = reads.filter((r) => r.rows.some((x) => items.has(x.itemId) && (nothing || chosen.has(x.ref) || x !== r.rows[0])) || [...r.changes, ...r.missing].some((ref) => extra.has(ref)));
  for (const r of used) {
    if (asks.highest && r.highest) extra.add(r.highest);
    // No highest to tell: say that not every item is shown.
    else if (asks.highest && r.notShown) extra.add(r.notShown);
    if (asks.missing && !r.missing.some((ref) => extra.has(ref))) for (const ref of r.missing) extra.add(ref);
    if (asks.change && r.changes[0] && !r.changes.some((ref) => extra.has(ref))) extra.add(r.changes[0]);
  }

  const lines: string[] = [];
  const under: { depth: number; line: string }[] = [];
  const shown = new Set<string>();
  const put = (ref: string, depth: number) => {
    const t = facts.takeaways.get(ref);
    const line = t && takeawayLine(t, lang);
    if (line && !shown.has(line)) { shown.add(line); under.push({ depth, line }); }
  };
  // A drill-down: an item's own read stands right under its line.
  const below = new Set(reads.flatMap((r) => r.rows.slice(1).map((x) => x.itemId)));
  const done = new Set<HierarchyRead>();
  const tree = (r: HierarchyRead, depth: number) => {
    if (done.has(r)) return;
    done.add(r);
    r.rows.forEach((x, i) => {
      const at = i === 0 ? depth : depth + 1;
      if (items.has(x.itemId)) put(x.ref, at);
      const own = i === 0 ? undefined : reads.find((o) => o.rows[0]?.itemId === x.itemId);
      if (own) tree(own, at);
    });
    if (r.notShown && notShown.has(r.notShown)) put(r.notShown, 0);
  };
  for (const r of reads) if (!below.has(r.rows[0]?.itemId ?? "")) tree(r, 0);
  for (const r of reads) tree(r, 0);
  // Indented from the highest item shown, not from one that was read and left out.
  const top = Math.min(...under.map((u) => u.depth));
  lines.push(...under.map((u) => (u.depth > top ? `${"  ".repeat(u.depth - top - 1)}• ${u.line}` : u.line)));
  under.length = 0;
  for (const ref of extra) put(ref, 0);
  lines.push(...under.map((u) => u.line));
  lines.push(...p.lines.filter((l) => !shown.has(l)));
  if (!lines.length) return null;
  if (drill?.cut) lines.push(lang === "de" ? "Nicht alle gefragten Ebenen darunter sind hier zu sehen; öffnen Sie die Hierarchie in Ziffr." : "Not every level asked for below is shown here; open the Hierarchy in Ziffr.");
  if (p.unseen || facts.unseen) lines.push(unseenLine(lang));
  if (p.unread || facts.failed) lines.push(uncheckedLine(lang));
  if (facts.from) lines.unshift(`${lang === "de" ? "Hierarchie" : "Hierarchy"}: ${facts.from}`);
  if (drill?.fromStart) lines.unshift(lang === "de" ? "Hier beginnt Ihre Ansicht." : "This is where your view starts.");
  return lines.join("\n");
}

/** For a question about a number that the model answered without reading anything it could show: Ziffr's own words, naming only where the asker's view starts. Null where the asker has no Hierarchy, the question asks for no number, or the model's reply offers a Metric it was shown. */
export async function visibleStarts(run: RunTool, facts: Facts, budget: Budget, question: string, said: string, lang: Lang): Promise<string | null> {
  if (facts.hierarchy || !facts.tools.length || facts.takeaways.size || [...facts.metrics.values()].some((m) => m.fetched) || !ASKS.number.test(question)) return null;
  if ([...facts.metrics.values()].some((m) => names(said, m.name))) return null;
  // Into the real facts: a turn that names items only listed is not remembered.
  const at = [...new Set((await starts(run, budget, facts)).map((i) => i.name))].slice(0, 10).join(", ");
  if (!at) return null;
  return lang === "de"
    ? `Dazu finde ich in den Zahlen, die Sie sehen dürfen, nichts. Sie können nach diesen Einträgen und allem darunter fragen: ${at}.`
    : `I could not find that in the numbers you may see. You can ask me about these and everything below them: ${at}.`;
}
