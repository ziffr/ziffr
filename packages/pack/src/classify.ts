// What a Starter Kit is found by (GLOSSARY: Starter Kit, Contains, Works With; spec 0140): what it contains and which
// systems its numbers can come from, both read from the file itself, never typed by the author. MIT, so a Marketplace
// derives the same words from a checked file. Security: the words come from a checked file or, for a listing, through
// `knownContains` and `knownWorksWith`; they only filter and label a list, they grant nothing.
import { FEED_TEMPLATE_LABELS } from "./comes-from.js";
import type { Pack, PackKind } from "./pack.js";
import type { PackWorkspace } from "./pack-solutions.js";

/** Everything a Starter Kit can hold, with the words for it. Every kind of `contents` must be here (the type says so),
 * then the things beside `contents`. */
export const CONTAINS_LABELS = {
  metrics: "Metrics",
  goals: "Goals",
  dashboards: "Dashboards",
  decks: "Decks",
  workflows: "Workflows",
  widgets: "Widgets",
  views: "View Designs",
  analyses: "Analysis Recipes",
  themes: "Themes",
  looks: "App Looks",
  hierarchies: "Hierarchies",
  feeds: "Automation Templates",
  workspaces: "Workspaces",
  offers: "Offers",
} as const satisfies Record<PackKind, string> & Record<string, string>;
/** A kind of thing a Starter Kit holds. */
export type PackContains = keyof typeof CONTAINS_LABELS;
/** Every kind, in the order a card names them. */
export const CONTAINS = Object.keys(CONTAINS_LABELS) as PackContains[];

type Holder = Pick<Pack, "contents" | "hierarchies" | "feeds">;

/** What a checked Starter Kit contains. A Kit Solution holds its things in its Kit Workspaces, so they count too. */
export function packContains(pack: Pick<Pack, "contents" | "hierarchies" | "feeds" | "workspaces" | "offers">): PackContains[] {
  const parts: (Holder | PackWorkspace)[] = [pack, ...(pack.workspaces ?? [])];
  const found = new Set<string>();
  for (const part of parts) {
    for (const [kind, list] of Object.entries(part.contents)) if (Array.isArray(list) && list.length) found.add(kind);
    if (part.hierarchies?.length) found.add("hierarchies");
    if (part.feeds?.length) found.add("feeds");
    if (part.contents.metrics?.some((m) => m.metric?.kind === "rating")) found.add("goals");
  }
  if ((pack.workspaces?.length ?? 0) > 1) found.add("workspaces");
  if (pack.offers?.length) found.add("offers");
  return CONTAINS.filter((k) => found.has(k));
}

/** Limits on the names under “Works with”, for readers of a listing. */
export const WORKS_WITH_LIMITS = { systems: 30, name: 40 } as const;

// Two templates of one system are one system to a person choosing a kit.
const systemOfTemplate = (id: string): string => (FEED_TEMPLATE_LABELS[id] ?? id).replace(/ forecast$/, "");
const systemOfWords = (words: string): string => words.trim().replace(/ Feed$/, "");

/** The systems a checked Starter Kit's numbers can come from: the Automation Templates it names, and for a number no
 * template fills, the system its creator names. “Any system” says nothing and is left out. */
export function packWorksWith(pack: Pick<Pack, "contents" | "feeds" | "workspaces">): string[] {
  const names = new Map<string, string>();
  const add = (n: string) => { if (n && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), n.slice(0, WORKS_WITH_LIMITS.name)); };
  for (const part of [pack, ...(pack.workspaces ?? [])]) {
    const filled = new Set((part.feeds ?? []).flatMap((f) => f.fills));
    for (const f of part.feeds ?? []) if (f.template !== "any") add(systemOfTemplate(f.template));
    for (const m of part.contents.metrics ?? []) if (m.comesFrom?.system && !filled.has(m.key)) add(systemOfWords(m.comesFrom.system));
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b, "en")).slice(0, WORKS_WITH_LIMITS.systems);
}

/** The kinds a listing names that this reader knows. */
export const knownContains = (value: unknown): PackContains[] => (Array.isArray(value) ? CONTAINS.filter((k) => value.includes(k)) : []);

/** The systems a listing names: plain short words, each once. */
export const knownWorksWith = (value: unknown): string[] =>
  Array.isArray(value)
    ? [...new Set(value.slice(0, WORKS_WITH_LIMITS.systems).filter((n): n is string => typeof n === "string" && /^[^\p{Cc}<>]{1,40}$/u.test(n) && n.trim() === n))]
    : [];
