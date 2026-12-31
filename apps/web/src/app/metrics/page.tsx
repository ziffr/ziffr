import { ratingValueWords } from "@/lib/rating-words";
import Link from "next/link";
import { LinkPressed } from "@/components/link-pressed";
import { Suspense } from "react";
import { FromAPack } from "@/components/from-a-pack";
import { Check, CircleDot, FileUp, Network, Search, Sigma, X } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ButtonGroup, buttonGroupItem } from "@/components/ui/button-group";
import { CardBody, CardCell, CardHeader, CardRow, CardTable } from "@/components/ui/card-table";
import { TableCaption, TableHead, TableRow } from "@/components/ui/table";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { listOfferedForPicker } from "@ziffr/core/offered-picker";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { ListPage } from "@/components/page-templates";
import { Person } from "@/components/avatar";
import { Sparkline } from "@/views/sparkline";
import { provisionalFor } from "@ziffr/core/access";
import { ProvisionalValue } from "@/views/provisional-note";
import { getAllSeries, getNumberStyle, getProfileMap, getSeriesValues, getToday, getYearStart } from "@/lib/data";
import { visibleMetricIds } from "@/lib/access";
import { currentActor, viewerId } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { can } from "@ziffr/core/actor";
import { mayUseMetricFile } from "@ziffr/core/metrics-from-file-may";
import { hasItemsToOpen, mayUseHierarchies } from "@ziffr/ee-hierarchies";
import { formatValue, health, viaWords } from "@ziffr/core/format";
import { targetInEffect } from "@ziffr/core/target-in-effect";
import { Change, COLOUR_LEGEND, TargetChip } from "@/components/target-chip";
import { PERIOD_LABEL, periodLabel } from "@ziffr/core/periods";
import { isHidden, listable } from "@ziffr/core/hidden-metrics";
import { mayHideMetric } from "@ziffr/core/hidden-metrics-may";
import { inUse, isArchived } from "@ziffr/core/metric-row";
import { noValuesWords } from "@ziffr/core/total-rules";
import { cn } from "@/lib/utils";
import { MetricExportBar, MetricTick, SelectAllMetrics } from "@/components/metric-export-bar";
import { MetricChanges } from "@/components/metric-changes";
import { METRIC_BULK_MAX } from "@ziffr/core/metric-bulk";
import { EXPORT_METRICS } from "@ziffr/core/metric-values-export";
import { SPREADSHEET_METRICS, spreadsheetLinksOn } from "@ziffr/core/spreadsheet-links";
import { QuickLookButton } from "@/components/metric-quick-look";
import { TagChips } from "@/components/tag-chips";
import { metricIdsWithTags, ordinaryTagSight } from "@ziffr/core/tag-sight";
import { MetricSortSelect } from "@/components/metric-sort-select";
import { DEFAULT_SORT, reverseFromParam, sortFromParam, sortRows, SORTS, type SortKey } from "@/lib/metric-sort";
import { FilterMenu, FiltersSheet, Hint } from "@/components/metric-list-controls";
import { kindFromParam, listPage, MADE_HERE, metricMatchesSearch, offeredChoices, originFromParam, RECENCY_LABEL, recencyFromParam, recencyMatches, SEARCH_MAX, searchFromParam, tagFilterHref, tagsFromParam, type MetricKind, type MoreFilters, type Recency } from "@/lib/tag-filter";
import { metricOrigins } from "@ziffr/core/metric-origins";
import { unreachableSources } from "@ziffr/core/what-works-here";
import { metricListMarksOnce } from "@/lib/request-reads";
import { asksYouWords, waitingForWords, yourValueWords } from "@ziffr/core/metric-list-words";
import type { MetricListMark } from "@ziffr/core/metric-list-marks";
import { AnonymousStandingCards } from "./anonymous-standing-card";
import { Input } from "@/components/ui/input";
import { PhoneAwareLink } from "@/components/phone-menu";

// What the chip says: "Late" for a value past its Due Date, "Due today", else "Due 4 Dec".

// A filter chip of the row above the list: 44 px tall to tap on a phone, small beside a pointer.
const chip = (on: boolean) => cn("inline-flex max-w-full items-center justify-center gap-1 rounded-full border px-2.5 py-0.5 text-xs no-underline [overflow-wrap:anywhere] max-md:min-h-11 max-md:min-w-11 max-md:px-3.5 max-md:text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11", on ? "stock border-[var(--foreground)] font-medium" : "border-border text-muted-foreground hover:bg-muted");

// One filter above the list: its word and its choices, each a link to the list with that choice made or taken back.
// A column head that sorts: a link to the address with this order; the arrow marks the current one.
function SortHead({ href, on, reverse, right, children }: { href: string; on: boolean; reverse: boolean; right?: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-1 no-underline hover:underline max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11", right && "justify-end")}>
      {children}
      {on && <span aria-hidden>{reverse ? "↑" : "↓"}</span>}
    </Link>
  );
}

