"use client";
// Browsing Starter Kits (spec 0140; GLOSSARY: Starter Kit, Favourite Starter Kit, Contains, Works With, Unclassified):
// the filter column with its counts, the result count and sort, and what every card says about its kit. The rules are
// the pure ones of the core (kit-browse.ts); nothing here decides who may see a kit, only which of the listed ones show.
import { useId, useState } from "react";
import { Heart, SlidersHorizontal, Star, X } from "lucide-react";
import { BUSINESS_FUNCTION_LABELS } from "@ziffr/pack/business-functions";
import { CONTAINS_LABELS } from "@ziffr/pack/classify";
import { CLASSIFYING_LABELS } from "@ziffr/pack/audience";
import { filterKits, kitGroups, sortsFor, UNCLASSIFIED, type BrowseKit, type KitFilter, type KitGroup, type KitSort } from "@ziffr/core/kit-browse";
import { INDUSTRY_LABEL, SEGMENT_LABEL } from "@ziffr/core/workspace-profile";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

const TITLES: Record<KitGroup, string> = {
  createdBy: "Created by", functions: CLASSIFYING_LABELS.functions, contains: "Contains", worksWith: "Works with", price: "Price",
  industries: CLASSIFYING_LABELS.industries, employeeBands: CLASSIFYING_LABELS.employeeBands, segments: CLASSIFYING_LABELS.segments,
};
// The order of the Marketplace's filter column.
const ORDERED: KitGroup[] = ["functions", "worksWith", "createdBy", "price", "contains", "industries", "employeeBands", "segments"];
const AUTHORS: Record<string, string> = { ziffr: "From Ziffr", partner: "Partner", community: "Community" };

/** What a filter value is called on screen. */
export function valueLabel(group: KitGroup, value: string): string {
  if (value === UNCLASSIFIED) return "Unclassified";
  if (group === "createdBy") return AUTHORS[value] ?? value;
  if (group === "price") return value === "paid" ? "Paid" : "Free";
  if (group === "contains") return CONTAINS_LABELS[value as keyof typeof CONTAINS_LABELS] ?? value;
  if (group === "functions") return BUSINESS_FUNCTION_LABELS[value as keyof typeof BUSINESS_FUNCTION_LABELS] ?? value;
  if (group === "industries") return INDUSTRY_LABEL[value as keyof typeof INDUSTRY_LABEL] ?? value;
  if (group === "segments") return SEGMENT_LABEL[value as keyof typeof SEGMENT_LABEL] ?? value;
  if (group === "employeeBands") return `${value.replace("-", " to ")} people`;
  return value;
}

/** What is ticked and how the list is sorted, shared by the tabs. */
export type Browsing = { filter: KitFilter; setFilter: (f: KitFilter) => void; sort: KitSort; setSort: (s: KitSort) => void };

/** How many ticks there are. */
const ticks = (filter: KitFilter) => Object.values(filter).reduce((n, v) => n + (v?.length ?? 0), 0);

