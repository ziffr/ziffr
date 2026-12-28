// Finding a Starter Kit (GLOSSARY: Starter Kit, Contains, Works With, Unclassified; spec 0140): the tabs, filter groups,
// counts and orders of the Starter Kits page, as pure functions over a list the caller was already allowed to see. Safe
// in the browser. Nothing here reads data or grants anything: a filter only narrows the list it is given.
// The public Marketplace site applies the same rules (spec 0140).
import { CLASSIFYING_PARTS, EMPLOYEE_BANDS, INDUSTRIES, SEGMENTS, type ClassifyingPart, type PackAudience } from "@ziffr/pack/audience";
import { CONTAINS, packContains, packWorksWith, type PackContains } from "@ziffr/pack/classify";
import { BUSINESS_FUNCTIONS } from "@ziffr/pack/business-functions";
import { FEED_TEMPLATE_LABELS } from "@ziffr/pack/comes-from";
import type { Pack } from "@ziffr/pack";

/** Who a kit is from, as the “Created by” group says it. */
export type KitAuthorKind = "ziffr" | "partner" | "community";

/** What the filters and orders read of one kit, wherever it is listed. */
export type KitAbout = {
  author: KitAuthorKind;
  priced: boolean;
  audience?: PackAudience;
  worksWith: string[];
  contains: PackContains[];
  /** When it was published or first came with Ziffr, for “Newest”; absent where nothing says. */
  published?: string;
  /** The Marketplace's counts (spec 0141); absent where nothing was said, as for an older Marketplace. */
  installs?: number;
  favourites?: number;
  ratingCount?: number;
  ratingAverage?: number;
};

/** One kit as the list filters it. `ours` is a kit this Workspace made; `systems` are those of `worksWith` that “Works
 * with” offers (`withOfferedSystems`). */
export type BrowseKit = KitAbout & { id: string; name: string; installed: boolean; ours?: boolean; systems?: string[] };

/** `KitAbout` of a checked Starter Kit file. `author` and `published` come from where the file came from, never from it. */
export function aboutPack(pack: Pick<Pack, "contents" | "hierarchies" | "feeds" | "workspaces" | "offers" | "audience" | "price">, from: { author: KitAuthorKind; published?: string }): KitAbout {
  return {
    author: from.author, priced: !!pack.price, ...(pack.audience ? { audience: pack.audience } : {}),
    worksWith: packWorksWith(pack), contains: packContains(pack), ...(from.published ? { published: from.published } : {}),
  };
}

/** `KitAbout` of a Marketplace listing: what the service says, for filtering and labelling only. Installing and buying
 * read the signed file. */
export function aboutListing(listing: { id: string; audience?: PackAudience; contains?: PackContains[]; worksWith?: string[]; partner?: boolean; published?: string; price?: unknown; installs?: number; favourites?: number; ratingCount?: number; ratingAverage?: number }): KitAbout {
  const counts = Object.fromEntries((["installs", "favourites", "ratingCount", "ratingAverage"] as const).flatMap((k) => (listing[k] === undefined ? [] : [[k, listing[k]]])));
  return {
    author: listing.id.startsWith("ziffr/") ? "ziffr" : listing.partner ? "partner" : "community",
    priced: !!listing.price, ...(listing.audience ? { audience: listing.audience } : {}),
    worksWith: listing.worksWith ?? [], contains: listing.contains ?? [], ...(listing.published ? { published: listing.published } : {}), ...counts,
  };
}

/** The tabs of the page. */
export const KIT_TABS = ["all", "favourites", "installed", "ours"] as const;
/** One of them. */
export type KitTab = (typeof KIT_TABS)[number];

/** The kits a tab lists. */
export function inTab<K extends BrowseKit>(kits: readonly K[], tab: KitTab, favourites: ReadonlySet<string>): K[] {
  return kits.filter((k) => tab === "all" || (tab === "favourites" ? favourites.has(k.id) : tab === "installed" ? k.installed : !!k.ours));
}

// The systems of the Automation Templates Ziffr knows; a template's "forecast" twin is the same system.
const TEMPLATE_SYSTEMS = Object.values(FEED_TEMPLATE_LABELS).map((label) => label.replace(/ forecast$/, ""));

/** The kits with what “Works with” offers of each (spec 0141, the rule of the public site): a name is a publisher's free
 * text, so it becomes a filter value only when it is a system of a known Automation Template, or two different
 * publishers among `listed` name it. A card keeps the publisher's own words. */
export function withOfferedSystems<K extends BrowseKit>(kits: readonly K[], listed: readonly { id: string; worksWith?: readonly string[] }[] = kits): K[] {
  const offered = new Map(TEMPLATE_SYSTEMS.map((n) => [n.toLowerCase(), n]));
  const first = new Map<string, { name: string; publisher: string }>();
  for (const k of listed) {
    const publisher = k.id.split("/")[0]!;
    for (const name of k.worksWith ?? []) {
      const key = name.toLowerCase();
      const seen = first.get(key);
      if (!seen) first.set(key, { name, publisher });
      else if (seen.publisher !== publisher && !offered.has(key)) offered.set(key, seen.name);
    }
  }
  return kits.map((k) => ({ ...k, systems: [...new Set(k.worksWith.flatMap((n) => offered.get(n.toLowerCase()) ?? []))] }));
}

/** The filter groups in the order the column shows them. */
export const KIT_GROUPS = ["createdBy", "functions", "contains", "worksWith", "price", "industries", "employeeBands", "segments"] as const;
/** One of them. */
export type KitGroup = (typeof KIT_GROUPS)[number];