/** One filter as a label column and, beside it, its choices; `n` is left out for a choice that has no count (the sort orders). */
function FilterRow({ label, name = label, choices }: { label: string; name?: string; choices: { key: string; label: string; n?: number; on: boolean; href: string }[] }) {
  if (!choices.length) return null;
  return (
    <nav aria-label={name} className="grid min-w-0 max-w-full grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-x-2">
      <span className="flex items-center text-xs text-muted-foreground max-md:min-h-11">{label}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {choices.map((c) => (
          <Link key={c.key} href={c.href} aria-current={c.on ? "true" : undefined} className={cn(chip(c.on), c.n === 0 && !c.on && "opacity-60")}>
            {c.label}{c.n !== undefined && <> <span className="fig">{c.n}</span></>}
          </Link>
        ))}
      </div>
    </nav>
  );
}

/** The way to Paste values from the empty list, for who may create numbers (spec 0146). */
function AddFromExcel({ creates, demo }: { creates: boolean; demo: boolean }) {
  if (!creates || demo) return null;
  return <PhoneAwareLink href="/paste-values" className={buttonVariants({ variant: "secondary" })}>Add numbers from Excel</PhoneAwareLink>;
}

export default async function MetricsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; show?: string; tag?: string | string[]; origin?: string | string[]; kind?: string | string[]; updated?: string | string[]; sort?: string | string[]; order?: string | string[]; hidden?: string; page?: string | string[] }> }) {
  const sp = await searchParams;
  const showHidden = sp.hidden === "1";
  // The Tag filter (GLOSSARY: Tag): Metrics that carry all the picked Tags; the Tags offered and their counts are only those of
  // Metrics this person may see, so a word never shows what is out of their sight. A word that is none of them matches nothing.
  const picked = tagsFromParam(sp.tag);
  // The reads below do not depend on each other, so they run together. The list shows the latest value, the change and a trend
  // line of 30 periods: only those are read. One read gives the Due or Late chip and the open actions of every row (core:
  // metricListMarks); only what the person may see.
  const [{ metrics: all, series, targets: aimed }, people, viewer, yearStart, numberStyle, actor, demo, today] = await Promise.all([getAllSeries({ points: 30 }), getProfileMap(), viewerId(), getYearStart(), getNumberStyle(), currentActor(), isDemo(), getToday()]);
  // The Due and Late chips and the open-actions counts stream in behind the list (the list paints first); one failed read leaves the rows without marks.
  const marks = metricListMarksOnce(actor).catch(() => new Map<number, MetricListMark>());
  // One round for everything that needs only the person or the Metrics already read: they do not wait for each other.
  const [notSetUp, offeredToMe, spreadsheet, sight, origins, tagged, visible, ownItems] = await Promise.all([
    // A row names only the channels that are set up here.
    unreachableSources(actor),
    // Numbers other Workspaces offer this one (spec 0100 ticket 12): the core answers null unless this is a member for themselves, Offers are on and there is a live Offer. The archived view lists only this Workspace's own Metrics.
    demo || sp.show === "archived" ? null : listOfferedForPicker(actor).catch(() => null),
    // Use in a spreadsheet (spec 0092): not in the demo, and not where an Owner switched Spreadsheet Links off.
    demo ? false : spreadsheetLinksOn(actor),
    ordinaryTagSight(actor), metricOrigins(actor), picked.length ? metricIdsWithTags(actor, picked).then((ids) => new Set(ids)) : null, visibleMetricIds(viewer, all),
    // Only offers the link to Hierarchies to someone with access on an item; the pages decide again.
    demo || mayUseHierarchies(actor) ? false : hasItemsToOpen(actor).catch(() => false),
  ]);
  // One source for who may start things: the core's `can`. A Guest sees no button that would be refused.
  const creates = can(actor, "create");
  // Creating many Metrics from a file is for an Owner or Admin; the page and its core decide again (spec 0115). Not offered in the shared demo.
  const fromFile = mayUseMetricFile(actor) && !demo;
  const hierarchies = (mayUseHierarchies(actor) || ownItems) && !demo;
  const seen = all.filter((m) => visible.has(m.id));
  // Archived Metrics (GLOSSARY: Archived Metric) are listed only under their own filter.
  const showArchived = sp.show === "archived";
  // Hidden Metrics (GLOSSARY: Hidden Metric) leave the list; the people who may set the switch find them under "Hidden" below it.
  const archivedCount = listable(seen).filter(isArchived).length;
  const viewAll = showArchived ? seen.filter(isArchived) : inUse(seen);
  const byView = listable(viewAll);
  // The Origin and Kind filters (GLOSSARY: Origin, Derived Metric) narrow what the Tag filter shows. Someone who is told
  // no Origin (a Guest) gets no Origin choice, and an Origin in their address matches nothing.
  const origin = originFromParam(sp.origin);
  const kind = kindFromParam(sp.kind);
  const updated = recencyFromParam(sp.updated);
  const originOf = (id: number) => (origins ? (origins.get(id)?.packId ?? MADE_HERE) : null);
  const kindOf = (m: (typeof byView)[number]): MetricKind => (m.formula || m.total ? "calculated" : "values");
  // The search (`?q=`) narrows what this person already sees: name, description, other names and Tag names; the same list, so nothing more is shown.
  const q = searchFromParam(sp.q);
  const passes = (m: (typeof byView)[number]) => metricMatchesSearch(q, m, [...(sight.namesByMetric.get(m.id) ?? [])]) && (!tagged || tagged.has(m.id)) && (!origin || originOf(m.id) === origin) && (!kind || kindOf(m) === kind) && (!updated || recencyMatches(updated, (series[m.slug] ?? []).at(-1)?.period ?? null, today));
  const filteredMetrics = byView.filter(passes);
  // The number beside a choice is what the list holds with it: for one that is on, the list as it is; for the others, what it
  // would hold after choosing it, every other filter and the search kept. So it changes with each filter added. `over` swaps one filter.
  const matches = (m: (typeof byView)[number], over: { tags?: string[]; origin?: string | null; kind?: MetricKind | null; updated?: Recency | null } = {}) => {
    const names = new Set([...(sight.namesByMetric.get(m.id) ?? [])].map((n) => n.toLowerCase()));
    const o = over.origin === undefined ? origin : over.origin;
    const k = over.kind === undefined ? kind : over.kind;
    const u = over.updated === undefined ? updated : over.updated;
    return metricMatchesSearch(q, m, [...names]) && (over.tags ?? picked).every((t) => names.has(t.toLowerCase())) && (!o || originOf(m.id) === o) && (!k || kindOf(m) === k) && (!u || recencyMatches(u, (series[m.slug] ?? []).at(-1)?.period ?? null, today));
  };
  // Only for who may switch it (the Metric Owner, a Workspace Owner), among the Metrics they see, under the same filters; not in the demo.
  const hiddenMetrics = demo ? [] : viewAll.filter((m) => isHidden(m) && mayHideMetric(actor, m.owner_id) && passes(m));
  // The Target Series of the listed Metrics only, all of which this person sees.
  const [{ targets: own }, provisional] = await Promise.all([getSeriesValues(filteredMetrics.map((m) => m.id)), provisionalFor(actor, filteredMetrics.map((m) => m.id))]);
  // The order (an unknown word in the address is creation order). Only the Metrics already listed are reordered. The Due order waits
  // for the marks, the others do not.
  const sort = sortFromParam(sp.sort);
  const reverse = reverseFromParam(sp.order);
  const dueMarks = sort === "due" ? await marks : null;
  const metrics = sortRows(
    filteredMetrics.map((m, createdOrder) => {
      const last = (series[m.slug] ?? []).at(-1);
      const t = targetInEffect(m, { latest: last?.period, today, yearStart }, (m.total?.targets === "parts" ? aimed : own)[m.id], numberStyle);
      const mark = dueMarks?.get(m.id);
      return { m, createdOrder, name: m.name, latest: last?.period ?? null, off: health({ ...m, target_min: t.min, target_max: t.max }, last?.value) === "bad", due: mark?.due ?? mark?.othersDue ?? null };
    }),
    sort,
    reverse,
  ).map((r) => r.m);
  const pickedKeys = new Set(picked.map((t) => t.toLowerCase()));
  // A Tag's count is what this view lists: Archived Metrics count under Archived only.
  // Hidden Metrics are not counted, so a Tag's number never says they exist; those who may set the switch get "Hidden (n)" instead.
  const listedHere = new Set(listable(viewAll).map((m) => m.id));
  const tagCount = new Map<string, number>();
  for (const [id, names] of sight.namesByMetric) if (listedHere.has(id)) for (const n of names) tagCount.set(n, (tagCount.get(n) ?? 0) + 1);
  const toggled = (name: string) => (pickedKeys.has(name.toLowerCase()) ? picked.filter((p) => p.toLowerCase() !== name.toLowerCase()) : [...picked, name]);
  const offered = sight.tags.map((t) => ({ name: t.name, base: tagCount.get(t.name) ?? 0, n: byView.filter((m) => matches(m, pickedKeys.has(t.name.toLowerCase()) ? {} : { tags: toggled(t.name) })).length })).filter((t) => t.base > 0 || pickedKeys.has(t.name.toLowerCase()));
  // The address with one filter changed and the others kept.
  const href = (change: { tags?: string[]; archived?: boolean } & MoreFilters = {}) =>
    tagFilterHref(change.tags ?? picked, change.archived ?? showArchived, { origin: change.origin === undefined ? origin : change.origin, kind: change.kind === undefined ? kind : change.kind, updated: change.updated === undefined ? updated : change.updated, sort, reverse, q });
  // The address for an order: the same filters, this order; picking the current one again turns it round.
  const sortHref = (key: SortKey, rev = false) => tagFilterHref(picked, showArchived, { origin, kind, updated, sort: key, reverse: rev, q });
  const headHref = (key: SortKey) => sortHref(key, sort === key && !reverse);
  const none = tagFilterHref([], showArchived, { sort, reverse });
  const noSearch = tagFilterHref(picked, showArchived, { origin, kind, updated, sort, reverse });
  // The Packs named are those of Metrics this person sees; a choice's count, like a Tag's, is what this view lists.
  const packs = [...new Map([...(origins?.values() ?? [])].map((o) => [o.packId, o.name]))].sort((a, b) => a[1].localeCompare(b[1]));
  const originChoices = origins ? offeredChoices([[MADE_HERE, "Made here"], ...packs].map(([value, label]) => ({ value, label, n: byView.filter((m) => originOf(m.id) === value).length })), origin).map((c) => ({ ...c, n: byView.filter((m) => matches(m, c.value === origin ? {} : { origin: c.value })).length })) : [];
  const kindChoices = offeredChoices(([["values", "Takes values"], ["calculated", "Calculated"]] as const).map(([value, label]) => ({ value, label, n: byView.filter((m) => kindOf(m) === value).length })), kind).map((c) => ({ ...c, n: byView.filter((m) => matches(m, c.value === kind ? {} : { kind: c.value })).length }));
  // The Updated ranges (how long ago the latest value starts): only those with a Metric in this view, and the picked one.
  const updatedChoices = offeredChoices((Object.keys(RECENCY_LABEL) as Recency[]).map((value) => ({ value, label: RECENCY_LABEL[value], n: byView.filter((m) => recencyMatches(value, (series[m.slug] ?? []).at(-1)?.period ?? null, today)).length })), updated).map((c) => ({ ...c, n: byView.filter((m) => matches(m, c.value === updated ? {} : { updated: c.value })).length }));
  // A person who is not told the owners (a Guest) gets no empty Owner column.
  const showOwner = metrics.some((m) => people[m.owner_id]);
  const filtered = picked.length > 0 || Boolean(origin) || Boolean(kind) || Boolean(updated) || Boolean(q);
  // Counts, filters and the order are over the whole list; only one page of rows is drawn. A filter or another order starts at the first page.
  const paged = listPage(metrics, sp.page);
  const pageHref = (page: number) => tagFilterHref(picked, showArchived, { origin, kind, updated, sort, reverse, q, page });
  // Which rows are shown, so the ticks are counted again when a filter or another page changes them (spec 0056).
  const listed = paged.rows.map((m) => m.slug).join(" ");
  const filter = (archived: boolean) => cn("inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-3 no-underline sm:min-h-0 sm:px-2.5 sm:py-1", archived === showArchived ? "stock font-medium" : "text-muted-foreground hover:bg-muted");
  // Said once, and only when some listed Metric has a target for the colours to speak of.
  const hasTargets = metrics.some((m) => { const t = targetInEffect(m, { latest: (series[m.slug] ?? []).at(-1)?.period, today, yearStart }, (m.total?.targets === "parts" ? aimed : own)[m.id], numberStyle); return t.min !== null || t.max !== null; });
  // The filter links, drawn inline from 768 px and inside the Filters sheet below it; the sort is a select beside the search from 768 px and links in the sheet.
  const activeChips = [
    ...picked.map((t) => ({ key: `tag-${t}`, label: t, href: href({ tags: toggled(t) }) })),
    ...originChoices.filter((c) => c.value === origin).map((c) => ({ key: "origin", label: c.label, href: href({ origin: null }) })),
    ...kindChoices.filter((c) => c.value === kind).map((c) => ({ key: "kind", label: c.label, href: href({ kind: null }) })),
    ...updatedChoices.filter((c) => c.value === updated).map((c) => ({ key: "updated", label: c.label, href: href({ updated: null }) })),
    ...(q ? [{ key: "q", label: `“${q}”`, href: noSearch }] : []),
  ];
  const filterRows = (
    <>
      <FilterRow label="Tag" name="Tags" choices={[
        ...offered.map((t) => ({ key: t.name, label: t.name, n: t.n, on: pickedKeys.has(t.name.toLowerCase()), href: href({ tags: toggled(t.name) }) })),
        // Only for who may set the switch (hiddenMetrics is empty for everyone else): it opens the Hidden block below, not a second list.
        ...(hiddenMetrics.length ? [{ key: "hidden-block", label: "Hidden", n: hiddenMetrics.length, on: showHidden, href: `${href()}${href().includes("?") ? "&" : "?"}hidden=1#hidden-metrics` }] : []),
      ]} />
      <FilterRow label="Origin" choices={originChoices.map((c) => ({ key: c.value, label: c.label, n: c.n, on: c.value === origin, href: href({ origin: c.value === origin ? null : c.value }) }))} />
      <FilterRow label="Kind" choices={kindChoices.map((c) => ({ key: c.value, label: c.label, n: c.n, on: c.value === kind, href: href({ kind: c.value === kind ? null : c.value }) }))} />
      <FilterRow label="Updated" choices={updatedChoices.map((c) => ({ key: c.value, label: c.label, n: c.n, on: c.value === updated, href: href({ updated: c.value === updated ? null : c.value }) }))} />
    </>
  );
  // The same choices as a pill each, from 768 px: the list opens under the pill.
  const pill = (label: string, on: number, choices: { key: string; label: string; n: number; on: boolean; href: string }[]) => choices.length === 0 ? null : (
    <FilterMenu label={label} on={on}>
      <nav aria-label={label} className="flex flex-col">
        {choices.map((c) => (
          <Link key={c.key} href={c.href} aria-current={c.on ? "true" : undefined} className={cn("flex min-h-9 items-center gap-2 rounded-md px-2 text-sm no-underline hover:bg-muted", c.n === 0 && !c.on && "opacity-60")}>
            <Check aria-hidden className={cn("size-4", !c.on && "invisible")} />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{c.label}</span>
            <span className="fig text-xs text-muted-foreground">{c.n}</span>
          </Link>
        ))}
      </nav>
    </FilterMenu>
  );
  const tagChoices = [
    ...offered.map((t) => ({ key: t.name, label: t.name, n: t.n, on: pickedKeys.has(t.name.toLowerCase()), href: href({ tags: toggled(t.name) }) })),
    ...(hiddenMetrics.length ? [{ key: "hidden-block", label: "Hidden", n: hiddenMetrics.length, on: showHidden, href: `${href()}${href().includes("?") ? "&" : "?"}hidden=1#hidden-metrics` }] : []),
  ];
  const hasFilters = offered.length > 0 || hiddenMetrics.length > 0 || originChoices.length > 0 || kindChoices.length > 0 || updatedChoices.length > 0;
  // Three ways to make a Metric, each its own page; where there is little room only the icons show.
  const createMetric = creates ? (
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground md:@max-[52rem]:sr-only">Create metric</span>
          <ButtonGroup aria-label="Create metric">
            <PhoneAwareLink href="/metrics/new" className={buttonVariants({ variant: "ghost", className: cn(buttonGroupItem, "max-sm:size-11 max-sm:px-0 md:@max-[44rem]:px-2.5") })}>
              <CircleDot aria-hidden /> <span className="max-sm:sr-only md:@max-[44rem]:sr-only">Singular</span>
            </PhoneAwareLink>
            <PhoneAwareLink href="/metrics/new?derived=1" className={buttonVariants({ variant: "ghost", className: cn(buttonGroupItem, "max-sm:size-11 max-sm:px-0 md:@max-[44rem]:px-2.5") })}>
              <Sigma aria-hidden /> <span className="max-sm:sr-only md:@max-[44rem]:sr-only">Calculated</span>
            </PhoneAwareLink>
            {hierarchies && (
              <PhoneAwareLink href="/hierarchies" className={buttonVariants({ variant: "ghost", className: cn(buttonGroupItem, "max-sm:size-11 max-sm:px-0 md:@max-[44rem]:px-2.5") })}>
                <Network aria-hidden /> <span className="max-sm:sr-only md:@max-[44rem]:sr-only">Hierarchies</span>
              </PhoneAwareLink>
            )}
            {fromFile && (
              <PhoneAwareLink href="/metrics/new/from-file" className={buttonVariants({ variant: "ghost", className: cn(buttonGroupItem, "max-sm:size-11 max-sm:px-0 md:@max-[44rem]:px-2.5") })}>
                <FileUp aria-hidden /> <span className="max-sm:sr-only md:@max-[44rem]:sr-only">Import</span>
              </PhoneAwareLink>
            )}
          </ButtonGroup>
        </div>
  ) : null;
  // The demo does not offer the download (spec 0056), so it has no bar. A Guest's bar stays at the foot of the screen.
  const topBar = !demo && actor.role !== "guest" && metrics.length > 0;
  const bar = !demo && <MetricExportBar max={EXPORT_METRICS} list={listed} canDelete={creates} spreadsheetMax={spreadsheet ? SPREADSHEET_METRICS : null} change={actor.role === "guest" ? null : { max: METRIC_BULK_MAX, archived: showArchived }} top={topBar} create={createMetric} />;
  return (
      <ListPage
      wide
      title="Metrics"
      actions={createMetric ? <div className={cn(topBar && "md:hidden")}>{createMetric}</div> : undefined}
    >
      {/* From 768 px the one bar: the create buttons, or what to do with the ticked Metrics. A direct child, so it sticks. */}
      {topBar && bar}

      {/* The company's own look at an anonymous view its fund published to it (spec 0097 Part B); nothing for anyone without one. */}
      {!demo && <Suspense fallback={null}><AnonymousStandingCards /></Suspense>}

      {(archivedCount > 0 || showArchived) && (
        <nav aria-label="Which Metrics" className="flex flex-wrap gap-1 text-sm">
          <Link href={href({ archived: false })} aria-current={!showArchived ? "true" : undefined} className={filter(false)}>In use</Link>
          <Link href={href({ archived: true })} aria-current={showArchived ? "true" : undefined} className={filter(true)}>Archived ({archivedCount})</Link>
        </nav>
      )}

      {(byView.length > 0 || q) && (
        <>
          <div className="flex items-center gap-2">
            {/* A plain form that goes to the address with the filters kept, so it works without script and a search can be shared. Enter searches. */}
            <form role="search" action="/metrics" method="get" className="relative flex min-w-0 flex-1 items-center">
              {picked.map((t) => <input key={t} type="hidden" name="tag" value={t} />)}
              {origin && <input type="hidden" name="origin" value={origin} />}
              {kind && <input type="hidden" name="kind" value={kind} />}
              {updated && <input type="hidden" name="updated" value={updated} />}
              {sort !== DEFAULT_SORT && <input type="hidden" name="sort" value={sort} />}
              {sort !== DEFAULT_SORT && reverse && <input type="hidden" name="order" value="reverse" />}
              {showArchived && <input type="hidden" name="show" value="archived" />}
              <Search aria-hidden className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
              <Input type="search" name="q" defaultValue={q} maxLength={SEARCH_MAX} aria-label="Search Metrics" placeholder="Search Metrics" className="min-w-0 flex-1 pl-9 max-md:h-11 max-md:text-base" />
            </form>
            {/* From 768 px a pill for each filter sits in this line, with the order; below that they are in the Filters sheet. */}
            <div className="flex items-center gap-2 max-md:hidden">
              {pill("Tags", picked.length, tagChoices)}
              {pill("Kind", kind ? 1 : 0, kindChoices.map((c) => ({ key: c.value, label: c.label, n: c.n, on: c.value === kind, href: href({ kind: c.value === kind ? null : c.value }) })))}
              {pill("Updated", updated ? 1 : 0, updatedChoices.map((c) => ({ key: c.value, label: c.label, n: c.n, on: c.value === updated, href: href({ updated: c.value === updated ? null : c.value }) })))}
              {pill("Origin", origin ? 1 : 0, originChoices.map((c) => ({ key: c.value, label: c.label, n: c.n, on: c.value === origin, href: href({ origin: c.value === origin ? null : c.value }) })))}
            </div>
            {(hasFilters || filtered) && (
              <FiltersSheet count={activeChips.length} shown={metrics.length}>
                {filterRows}
                <FilterRow label="Sort" name="Order" choices={SORTS.map((o) => ({ key: o.key, label: o.label, on: sort === o.key, href: sortHref(o.key) }))} />
              </FiltersSheet>
            )}
            {metrics.length > 0 && <div className="max-md:hidden"><MetricSortSelect value={sort} options={SORTS.map((o) => ({ key: o.key, label: o.label, href: sortHref(o.key) }))} /></div>}
            {hasTargets && <Hint label="What the colours mean">{COLOUR_LEGEND}</Hint>}
          </div>
        </>
      )}

      {/* What is switched on, each criterion a way to take it off, and one clear button that takes them all. */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filters that are on">
          {activeChips.map((c) => <Link key={c.key} href={c.href} aria-label={`Remove ${c.label}`} className={chip(true)}>{c.label} <X aria-hidden className="size-3.5" /></Link>)}
          <Link href={none} className={buttonVariants({ variant: "outline", size: "sm", className: "ml-1 border-destructive/60 bg-destructive/10 font-medium text-destructive hover:bg-destructive/20 max-md:min-h-11" })}><X aria-hidden /> Clear all</Link>
        </div>
      )}

      {filtered && metrics.length === 0 ? (
        <Card><Empty><EmptyHeader><EmptyDescription>{q ? <>No Metrics match &ldquo;{q}&rdquo;.</> : origin || kind ? "No Metric matches these filters." : `No Metric carries ${picked.length > 1 ? "all of these Tags" : "this Tag"}.`} <Link href={none} className="underline">Show all Metrics</Link></EmptyDescription></EmptyHeader></Empty></Card>
      ) : showArchived && metrics.length === 0 ? (
        <Card><Empty><EmptyHeader><EmptyDescription>No Archived Metrics. Archiving a Metric keeps its values and history and stops asking for it.</EmptyDescription></EmptyHeader></Empty></Card>
      ) : metrics.length === 0 ? (
        <Card>
          <Empty>
            <EmptyHeader>
              <EmptyTitle>{creates ? "No metrics yet" : "Nothing has been shared with you yet"}</EmptyTitle>
              <EmptyDescription>{creates ? "Describe your first one, or ask a colleague to share theirs." : "Ask whoever invited you."}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent className="empty:hidden">
              {creates && <PhoneAwareLink href="/metrics/new" className={buttonVariants()}>New metric</PhoneAwareLink>}
              {fromFile && <PhoneAwareLink href="/metrics/new/from-file" className={buttonVariants({ variant: creates ? "secondary" : "default" })}>Create from a file</PhoneAwareLink>}
              <AddFromExcel creates={creates} demo={demo} />
              <FromAPack start />
            </EmptyContent>
          </Empty>
        </Card>
      ) : (
        <>
        <div className="stock overflow-x-auto rounded-[var(--radius-card)]">
          <CardTable className="w-full text-sm">
            <TableCaption className="sr-only">Metrics with their latest value, change, trend, target and owner</TableCaption>
            <CardHeader>
              <TableRow className="border-b border-border text-left text-xs text-muted-foreground">
                {!demo && <TableHead scope="col" className="w-12 pl-1 font-normal max-sm:hidden"><span className="sr-only">Select</span><SelectAllMetrics list={listed} /></TableHead>}
                <TableHead scope="col" className={cn("px-4 py-2.5 font-medium", !demo && "sm:pl-2")} aria-sort={sort === "name" ? (reverse ? "descending" : "ascending") : undefined}><SortHead href={headHref("name")} on={sort === "name"} reverse={reverse}>Metric</SortHead></TableHead>
                <TableHead scope="col" className="px-4 py-2.5 text-right font-medium" aria-sort={sort === "updated" ? (reverse ? "ascending" : "descending") : undefined}><SortHead href={headHref("updated")} on={sort === "updated"} reverse={reverse} right>Latest</SortHead></TableHead>
                <TableHead scope="col" className="px-4 py-2.5 text-right font-medium">Change</TableHead>
                <TableHead scope="col" className="hidden px-4 py-2.5 font-medium md:table-cell">Trend</TableHead>
                <TableHead scope="col" className="hidden px-4 py-2.5 font-medium sm:table-cell" aria-sort={sort === "off" ? "other" : undefined}><SortHead href={headHref("off")} on={sort === "off"} reverse={reverse}>Target</SortHead></TableHead>
                {showOwner && <TableHead scope="col" className="hidden px-4 py-2.5 font-medium lg:table-cell">Owner</TableHead>}
              </TableRow>
            </CardHeader>
            <CardBody>
              {paged.rows.map((m) => {
                const pts = series[m.slug] ?? [];
                const last = pts[pts.length - 1];
                const prev = pts[pts.length - 2];
                // A Total that takes its Metrics' targets has those, added up for this person.
                const target = targetInEffect(m, { latest: last?.period, today, yearStart }, (m.total?.targets === "parts" ? aimed : own)[m.id], numberStyle);
                const against = { ...m, target_min: target.min, target_max: target.max };
                const tone = health(against, last?.value);
                const isRating = m.kind === "rating"; // A Rating is Steps, not a number: no change in percent and no line.
                const change = !isRating && last && prev && prev.value ? (last.value - prev.value) / Math.abs(prev.value) : null;
                return (
                  <CardRow key={m.id} className="group relative cursor-pointer border-b border-border last:border-0 hover:bg-[var(--muted)] max-sm:py-2.5">
                    {/* Above the row's stretched link; part of the download form below the list (spec 0056). */}
                    {!demo && <CardCell className="relative z-10 w-12 pl-1 max-sm:absolute max-sm:right-0 max-sm:top-0 max-sm:w-auto"><MetricTick id={m.id} slug={m.slug} name={m.name} derived={Boolean(m.formula)} /></CardCell>}
                    <CardCell lead className={cn("min-w-0 whitespace-normal px-4 py-3 sm:min-w-56", !demo && "max-sm:pr-10 sm:pl-2")}>
                      <Link href={`/metrics/${m.slug}`} className="font-medium no-underline [overflow-wrap:anywhere] after:absolute after:inset-0 group-hover:underline">
                        {m.name}<LinkPressed />
                      </Link>
                      {kindOf(m) === "calculated" && (
                        // Above the row's stretched link, so the word shows on hover.
                        <span title="Calculated" className="relative z-10 ml-1 inline-flex align-middle text-muted-foreground">
                          <Sigma aria-hidden className="size-3.5" />
                          <span className="sr-only">Calculated</span>
                        </span>
                      )}
                      <QuickLookButton slug={m.slug} name={m.name} />
                      {/* The channels, Pack and Tags are on the Metric's page; on a phone the card is the value first. */}
                      <div className="mt-0.5 text-xs text-muted-foreground max-sm:hidden">
                        {PERIOD_LABEL[m.period]}{kindOf(m) === "calculated" ? ", calculated" : viaWords(m.sources.filter((s) => !notSetUp.has(s)))}
                        {/* A Pack's name is a stranger's words, shown as plain text. */}
                        {origins?.has(m.id) && <span className="[overflow-wrap:anywhere]"> · From {origins.get(m.id)!.name}</span>}
                      </div>
                      <div className="max-sm:hidden"><Suspense fallback={null}><RowMarks marks={marks} id={m.id} today={today} /></Suspense></div>
                      <TagChips names={sight.namesByMetric.get(m.id) ?? []} className="mt-1 max-sm:hidden" />
                    </CardCell>
                    <CardCell className={cn("px-4 py-3 text-right max-sm:order-2 max-sm:text-left", !last && "max-sm:hidden")}>
                      <div className="fig whitespace-nowrap max-sm:text-2xl max-sm:font-semibold max-sm:leading-tight">{last ? ratingValueWords(m, last.value) ?? formatValue(m, last.value, numberStyle) : "–"}</div>
                      <ProvisionalValue metric={m} value={provisional[m.id]} numberStyle={numberStyle} />
                      <div className="flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1 text-xs text-muted-foreground max-sm:hidden">
                        <TargetChip numberStyle={numberStyle} metric={against} value={last?.value} />
                        <span className={last ? "whitespace-nowrap" : undefined}>{last ? periodLabel(last.period, m.period, yearStart, true) : noValuesWords(m)}</span>
                      </div>
                    </CardCell>
                    <CardCell className={cn("px-4 py-3 text-right text-xs text-[var(--foreground)] max-sm:order-3 max-sm:text-sm", !last && "max-sm:hidden")}><Change numberStyle={numberStyle} pct={change} /></CardCell>
                    {/* The phone's period, small beside the value; its word is the period only, the channels are on the Metric's page. */}
                    <CardCell className="hidden max-sm:order-4 max-sm:block max-sm:text-sm max-sm:text-muted-foreground">{last ? `${periodLabel(last.period, m.period, yearStart, true)} · ${PERIOD_LABEL[m.period].toLowerCase()}` : noValuesWords(m)}</CardCell>
                    {/* Only what is off: a value off target, a value due or late. Nothing for the normal case. */}
                    <CardCell className="hidden max-sm:order-5 max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-2 max-sm:gap-y-1">
                      <TargetChip numberStyle={numberStyle} metric={against} value={last?.value} onlyOff />
                      <Suspense fallback={null}><RowMarks marks={marks} id={m.id} today={today} inline /></Suspense>
                    </CardCell>
                    <CardCell className="hidden w-32 px-4 py-3 md:table-cell">{!isRating && pts.length > 1 && <Sparkline provisional={provisional[m.id]?.value} points={pts.slice(-30)} height={28} tone={tone} />}</CardCell>
                    <CardCell className="fig hidden whitespace-nowrap px-4 py-3 text-xs text-[var(--foreground)] sm:table-cell">{target.words}</CardCell>
                    {showOwner && <CardCell className="hidden max-w-40 px-4 py-3 lg:table-cell"><Person p={people[m.owner_id]} /></CardCell>}
                  </CardRow>
                );
              })}
            </CardBody>
          </CardTable>
        </div>
        {paged.pages > 1 && (
          <nav aria-label="Pages of the list" className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
            {paged.page > 1 ? <Link href={pageHref(paged.page - 1)} className="inline-flex min-h-11 min-w-11 items-center">Previous</Link> : <span className="min-w-11" />}
            <span className="text-muted-foreground"><span className="fig">{paged.from}–{paged.to}</span> of <span className="fig">{metrics.length}</span></span>
            {paged.page < paged.pages ? <Link href={pageHref(paged.page + 1)} className="inline-flex min-h-11 min-w-11 items-center justify-end">Next</Link> : <span className="min-w-11" />}
          </nav>
        )}
        {!topBar && bar}
        </>
      )}
      {!demo && actor.role !== "guest" && <MetricChanges />}
      {hiddenMetrics.length > 0 && (
        // Closed until opened; each row opens the Metric's page, where the switch is turned off again.
        <details id="hidden-metrics" open={showHidden} className="stock rounded-[var(--radius-card)] scroll-mt-20">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium">Hidden ({hiddenMetrics.length})</summary>
          <p className="px-4 pb-2 text-xs text-muted-foreground">Left out of lists and pickers, and still used in calculated Metrics. Only you and the Workspace Owners see this block.</p>
          <ul className="divide-y divide-border border-t border-border">
            {hiddenMetrics.map((m) => (
              <li key={m.id}>
                <Link href={`/metrics/${m.slug}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 no-underline hover:bg-[var(--muted)]">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{m.name}{kindOf(m) === "calculated" && <Sigma aria-hidden className="ml-1 inline size-3.5 align-middle text-muted-foreground" />}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{PERIOD_LABEL[m.period]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      {offeredToMe && offeredToMe.groups.length > 0 && (
        <section aria-label="Offered to this Workspace" className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Offered to this Workspace</h2>
          {offeredToMe.groups.map((g) => (
            <div key={g.source} className="stock rounded-[var(--radius-card)] p-3">
              <p className="mb-1 [overflow-wrap:anywhere]"><Badge variant="outline">Offered by {g.source}</Badge></p>
              <ul className="divide-y divide-border">
                {g.metrics.map((m) => (
                  <li key={m.id}>
                    <Link href={`/metrics/offered/${m.id}`} className="flex min-h-11 items-center justify-between gap-3 py-2 no-underline hover:underline"><span className="min-w-0 [overflow-wrap:anywhere]">{m.name}</span><span className="shrink-0 text-xs text-muted-foreground">{PERIOD_LABEL[m.period]}</span></Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </ListPage>
  );
}

/** The chips under a Metric's name: whose value is due (or late), who asks the person something and how many other Questions
 * and Tasks are open on it. Waits for the marks apart from the list, so the list is on screen first. The core has already
 * decided who may be named (metricListMarks). */
async function RowMarks({ marks, id, today, inline }: { marks: Promise<Map<number, MetricListMark>>; id: number; today: string; inline?: boolean }) {
  const mark = (await marks).get(id);
  if (!mark || !(mark.due || mark.othersDue || mark.asks || mark.openActions)) return null;
  const chip = (late: boolean) => cn("inline-flex max-w-full items-center rounded-full border px-2 py-0.5 font-medium whitespace-normal", late ? "border-[var(--destructive)] text-[var(--destructive)]" : "border-border text-[var(--foreground)]");
  return (
    <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs max-sm:text-sm", !inline && "mt-1")}>
      {mark.due && <span className={chip(mark.due.late)}>{yourValueWords(mark.due, today)}</span>}
      {/* Somebody else owes it: only the Metric's owner and Owners and Admins get this. */}
      {mark.othersDue && !mark.due && <span className={chip(mark.othersDue.late)}>{waitingForWords(mark.othersDue, today)}</span>}
      {mark.asks && <span className={chip(false)}>{asksYouWords(mark.asks)}</span>}
      {mark.openActions ? <span className="text-muted-foreground">{mark.openActions} open {mark.openActions === 1 ? "action" : "actions"}</span> : null}
    </div>
  );
}
