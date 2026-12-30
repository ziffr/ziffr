"use client";
// Browsing Starter Kits (spec 0140; GLOSSARY: Starter Kit, Favourite Starter Kit, Contains, Works With, Unclassified):
// the filter column with its counts, the result count and sort, and what every card says about its kit. The rules are
// the pure ones of the core (kit-browse.ts); nothing here decides who may see a kit, only which of the listed ones show.
import { createContext, useContext, useId, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Heart, Search, SlidersHorizontal, Star, X } from "lucide-react";
import { InSidebar, KitPane, useKitPlace } from "@/components/kit-sidebar";
import { Input } from "@/components/ui/input";
import { BUSINESS_FUNCTION_LABELS } from "@ziffr/pack/business-functions";
import { CONTAINS_LABELS } from "@ziffr/pack/classify";
import { CLASSIFYING_LABELS, type ClassifyingPart } from "@ziffr/pack/audience";
import { filterKits, KIT_GROUPS, kitGroups, sortsFor, UNCLASSIFIED, type BrowseKit, type KitFilter, type KitGroup, type KitSort } from "@ziffr/core/kit-browse";
import { INDUSTRY_LABEL, SEGMENT_LABEL } from "@ziffr/core/workspace-profile";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

const TITLES: Record<KitGroup, string> = {
  createdBy: "Created by", functions: CLASSIFYING_LABELS.functions, contains: "Contains", worksWith: "Works with", price: "Price",
  industries: CLASSIFYING_LABELS.industries,
};
const AUTHORS: Record<string, string> = { ziffr: "From Ziffr", partner: "Partner", community: "Community" };

/** What a filter value is called on screen; also the values of every classifying question of the publish step. */
export function valueLabel(group: KitGroup | ClassifyingPart, value: string): string {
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
export type Browsing = { filter: KitFilter; setFilter: (f: KitFilter) => void; sort: KitSort; setSort: (s: KitSort) => void; /** The words searched, where the views share them. */ q?: string; setQ?: (q: string) => void };

/** The places of the page's header that the list on screen fills: the kit count and the sort. */
export const KitHead = createContext<{ count: HTMLElement | null; sort: HTMLElement | null } | null>(null);

/** Whether the words name the kit or a system it works with; for the lists the Marketplace is not asked about. */
export function matchesWords(kit: { name: string; worksWith?: readonly string[] }, words: string): boolean {
  const w = words.trim().toLowerCase();
  return !w || [kit.name, ...(kit.worksWith ?? [])].some((v) => v.toLowerCase().includes(w));
}

/** The search field, "Kit or system": in the sidebar, and over the list where there is no sidebar. */
export function KitSearch({ value, onChange, onSubmit, after }: { value: string; onChange: (q: string) => void; onSubmit?: () => void; /** Beside the field, such as Clear. */ after?: React.ReactNode }) {
  const inSidebar = useKitPlace("search") !== null;
  const form = (side: boolean) => (
    <form role="search" className={cn("flex flex-wrap gap-2", !side && inSidebar && "md:hidden")} onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}>
      <div className={cn("relative min-w-0 flex-1 basis-40", !side && "sm:max-w-md")}>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label="Search Starter Kits" placeholder="Kit or system" value={value} maxLength={100} onChange={(e) => onChange(e.target.value)} className={cn("h-11 pr-9 md:h-9 pointer-coarse:h-11 pointer-coarse:text-base [&::-webkit-search-cancel-button]:hidden", side && "border-sidebar-border bg-sidebar-accent text-sidebar-foreground dark:bg-sidebar-accent")} />
      </div>
      {after}
    </form>
  );
  return <>{form(false)}<InSidebar place="search">{form(true)}</InSidebar></>;
}

/** How many ticks there are. */
const ticks = (filter: KitFilter) => Object.values(filter).reduce((n, v) => n + (v?.length ?? 0), 0);

/** The groups that start open in the sidebar, as on the Marketplace. */
const OPEN: readonly KitGroup[] = ["functions", "worksWith"];