function Column({ kits, filter, setFilter }: { kits: readonly BrowseKit[]; filter: KitFilter; setFilter: (f: KitFilter) => void }) {
  const [open, setOpen] = useState<readonly KitGroup[]>([]);
  const toggle = (group: KitGroup, value: string) => {
    const had = filter[group] ?? [];
    setFilter({ ...filter, [group]: had.includes(value) ? had.filter((v) => v !== value) : [...had, value] });
  };
  return (
    <>
      {kitGroups(kits, filter).filter((g) => g.options.length).sort((a, b) => ORDERED.indexOf(a.group) - ORDERED.indexOf(b.group)).map(({ group, options, more }) => {
        const all = open.includes(group);
        return (
          <fieldset key={group} className="min-w-0">
            <legend className="mb-1 text-sm font-semibold">{TITLES[group]}</legend>
            {options.filter((o) => all || !o.more).map((o) => (
              <label key={o.value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm lg:min-h-8 pointer-coarse:min-h-11">
                <Checkbox checked={filter[group]?.includes(o.value) ?? false} onCheckedChange={() => toggle(group, o.value)} />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{valueLabel(group, o.value)}</span>
                <span className="fig text-muted-foreground">{o.count}</span>
              </label>
            ))}
            {more > 0 && (
              <Button type="button" variant="link" className="h-11 px-0 lg:h-8 pointer-coarse:h-11" aria-expanded={all} onClick={() => setOpen(all ? open.filter((g) => g !== group) : [...open, group])}>
                {all ? "Fewer" : `More (${more})`}<span className="sr-only">: {TITLES[group]}</span>
              </Button>
            )}
          </fieldset>
        );
      })}
    </>
  );
}

const SORTS: Record<KitSort, string> = { suggested: "Suggested", az: "A to Z", newest: "Newest", favourites: "Most favourited", installs: "Most downloaded", rating: "Best rated" };

/** The page's frame for a list of kits: the filter column (behind "Filter (n)" on a small screen), the result count,
 * the sort and the list. `kits` are all kits of the tab, before the ticks. */
export function KitLayout({ kits, browsing, above, shown, children }: { kits: readonly BrowseKit[]; browsing: Browsing; /** Search and notes, over the list. */ above?: React.ReactNode; /** How many kits are listed; left out while that is not known. */ shown?: number; children: React.ReactNode }) {
  const { filter, setFilter, sort, setSort } = browsing;
  const [open, setOpen] = useState(false);
  const n = ticks(filter);
  const column = useId();
  const count = shown ?? filterKits(kits, filter).length;
  // A count this tab's kits do not have cannot order them.
  const sorts = sortsFor(kits);
  return (
    <div className="space-y-4">
      {above}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" className="h-11 lg:hidden" aria-expanded={open} aria-controls={open ? column : undefined} onClick={() => setOpen((v) => !v)}>
          <SlidersHorizontal aria-hidden /> Filter{n ? ` (${n})` : ""}
        </Button>
        <p role="status" className="grow whitespace-nowrap text-base font-semibold">{count} {count === 1 ? "Starter Kit" : "Starter Kits"}</p>
        {n > 0 && <Button type="button" variant="ghost" className="h-11 lg:h-9 pointer-coarse:h-11" onClick={() => setFilter({})}>Clear filters</Button>}
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground max-[420px]:sr-only">Sort</span>
          <NativeSelect value={sorts.includes(sort) ? sort : "suggested"} onChange={(e) => setSort(e.target.value as KitSort)} className="[&>select]:h-11 lg:[&>select]:h-9 pointer-coarse:[&>select]:h-11 pointer-coarse:[&>select]:text-base">
            {sorts.map((value) => <option key={value} value={value}>{SORTS[value]}</option>)}
          </NativeSelect>
        </label>
      </div>
      {n > 0 && (
        <ul aria-label="Chosen filters" className="flex flex-wrap gap-2">
          {ORDERED.flatMap((group) => (filter[group] ?? []).map((value) => (
            <li key={`${group}:${value}`} className="min-w-0">
              <Button type="button" variant="outline" className="h-auto min-h-11 max-w-full rounded-full whitespace-normal [overflow-wrap:anywhere] lg:min-h-9 pointer-coarse:min-h-11" onClick={() => setFilter({ ...filter, [group]: filter[group]!.filter((v) => v !== value) })}>
                {valueLabel(group, value)} <X aria-hidden /><span className="sr-only">: remove this filter</span>
              </Button>
            </li>
          )))}
        </ul>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[13.75rem_minmax(0,1fr)] lg:gap-x-8">
        <div id={column} aria-label="Filter" role="group" className={cn("stock space-y-4 rounded-[var(--radius-card)] p-4", !open && "max-lg:hidden")}>
          <Column kits={kits} filter={filter} setFilter={setFilter} />
        </div>
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
    </div>
  );
}

/** The heart of a card: the viewer's own Favourite. It lies over the card's one button. */
export function FavouriteHeart({ name, on, onToggle }: { name: string; on: boolean; onToggle: () => void }) {
  return (
    <Button type="button" variant="ghost" size="icon" className="relative z-20 size-11 shrink-0" aria-pressed={on} aria-label={`Favourite: ${name}`} onClick={onToggle}>
      <Heart aria-hidden className={cn("size-4.5", on ? "fill-primary text-primary" : "text-muted-foreground")} />
    </Button>
  );
}

const plural = (n: number, word: string) => `${n.toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;
const Stars = ({ filled }: { filled?: boolean }) => <span className="flex w-max">{[0, 1, 2, 3, 4].map((i) => <Star key={i} className={cn("size-3.5 shrink-0", filled ? "fill-primary text-primary" : "text-muted-foreground")} />)}</span>;

/** A kit's rating, installs and Favourites as the Marketplace counts them (spec 0141): stars only with a rating, “No
 * ratings yet” without one, and nothing at all from a Marketplace that says nothing of them. */
export function KitCounts({ kit }: { kit: Pick<BrowseKit, "installs" | "favourites" | "ratingCount" | "ratingAverage"> }) {
  const { installs, favourites, ratingCount, ratingAverage } = kit;
  if (installs === undefined && favourites === undefined && ratingCount === undefined) return null;
  const rated = Boolean(ratingCount && ratingAverage);
  return (
    <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
      {rated ? (
        <span className="flex items-center gap-1">
          <span aria-hidden className="relative inline-block">
            <Stars />
            <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(Math.min(5, ratingAverage!) / 5) * 100}%` }}><Stars filled /></span>
          </span>
          <span className="sr-only">Rated </span><span className="fig text-foreground">{ratingAverage!.toFixed(1)}</span><span className="sr-only"> of 5 from</span>
          <span><span aria-hidden>(</span>{plural(ratingCount!, "rating")}<span aria-hidden>)</span></span>
        </span>
      ) : ratingCount !== undefined && <span>No ratings yet</span>}
      {installs !== undefined && <span>{plural(installs, "install")}</span>}
      {favourites !== undefined && <span>{plural(favourites, "favourite")}</span>}
    </p>
  );
}

/** What a kit contains and works with, in words; nothing where neither is known. */
export function KitFacts({ kit }: { kit: Pick<BrowseKit, "contains" | "worksWith"> }) {
  if (!kit.contains.length && !kit.worksWith.length) return null;
  return (
    <div className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {kit.contains.length > 0 && <p><span className="font-medium">Contains:</span> {kit.contains.map((v) => valueLabel("contains", v)).join(", ")}</p>}
      {kit.worksWith.length > 0 && <p><span className="font-medium">Works with:</span> {kit.worksWith.join(", ")}</p>}
    </div>
  );
}
