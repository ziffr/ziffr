// The answer Ask Ziffr writes about a Hierarchy (GLOSSARY: Ask Ziffr, Hierarchy, Hierarchy Item; spec 0131), whatever the model
// wrote: one line per item, each a line Ziffr made from this question's reads. The model only picks which lines; its own words
// are not shown, and where it picks nothing usable, Ziffr picks by the question. Where the model read no item, Ziffr reads the one
// named. Visibility: every read goes through the same tools as the asker (`reads.ts`), so nothing here can show more than they
// show; a name the asker may not see is never confirmed or denied. Ziffr Business License, see ../../LICENSE.
import type { DialogTurn } from "@ziffr/core/ask-dialog";
import { figureLine, takeawayLine, uncheckedLine, type Lang, type Writer } from "./compose";
import { CAPS, newFacts, type Budget, type Facts, type HierarchyRead, type RunTool } from "./tools";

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
/** The most items Ziffr reads in one question to find the one named: no more than the model may take steps. */
const MAX_LOOKS = CAPS.steps;
/** Whether the question's wall time is used up: no read is started then. */
const spent = (budget: Budget) => budget.remainingMs() <= 1_000;

/** The first day of the month a question names, in the year of the latest such month; nothing where it names none. */
function monthAsked(question: string, now = new Date()): string | undefined {
  const i = MONTHS.findIndex((m) => m.test(question));
  if (i < 0) return undefined;
  const year = i > now.getUTCMonth() ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
  return `${year}-${String(i + 1).padStart(2, "0")}-01`;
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

/** The items where the asker's view starts, through the same read the model has; `facts` takes their names as listed. */
async function starts(run: RunTool, budget: Budget, facts: Facts): Promise<{ item_id: string; name: string }[]> {
  if (spent(budget)) return [];
  const out = await run("list_hierarchies", {}, facts, budget);
  try {
    const r = JSON.parse(out.split("\n")[0]!) as { hierarchies?: { items: { item_id: string; name: string }[] }[] };
    return (r.hierarchies ?? []).flatMap((h) => h.items);
  } catch { return []; }
}

/** The items the asker may see, by id, looked up level by level from where their view starts; stops at the most looks or when time is up. */
async function visibleItems(run: RunTool, budget: Budget): Promise<Map<string, string>> {
  const top = await starts(run, budget, newFacts());
  const queue = top.map((i) => i.item_id);
  const seen = new Map(top.map((i) => [i.item_id, i.name]));
  for (let looked = 0; queue.length && looked < MAX_LOOKS && !spent(budget); looked++) {
    const scratch = newFacts();
    await run("get_hierarchy_item", { item_id: queue.shift()! }, scratch, budget);
    for (const row of scratch.reads[0]?.rows.slice(1) ?? []) {
      if (seen.has(row.itemId)) continue;
      seen.set(row.itemId, row.name);
      if (row.hasBelow) queue.push(row.itemId);
    }
  }
  return seen;
}

/** The visible item a text names; the longest name wins. */
const itemNamed = (items: Map<string, string>, said: string): string | null =>
  [...items].filter(([, n]) => names(said, n)).sort((a, b) => b[1].length - a[1].length)[0]?.[0] ?? null;

/** Where the model read no item and no Metric: reads, into `facts`, the item the question names, or for "there" the one an earlier question named. True where Ziffr read it. */
export async function readForAsker(run: RunTool, facts: Facts, budget: Budget, question: string, earlier: readonly DialogTurn[]): Promise<boolean> {
  if (facts.hierarchy || facts.takeaways.size || [...facts.metrics.values()].some((m) => m.fetched) || !ASKS.value.test(question)) return false;
  const items = await visibleItems(run, budget);
  let id = itemNamed(items, question);
  let month = monthAsked(question);
  if (!id && ASKS.followUp.test(question)) {
    for (const t of [...earlier].reverse()) {
      id = itemNamed(items, t.question);
      if (id) { month ??= monthAsked(t.question); break; }
    }
  }
  if (!id || spent(budget)) return false;
  await run("get_hierarchy_item", { item_id: id, ...(month ? { period: month } : {}) }, facts, budget);
  return facts.reads.length > 0;
}

/** What the model pointed at: `lost` where it pointed at something that is not there, `unread` where that was a figure of an ordinary Metric (really missing). */
type Picks = { refs: string[]; lines: string[]; lost: boolean; unread: boolean; change: boolean };
const noPicks = (): Picks => ({ refs: [], lines: [], lost: false, unread: false, change: false });
type Said = { give?: unknown; text: string };
type Pointed = { type?: unknown; ref?: unknown; metric?: unknown; period?: unknown };
const MARKERS = /\{\{\s*(takeaway|figure|change|target)\s*:\s*([^}:]*?)\s*(?::\s*([^}]*?)\s*)?\}\}/g;

async function picked(facts: Facts, w: Writer, lang: Lang, said: Said): Promise<Picks> {
  const out = noPicks();
  const given = (said.give as { items?: unknown } | undefined)?.items;
  const wanted: Pointed[] = said.give === undefined
    ? [...said.text.matchAll(MARKERS)].map((m) => ({ type: m[1], ref: m[2], metric: m[2], period: m[3] }))
    : Array.isArray(given) ? given.slice(0, 30).map((x) => (x && typeof x === "object" ? x : {}) as Pointed) : [{}];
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
        out.unread = true;
      }
    }
    out.lost = true;
  }
  return out;
}

/** The answer about the items read in this question, one line each; null where none was read. `said` is what the model sent, or null where it read nothing itself. */
export async function hierarchyAnswer(facts: Facts, w: Writer, lang: Lang, question: string, said: Said | null): Promise<string | null> {
  const reads = facts.reads;
  if (!facts.hierarchy || !reads.length) return null;
  const p = said ? await picked(facts, w, lang, said) : noPicks();
  const asks = { missing: ASKS.missing.test(question), change: ASKS.change.test(question) || p.change, highest: ASKS.highest.test(question) };
  const chosen = new Set(p.lost ? [] : p.refs);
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

  const nothing = !items.size && !extra.size && !p.lines.length;
  if (nothing) {
    // Nothing usable was picked: what the question asks for, else every item read.
    if (asks.missing) for (const r of reads) for (const ref of r.missing) extra.add(ref);
    if (asks.change) for (const r of reads) for (const ref of r.changes.slice(0, 1)) extra.add(ref);
    if (!extra.size) for (const r of reads) whole(r);
  }
  // What the question asks for and the pick left out, about the reads the answer is from.
  const used = reads.filter((r) => r.rows.some((x) => items.has(x.itemId) && (nothing || chosen.has(x.ref) || x !== r.rows[0])) || [...r.changes, ...r.missing].some((ref) => extra.has(ref)));
  for (const r of used) {
    if (asks.highest && r.highest) extra.add(r.highest);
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
  if (p.unread) lines.push(uncheckedLine(lang));
  return lines.length ? lines.join("\n") : null;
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