/** The filter groups and their counts. `side` is the sidebar's form: every group folds. */
function Column({ kits, filter, setFilter, side = false }: { kits: readonly BrowseKit[]; filter: KitFilter; setFilter: (f: KitFilter) => void; side?: boolean }) {
  const [open, setOpen] = useState<readonly KitGroup[]>([]);
  const [folds, setFolds] = useState<Partial<Record<KitGroup, boolean>>>({});
  const toggle = (group: KitGroup, value: string) => {
    const had = filter[group] ?? [];
    setFilter({ ...filter, [group]: had.includes(value) ? had.filter((v) => v !== value) : [...had, value] });
  };
  return (
    <>
      {kitGroups(kits, filter).filter((g) => g.options.length).map(({ group, options, more }) => {
        const all = open.includes(group);
        const unfolded = !side || (folds[group] ?? (OPEN.includes(group) || Boolean(filter[group]?.length)));
        return (
          <fieldset key={group} className="min-w-0">
            {side ? (
              <legend className="w-full">
                <Button type="button" variant="ghost" aria-expanded={unfolded} onClick={() => setFolds({ ...folds, [group]: !unfolded })} className="h-auto min-h-9 w-full justify-between px-2 text-[13px] font-medium hover:bg-sidebar-accent hover:text-sidebar-foreground aria-expanded:bg-transparent aria-expanded:text-sidebar-foreground dark:hover:bg-sidebar-accent pointer-coarse:h-auto pointer-coarse:min-h-11">
                  {TITLES[group]}<ChevronRight aria-hidden className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", unfolded && "rotate-90")} />
                </Button>
              </legend>
            ) : <legend className="mb-1 text-sm font-semibold">{TITLES[group]}</legend>}
            {unfolded && (
              <div className={cn(side && "ml-3.5 border-l border-sidebar-border pr-2 pl-2")}>
                {options.filter((o) => all || !o.more).map((o) => (
                  <label key={o.value} className={cn("flex min-h-11 cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11", side ? "md:min-h-8 md:text-[13px]" : "lg:min-h-8")}>
                    <Checkbox className={cn(side && "border-sidebar-foreground/40 data-checked:border-sidebar-foreground data-checked:bg-sidebar-foreground data-checked:text-sidebar dark:data-checked:bg-sidebar-foreground")} checked={filter[group]?.includes(o.value) ?? false} onCheckedChange={() => toggle(group, o.value)} />
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{valueLabel(group, o.value)}</span>
                    <span className="fig text-muted-foreground">{o.count}</span>
                  </label>
                ))}
                {more > 0 && (
                  <Button type="button" variant="link" className={cn("h-11 px-0 pointer-coarse:h-11", side ? "text-[13px] text-muted-foreground md:h-8" : "lg:h-8")} aria-expanded={all} onClick={() => setOpen(all ? open.filter((g) => g !== group) : [...open, group])}>
                    {all ? "Fewer" : `More (${more})`}<span className="sr-only">: {TITLES[group]}</span>
                  </Button>
                )}
              </div>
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
  const inSidebar = useKitPlace("filters") !== null;
  const head = useContext(KitHead);
  const active = useContext(KitPane);
  const sorting = (
    <label className="flex items-center gap-2 text-sm">
      <span className="whitespace-nowrap text-muted-foreground">Sort by</span>
      <NativeSelect value={sorts.includes(sort) ? sort : "suggested"} onChange={(e) => setSort(e.target.value as KitSort)} className={cn("[&>select]:h-11 lg:[&>select]:h-9 pointer-coarse:[&>select]:h-11 pointer-coarse:[&>select]:text-base", head && "sm:min-w-48")}>
        {sorts.map((value) => <option key={value} value={value}>{SORTS[value]}</option>)}
      </NativeSelect>
    </label>
  );
  return (
    <div className="space-y-4">
      {head && active && head.count && createPortal(<> {count} {count === 1 ? "kit" : "kits"}.</>, head.count)}
      {head && active && head.sort && createPortal(sorting, head.sort)}
      {above}
      <div className={cn("flex flex-wrap items-center gap-2", head && !n && (inSidebar ? "md:hidden" : "lg:hidden"))}>
        <Button type="button" variant="outline" className={cn("h-11", inSidebar ? "md:hidden" : "lg:hidden")} aria-expanded={open} aria-controls={open ? column : undefined} onClick={() => setOpen((v) => !v)}>
          <SlidersHorizontal aria-hidden /> Filter{n ? ` (${n})` : ""}
        </Button>
        {!head && <p role="status" className="grow whitespace-nowrap text-base font-semibold">{count} {count === 1 ? "Starter Kit" : "Starter Kits"}</p>}
        {n > 0 && <Button type="button" variant="ghost" className="h-11 lg:h-9 pointer-coarse:h-11" onClick={() => setFilter({})}>Clear filters</Button>}
        {!head && sorting}
      </div>
      {n > 0 && (
        <ul aria-label="Chosen filters" className="flex flex-wrap gap-2">
          {KIT_GROUPS.flatMap((group) => (filter[group] ?? []).map((value) => (
            <li key={`${group}:${value}`} className="min-w-0">
              <Button type="button" variant="outline" className="h-auto min-h-11 max-w-full rounded-full whitespace-normal [overflow-wrap:anywhere] lg:min-h-9 pointer-coarse:min-h-11" onClick={() => setFilter({ ...filter, [group]: filter[group]!.filter((v) => v !== value) })}>
                {valueLabel(group, value)} <X aria-hidden /><span className="sr-only">: remove this filter</span>
              </Button>
            </li>
          )))}
        </ul>
      )}
      <div className={cn("grid items-start gap-4", !inSidebar && "lg:grid-cols-[13.75rem_minmax(0,1fr)] lg:gap-x-8")}>
        <div id={column} aria-label="Filter" role="group" className={cn("stock space-y-4 rounded-[var(--radius-card)] p-4", !open && (inSidebar ? "hidden" : "max-lg:hidden"), inSidebar && "md:hidden")}>
          <Column kits={kits} filter={filter} setFilter={setFilter} />
        </div>
        <InSidebar place="filters">
          <div role="group" aria-label="Filter" className="space-y-1">
            <p aria-hidden className="px-2 pt-1 text-[11px] font-semibold tracking-widest text-muted-foreground uppercase">Filter</p>
            <Column kits={kits} filter={filter} setFilter={setFilter} side />
          </div>
        </InSidebar>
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
