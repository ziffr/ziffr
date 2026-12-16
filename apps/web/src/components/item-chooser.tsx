"use client";
// The chooser of the Workspace Export and the import (GLOSSARY: Workspace Export, Import): every item by name with a checkbox, sections
// that fold with "n of m chosen", select all / none, search, a Tag per Metric group, and "needed by" locking: a Metric that a ticked
// dashboard, deck or Workflow uses stays ticked while that one is. The export and the import choose the same way, so it is one component.
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { agoText, periodText } from "@/lib/export-list";

/** One item to tick. A Metric has `group` (its first Tag) and figures; a dashboard, deck or Workflow lists the Metrics it `uses`. */
export type ChooserItem = { kind: string; id: number; name: string; group?: string | null; uses?: number[]; values?: number; lastPeriod?: string | null; lastLoadedAt?: string | null; note?: string };
/** A section of the list: which kind it holds, its title and whether it starts open. */
export type ChooserSection = { kind: string; title: string; one: string; open?: boolean };

/** The key an item has in the set of ticked items. */
export const itemKey = (i: { kind: string; id: number }) => `${i.kind}:${i.id}`;
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
// A Tag's list with more rows than this starts folded; a long list shows this many rows at a time.
const FOLD_OVER = 8;
const PAGE = 50;
type Filter = "all" | "data" | "none";
const hasData = (i: ChooserItem) => (i.values ?? 0) > 0;

/** The Metrics that the ticked items of the `bringers` kinds use, by id. */
function neededMetrics(items: ChooserItem[], chosen: Set<string>, bringers: string[]) {
  const m = new Map<number, string[]>();
  for (const i of items) if (bringers.includes(i.kind) && chosen.has(itemKey(i))) for (const id of i.uses ?? []) (m.get(id) ?? m.set(id, []).get(id)!).push(i.name);
  return m;
}
/** Ticks or unticks one item: ticking a dashboard (deck, Workflow) ticks its Metrics, and a Metric that a ticked one needs cannot be unticked. */
export function tickItem(prev: Set<string>, items: ChooserItem[], bringers: string[], it: ChooserItem, on: boolean): Set<string> {
  const next = new Set(prev);
  if (on) {
    next.add(itemKey(it));
    for (const id of it.uses ?? []) next.add(`metric:${id}`);
  } else if (!(it.kind === "metric" && neededMetrics(items, prev, bringers).has(it.id))) next.delete(itemKey(it));
  return next;
}
/** Ticks or unticks many at once, with the same rule for the Metrics that are needed. */
export function tickMany(prev: Set<string>, items: ChooserItem[], bringers: string[], list: ChooserItem[], on: boolean): Set<string> {
  const next = new Set(prev);
  if (on) for (const it of list) { next.add(itemKey(it)); for (const id of it.uses ?? []) next.add(`metric:${id}`); }
  else {
    for (const it of list) if (it.kind !== "metric") next.delete(itemKey(it));
    // The dashboards, decks and Workflows first, so the Metrics they needed are free again.
    const needed = neededMetrics(items, next, bringers);
    for (const it of list) if (it.kind === "metric" && !needed.has(it.id)) next.delete(itemKey(it));
  }
  return next;
}

