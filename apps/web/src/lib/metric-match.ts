// Matching what someone types in a new Metric's Name against Metrics they have, the Metric Catalog and the entries of
// Packs they added (GLOSSARY: Metric, Metric Catalog, Pack). Pure and the same every time; it only ranks lists the
// caller already read, so it can show nothing the person may not see. Short forms work: every typed word must start a
// word of the name (or of an alias), case and accents do not matter, exact words rank before prefixes.

/** Short forms people type, by the lowercase name of the catalog entry they mean. */
export const CATALOG_ALIASES: Record<string, readonly string[]> = {
  "customer satisfaction": ["csat", "cust sat"],
  "net promoter score": ["nps"],
  "monthly recurring revenue": ["mrr"],
  "annual recurring revenue": ["arr"],
  "customer acquisition cost": ["cac"],
  "customer lifetime value": ["ltv", "clv"],
  "churn rate": ["churn", "attrition"],
  "average order value": ["aov"],
  "daily active users": ["dau"],
  "net revenue retention": ["nrr"],
  "first response time": ["frt"],
};

/** Lowercase, without accents, words only. */
export function words(text: string): string[] {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** How well the typed words fit the candidate's words (its name, then aliases): 0 when one typed word starts no
 * word of it; else more for exact words, a name that starts with what was typed, and a shorter name. */
export function score(query: string, name: string, aliases: readonly string[] = []): number {
  const typed = words(query);
  if (!typed.length) return 0;
  const nameWords = words(name);
  const pool = [...nameWords, ...aliases.flatMap(words)];
  let total = 0;
  for (const t of typed) {
    if (pool.includes(t)) total += 3;
    else if (pool.some((w) => w.startsWith(t))) total += 2;
    else return 0;
  }
  const lead = nameWords.slice(0, typed.length).every((w, i) => w.startsWith(typed[i]));
  return total + (lead ? 2 : 0) + (nameWords.length === typed.length ? 1 : 0) - nameWords.length / 100;
}

/** A candidate with a name and, for the catalog, aliases. */
type Candidate<T> = { item: T; name: string; aliases?: readonly string[] };

/** The best `limit` candidates for the typed text, best first; none for fewer than two letters. */
export function best<T>(query: string, candidates: readonly Candidate<T>[], limit: number): T[] {
  if (query.trim().length < 2) return [];
  return candidates
    .map((c) => ({ c, s: score(query, c.name, c.aliases) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.c.name.localeCompare(b.c.name))
    .slice(0, limit)
    .map((x) => x.c.item);
}

/** At most this many suggestions in all, in at most three groups. */
export const SUGGESTION_TOTAL = 5;

/** The three groups for the typed text: up to two of the person's own, up to two from Packs they added, and the
 * catalog filling up to five in all. Each group is shown in its own place, so a Metric they have comes first. */
export function groupSuggestions<A, B, C>(query: string, own: readonly Candidate<A>[], catalog: readonly Candidate<B>[], packs: readonly Candidate<C>[]) {
  const mine = best(query, own, 2);
  const inPacks = best(query, packs, 2);
  const fromCatalog = best(query, catalog, Math.max(1, SUGGESTION_TOTAL - mine.length - inPacks.length));
  return { own: mine, catalog: fromCatalog, packs: inPacks.slice(0, Math.max(0, SUGGESTION_TOTAL - mine.length - fromCatalog.length)) };
}
