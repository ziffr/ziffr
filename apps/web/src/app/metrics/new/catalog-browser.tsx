"use client";

// Browsing the Metric Catalog (GLOSSARY: Metric Catalog): search by name and definition, filter by category. The
// catalog is the same for every workspace and holds no one's data, so it is filtered in the browser.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { POLARITY_LABEL, targetText } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { CatalogMetric, UnitPosition } from "@ziffr/core/types";
import { CATALOG_ALIASES, score, words } from "@/lib/metric-match";
import { PERIOD_LABEL } from "@ziffr/core/periods";

/** What the workspace's Workspace Profile says about it, for suggestions: its industry and segment keys and words. */
export type CatalogFit = { industry: string | null; segment: string | null; label: string };

/** Whether a catalog Metric was written for this kind of business: tagged with its industry, and not for another
 * segment. Untagged ones suit anyone and are not suggested over the rest. */
const suits = (c: CatalogMetric, fit: CatalogFit) =>
  Boolean(fit.industry && c.industries?.includes(fit.industry)) && (!fit.segment || !c.segments || c.segments.includes(fit.segment));

/** The category of the private-life entries, shown on their own tab. */
const PERSONAL = "Personal";

/** The catalog as a searchable list of cards, grouped by category; with a Workspace Profile, a filter for the
 * Metrics written for its industry. In the Examples panel (`compact`) the cards are one column, and `onPick` closes the panel. */
export function CatalogBrowser({ items, fit, money, numberStyle, onPick, compact = false }: { items: CatalogMetric[]; fit?: CatalogFit | null; money: { unit: string; unit_position: UnitPosition }; numberStyle: NumberStyle; onPick?: () => void; compact?: boolean }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  // Two tabs: the business categories as they have always been, and the private-life entries (category Personal).
  const [tab, setTab] = useState<"business" | "personal">("business");
  const inTab = useMemo(() => items.filter((c) => (c.category === PERSONAL) === (tab === "personal")), [items, tab]);
  const personalCount = useMemo(() => items.filter((c) => c.category === PERSONAL).length, [items]);
  const suited = useMemo(() => (fit && tab === "business" ? inTab.filter((c) => suits(c, fit)) : []), [inTab, fit, tab]);
  const [onlySuited, setOnlySuited] = useState(false);
  const categories = useMemo(() => [...new Set(inTab.map((c) => c.category))], [inTab]);
  const typed = words(query);
  const shown = inTab.filter((c) => (!onlySuited || suits(c, fit!)) && (!category || c.category === category) && (!typed.length || score(query, c.name, CATALOG_ALIASES[c.name.toLowerCase()]) > 0 || typed.every((w) => words(`${c.name} ${c.description} ${c.calculation_note ?? ""} ${c.unit}`).some((x) => x.includes(w)))));
  const groups = Object.entries(Object.groupBy(shown, (c) => c.category));
  const chip = "shrink-0 rounded-full max-md:min-h-11";

  return (
    <>
      <div className="mb-4 flex flex-col gap-3">
        <div className="relative max-w-md">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" aria-label="Search the Metric Catalog" placeholder="Search, e.g. churn, margin, tickets" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-8" />
        </div>
        {/* On a phone the chips are one row that scrolls sideways (with a fade where it goes on), so the first entry is not pushed below the fold. */}
        {personalCount > 0 && (
          <div role="tablist" aria-label="Kind of example" className="flex gap-1.5">
            {([["business", "Business", items.length - personalCount], ["personal", "Personal", personalCount]] as const).map(([id, label, n]) => (
              <Button key={id} type="button" role="tab" size="sm" variant={tab === id ? "default" : "outline"} aria-selected={tab === id} onClick={() => { setTab(id); setCategory(null); setOnlySuited(false); }} className="min-w-0 flex-1 rounded-full px-2 max-md:min-h-11 sm:flex-none sm:px-3">{label} ({n})</Button>
            ))}
          </div>
        )}
        {categories.length > 1 && <div role="group" aria-label="Category" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)] [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 sm:[mask-image:none] [&::-webkit-scrollbar]:hidden">
          {suited.length > 0 && <Button type="button" size="sm" variant={onlySuited ? "default" : "outline"} aria-pressed={onlySuited} onClick={() => setOnlySuited(!onlySuited)} className={chip}>For {fit!.label} ({suited.length})</Button>}
          <Button type="button" size="sm" variant={category === null ? "default" : "outline"} aria-pressed={category === null} onClick={() => setCategory(null)} className={chip}>All ({inTab.length})</Button>
          {categories.map((cat) => (
            <Button key={cat} type="button" size="sm" variant={category === cat ? "default" : "outline"} aria-pressed={category === cat} onClick={() => setCategory(category === cat ? null : cat)} className={chip}>
              {cat} ({inTab.filter((c) => c.category === cat).length})
            </Button>
          ))}
        </div>}
      </div>
      <p aria-live="polite" className="sr-only">{shown.length} metrics shown</p>
      {shown.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-8 text-center text-sm text-muted-foreground">
          No catalog metric matches. Try another word, or start from scratch.
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map(([cat, list]) => (
            <section key={cat}>
              <h3 className="mb-2 text-sm font-medium tracking-normal text-muted-foreground">{cat}</h3>
              <div className={compact ? "grid gap-3" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
                {list!.map((c) => (
                  <Link key={c.id} href={`/metrics/new?catalog=${c.id}`} onClick={onPick} className="stock rounded-[var(--radius-card)] p-4 transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-md">
                    <div className="font-medium">{c.name}</div>
                    <p className="mt-1 line-clamp-3 text-sm text-muted-foreground sm:text-xs">{c.description}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-[var(--foreground)] max-sm:text-sm">
                      {c.unit && <span className="rounded bg-muted px-1.5 py-0.5">{c.unit}</span>}
                      <span className="rounded bg-muted px-1.5 py-0.5">{PERIOD_LABEL[c.period]}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5">{POLARITY_LABEL[c.polarity]}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5">Target {targetText({ ...c, ...(c.format === "currency" ? money : {}), target_min: c.target_min === null ? null : Number(c.target_min), target_max: c.target_max === null ? null : Number(c.target_max) }, numberStyle)}</span>
                      {(c.tags ?? []).map((t) => <span key={t} className="rounded-full border border-[var(--border)] px-1.5 py-0.5">{t}</span>)}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