/** The list of everything there is to choose, with its buttons and search; what is ticked is held by the caller. */
export function ItemChooser({ items, sections, chosen, onChange, bringers, searchHint }: { items: ChooserItem[]; sections: ChooserSection[]; chosen: Set<string>; onChange: (next: Set<string>) => void; bringers: string[]; searchHint: string }) {
  const KINDS = sections;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(sections.map((s) => [s.kind, s.open ?? false])));
  const [filter, setFilter] = useState<Filter>("all");
  const [groupOpen, setGroupOpen] = useState<Record<string, boolean>>({});
  const [limit, setLimit] = useState(PAGE);
  // The time is read in the browser, after the page is shown, so the server's clock never decides what "3 days ago" says.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  const neededBy = neededMetrics(items, chosen, bringers);
  const tick = (it: ChooserItem, on: boolean) => onChange(tickItem(chosen, items, bringers, it, on));
  const setMany = (list: ChooserItem[], on: boolean) => onChange(tickMany(chosen, items, bringers, list, on));
  const text = query.trim().toLowerCase();
  const key = itemKey;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Button type="button" variant="outline" size="sm" className="min-h-11 text-sm md:min-h-8" onClick={() => setMany(items, true)}>Select all</Button>
        <Button type="button" variant="outline" size="sm" className="min-h-11 text-sm md:min-h-8" onClick={() => setMany(items, false)}>Select none</Button>
        <Input type="search" aria-label="Find by name" placeholder={searchHint} value={query} onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }} className="min-h-11 min-w-48 flex-1 text-base md:min-h-8 md:text-sm" />
      </div>
      <div className="divide-y divide-border rounded text-sm-[var(--radius-card)] border border-border bg-card">
              {KINDS.map(({ kind, title }) => {
                const list = items.filter((i) => i.kind === kind);
                // The chips only narrow what is listed; what is ticked never changes with them.
                const shown = list.filter((i) => (!text || i.name.toLowerCase().includes(text)) && (kind !== "metric" || filter === "all" || (filter === "data") === hasData(i)));
                if (!list.length || (text && !shown.length)) return null;
                const n = list.filter((i) => chosen.has(key(i))).length;
                const groups = kind === "metric" ? [...new Set(shown.map((i) => i.group ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b))) : [""];
                return (
                  <details key={kind} open={open[kind] || Boolean(text)} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (!text) setOpen((p) => (p[kind] === o ? p : { ...p, [kind]: o })); }} className="group/sec">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 [&::-webkit-details-marker]:hidden">
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open/sec:rotate-90" />
                      <h2 className="text-sm font-semibold">{title}</h2>
                      <span className="ml-auto whitespace-nowrap text-muted-foreground tabular-nums">{n.toLocaleString("en")} of {list.length.toLocaleString("en")} chosen</span>
                    </summary>
                    <div className="flex gap-1 px-2 pb-1">
                      <Button type="button" variant="ghost" size="sm" className="min-h-11 text-sm md:min-h-8" onClick={() => setMany(shown, true)}>All {title.toLowerCase()}</Button>
                      <Button type="button" variant="ghost" size="sm" className="min-h-11 text-sm md:min-h-8" onClick={() => setMany(shown, false)}>None</Button>
                    </div>
                    {kind === "metric" && (
                      <div role="group" aria-label="Show Metrics" className="flex flex-wrap gap-2 px-4 pb-2">
                        {([["all", "All", list.length], ["data", "With data", list.filter(hasData).length], ["none", "No data yet", list.filter((i) => !hasData(i)).length]] as const).map(([f, label, count]) => (
                          <Button key={f} type="button" variant={filter === f ? "default" : "outline"} aria-pressed={filter === f} onClick={() => { setFilter(f); setLimit(PAGE); }} size="sm" className="min-h-11 gap-1 rounded-full px-3 text-xs md:min-h-7">{label}<span className="tabular-nums opacity-70">{count.toLocaleString("en")}</span></Button>
                        ))}
                      </div>
                    )}
                    {kind === "metric" && !shown.length && <p className="px-4 pb-4 text-muted-foreground">No Metric matches.</p>}
                    {kind === "metric" && shown.length > 0 && <div aria-hidden className="hidden grid-cols-[1rem_minmax(0,1fr)_4.5rem_6rem_9rem] gap-3 border-y border-border bg-muted/40 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid"><span /><span>Name</span><span className="text-right">Values</span><span>Newest</span><span>Loaded</span></div>}
                    {groups.map((g) => {
                      const inGroup = kind === "metric" ? shown.filter((i) => (i.group ?? "") === g) : shown;
                      const ofGroup = kind === "metric" ? list.filter((i) => (i.group ?? "") === g) : list;
                      // Rows already used by the groups before this one, so a long list shows PAGE rows in all, not PAGE of each Tag.
                      const before = kind === "metric" ? groups.slice(0, groups.indexOf(g)).reduce((sum, h) => sum + shown.filter((i) => (i.group ?? "") === h).length, 0) : 0;
                      const rows = kind === "metric" ? inGroup.slice(0, Math.max(0, limit - before)) : inGroup;
                      const ticked = ofGroup.filter((i) => chosen.has(key(i))).length;
                      const row = (i: ChooserItem) => {
                        const by = i.kind === "metric" ? neededBy.get(i.id) : undefined;
                        const loaded = now === null ? null : agoText(i.lastLoadedAt, now);
                        const newest = periodText(i.lastPeriod);
                        return (
                          <label key={key(i)} className="grid min-h-11 cursor-pointer grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-3 px-4 py-2 hover:bg-muted/50 md:min-h-10 md:items-center md:py-1.5 md:data-[metric=true]:grid-cols-[1rem_minmax(0,1fr)_4.5rem_6rem_9rem]" data-metric={i.kind === "metric"}>
                            <NativeCheckbox checked={chosen.has(key(i))} disabled={Boolean(by)} onChange={(e) => tick(i, e.target.checked)} className="mt-0.5 size-4 md:mt-0" />
                            <span className="min-w-0">
                              <span className="[overflow-wrap:anywhere] font-medium">{i.name}</span>
                              {by && <span className="ml-2 text-sm font-medium text-good">needed by {by.slice(0, 2).join(", ")}{by.length > 2 ? ` and ${by.length - 2} more` : ""}</span>}
                              {bringers.includes(i.kind) && <span className="block text-sm text-muted-foreground">{(i.uses?.length ?? 0) === 1 ? "1 Metric comes" : `${i.uses?.length ?? 0} Metrics come`} with it</span>}
                              {i.note && <span className="block text-sm text-muted-foreground">{i.note}</span>}
                              {i.kind === "metric" && (hasData(i)
                                ? <span className="block text-xs text-muted-foreground md:hidden">{plural(i.values ?? 0, "value", "values")}{newest ? ` · last ${newest}` : ""}{loaded ? ` · loaded ${loaded}` : ""}</span>
                                : <span className="block md:hidden"><Badge variant="secondary">No data yet</Badge></span>)}
                            </span>
                            {i.kind === "metric" && (hasData(i)
                              ? <>
                                <span className="hidden text-right tabular-nums md:block">{(i.values ?? 0).toLocaleString("en")}</span>
                                <span className="hidden tabular-nums text-muted-foreground md:block">{newest ?? ""}</span>
                                <span className="hidden truncate text-muted-foreground md:block" title={i.lastLoadedAt ?? undefined}>{loaded ?? ""}</span>
                              </>
                              : <span className="hidden md:col-span-3 md:block"><Badge variant="secondary">No data yet</Badge></span>)}
                          </label>
                        );
                      };
                      if (kind !== "metric") return <div key={g}>{rows.map(row)}</div>;
                      if (!rows.length) return null;
                      const isOpen = groupOpen[g] ?? ofGroup.length <= FOLD_OVER;
                      return (
                        <details key={g} open={isOpen || Boolean(text)} onToggle={(e) => { const o = (e.currentTarget as HTMLDetailsElement).open; if (!text) setGroupOpen((p) => (p[g] ?? ofGroup.length <= FOLD_OVER) === o ? p : { ...p, [g]: o }); }} className="group/tag border-t border-border first:border-t-0">
                          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-1 [&::-webkit-details-marker]:hidden">
                            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open/tag:rotate-90" />
                            <h3 className="min-w-0 flex-1 truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g || "Without a Tag"}</h3>
                            <span className="whitespace-nowrap text-sm text-muted-foreground tabular-nums">{ticked.toLocaleString("en")} of {ofGroup.length.toLocaleString("en")} chosen</span>
                          </summary>
                          {rows.map(row)}
                        </details>
                      );
                    })}
                    {kind === "metric" && shown.length > limit && (
                      <div className="flex items-center gap-3 border-t border-border px-4 py-2">
                        <Button type="button" variant="outline" size="sm" className="min-h-11 text-sm md:min-h-8" onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, shown.length - limit)} more</Button>
                        <span className="text-sm text-muted-foreground tabular-nums">{limit.toLocaleString("en")} of {shown.length.toLocaleString("en")} shown</span>
                      </div>
                    )}
                  </details>
                );
              })}
      </div>
    </>
  );
}
