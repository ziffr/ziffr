// Finding a Pack (spec 0072; GLOSSARY: Pack, Pack Audience, Business Function): what a person searches and filters for,
// and how the Packs of an answer are shown for it. Pure: a listing's audience and tags are the Marketplace's words and
// decide only what is shown where.
import type { PackAudience } from "@ziffr/pack/audience";
import { packTagKey } from "@ziffr/pack/pack-tag";

/** The search words, the one tag and the one value per filter a person chose; "" is not chosen. The names are the ones
 * the search takes. Never filled from the Workspace Profile. */
export type Choice = { q: string; tag: string; function: string; industry: string; size: string; customer: string };

/** Nothing searched and nothing filtered. */
export const NO_CHOICE: Choice = { q: "", tag: "", function: "", industry: "", size: "", customer: "" };

/** The part of a Pack Audience each filter asks about. */
const PARTS = { function: "functions", industry: "industries", size: "employeeBands", customer: "segments" } as const;

/** One of the four filters over a Pack Audience. */
export type Filter = keyof typeof PARTS;

/** Whether nothing is searched or filtered, so the newest list is shown and nothing needs to be asked. */
export const isPlain = (choice: Choice) => Object.values(choice).every((v) => !v.trim());

type Listed = { audience?: PackAudience; tags?: string[] };

/** What a listing names for a filter. */
export const namedFor = (pack: Listed, filter: Filter): readonly string[] => pack.audience?.[PARTS[filter]] ?? [];

/** The Packs that fit the chosen filters and tag: `matches` name every chosen filter; `open` name no limit for at least
 * one, those naming more of them first. A Pack that names other values for a filter, or lacks the tag, is left out. */
export function byFit<T extends Listed>(packs: readonly T[], choice: Choice): { matches: T[]; open: T[] } {
  const asked = (Object.keys(PARTS) as Filter[]).filter((f) => choice[f]);
  const tag = choice.tag ? packTagKey(choice.tag) : "";
  const fit = packs
    .filter((p) => (!tag || (p.tags ?? []).some((t) => packTagKey(t) === tag)) && asked.every((f) => !namedFor(p, f).length || namedFor(p, f).includes(choice[f])))
    .map((pack) => ({ pack, named: asked.filter((f) => namedFor(pack, f).length).length }));
  return {
    matches: fit.filter((x) => x.named === asked.length).map((x) => x.pack),
    open: fit.filter((x) => x.named < asked.length).sort((a, b) => b.named - a.named).map((x) => x.pack),
  };
}