/** The value of a classifying group for a kit that neither names values there nor says it fits any. */
export const UNCLASSIFIED = "unclassified";
/** A group longer than this shows this many and a “More (n)” control. */
export const GROUP_SHOWN = 5;

/** The ticked values by group. */
export type KitFilter = Partial<Record<KitGroup, readonly string[]>>;

const FIXED: Record<Exclude<KitGroup, "worksWith">, readonly string[]> = {
  createdBy: ["ziffr", "partner", "community"], price: ["free", "paid"], contains: CONTAINS,
  functions: BUSINESS_FUNCTIONS, industries: INDUSTRIES, employeeBands: EMPLOYEE_BANDS, segments: SEGMENTS,
};
const classifying = (group: KitGroup): group is ClassifyingPart => (CLASSIFYING_PARTS as readonly string[]).includes(group);

/** The values a kit has in a group. A kit that says “Any” has every value there is. */
export function kitValues(kit: KitAbout & { systems?: string[] }, group: KitGroup): readonly string[] {
  if (group === "createdBy") return [kit.author];
  if (group === "price") return [kit.priced ? "paid" : "free"];
  if (group === "contains") return kit.contains;
  if (group === "worksWith") return kit.systems ?? kit.worksWith;
  if (kit.audience?.any?.includes(group)) return FIXED[group];
  const named = kit.audience?.[group];
  return named?.length ? named : [UNCLASSIFIED];
}

// Strict: several values in a group mean either, groups combine, and a kit naming another or nothing does not match.
const matches = (kit: KitAbout, filter: KitFilter, except?: KitGroup): boolean =>
  KIT_GROUPS.every((g) => g === except || !filter[g]?.length || kitValues(kit, g).some((v) => filter[g]!.includes(v)));

/** The kits the ticked values leave, in the order given. */
export function filterKits<K extends BrowseKit>(kits: readonly K[], filter: KitFilter): K[] {
  return kits.filter((k) => matches(k, filter));
}

/** One checkbox: its value, how many kits ticking it would list, and whether it waits behind “More (n)”. */
export type KitOption = { value: string; count: number; more: boolean };
/** One group of the column; `options` empty means the group is not shown. */
export type KitGroupOptions = { group: KitGroup; options: KitOption[]; more: number };

/**
 * The column for the kits of a tab: only values some kit has, the most common first, each counted with the other groups'
 * ticks applied. “Unclassified” comes last, is never behind “More”, and is listed while any kit is unclassified. A ticked
 * value is always shown.
 */
export function kitGroups(kits: readonly BrowseKit[], filter: KitFilter): KitGroupOptions[] {
  return KIT_GROUPS.map((group) => {
    const all = new Map<string, number>();
    const now = new Map<string, number>();
    for (const kit of kits) {
      const narrowed = matches(kit, filter, group);
      for (const v of kitValues(kit, group)) {
        all.set(v, (all.get(v) ?? 0) + 1);
        if (narrowed) now.set(v, (now.get(v) ?? 0) + 1);
      }
    }
    const order = group === "worksWith" ? [...all.keys()].sort((a, b) => a.localeCompare(b, "en")) : FIXED[group];
    const ticked = filter[group] ?? [];
    const listed = order.filter((v) => v !== UNCLASSIFIED && (all.has(v) || ticked.includes(v))).sort((a, b) => (all.get(b) ?? 0) - (all.get(a) ?? 0));
    const options: KitOption[] = listed.map((value, i) => ({ value, count: now.get(value) ?? 0, more: i >= GROUP_SHOWN && !ticked.includes(value) }));
    if (classifying(group) && (all.has(UNCLASSIFIED) || ticked.includes(UNCLASSIFIED))) options.push({ value: UNCLASSIFIED, count: now.get(UNCLASSIFIED) ?? 0, more: false });
    return { group, options, more: options.filter((o) => o.more).length };
  });
}

/** The orders of the list. The last three need the Marketplace's counts (`sortsFor`). */
export const KIT_SORTS = ["suggested", "az", "newest", "favourites", "installs", "rating"] as const;
/** One of them. */
export type KitSort = (typeof KIT_SORTS)[number];

/** The orders offered for these kits: one by a count only when some kit has that count, so none with an older
 * Marketplace. */
export function sortsFor(kits: readonly KitAbout[]): KitSort[] {
  const counted = { favourites: "favourites", installs: "installs", rating: "ratingCount" } as const;
  return KIT_SORTS.filter((s) => !(s in counted) || kits.some((k) => k[counted[s as keyof typeof counted]] !== undefined));
}

// “Best rated” (spec 0141): the average pulled towards 3 by three ratings, so that one 5-star rating does not lead.
const score = (k: KitAbout) => (k.ratingCount ? ((k.ratingAverage ?? 0) * k.ratingCount + 3 * 3) / (k.ratingCount + 3) : -1);

/** Sorts without changing the input. “Suggested” is the order given (the caller ranks first); “Newest” puts a kit with no
 * date last, “Best rated” an unrated one. */
export function sortKits<K extends BrowseKit>(kits: readonly K[], sort: KitSort): K[] {
  const out = [...kits];
  if (sort === "az") out.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  if (sort === "newest") out.sort((a, b) => (b.published ?? "").localeCompare(a.published ?? ""));
  if (sort === "favourites") out.sort((a, b) => (b.favourites ?? -1) - (a.favourites ?? -1));
  if (sort === "installs") out.sort((a, b) => (b.installs ?? -1) - (a.installs ?? -1));
  if (sort === "rating") out.sort((a, b) => score(b) - score(a) || (b.ratingCount ?? 0) - (a.ratingCount ?? 0));
  return out;
}
