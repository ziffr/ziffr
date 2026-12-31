"use client";
// The Name of a new Metric with what helps to start it (GLOSSARY: Metric, Metric Catalog, Pack): suggestions while
// typing, and the quiet "Start from" line with an example (the Metric Catalog in a panel), a Starter Kit for those who may
// add a Pack, and a file with many Metrics. Suggestions are filtered here from lists the page read once, so nothing goes to the server per keystroke, and
// nothing is applied until the person chooses it: Enter without an arrowed suggestion saves the form as before.
// Extension point: Metrics inside Packs that are not added yet would be one more group, fed by a Marketplace search
// index (a later level); it has no place here until that exists.
import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, Package } from "lucide-react";
import { PICK_FROM_PACK_PAGE } from "@/app/use-pack/paths";
import { usePackOffered } from "@/components/from-a-pack";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { CATALOG_ALIASES, groupSuggestions } from "@/lib/metric-match";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { CatalogMetric, UnitPosition } from "@ziffr/core/types";
import { NameField } from "../name-field";
import { CatalogBrowser, type CatalogFit } from "./catalog-browser";

/** A Metric the person sees: only what a suggestion needs. */
export type OwnMetric = { slug: string; name: string };
/** One Metric of a Pack added to the Workspace, as `packMetricChoices` offers it. */
export type PackMetric = { installId: number; pack: string; key: string; name: string; period: string; unit: string };

type Option = { id: string; group: string; label: string; hint: string; go: string };

/** Where choosing a Pack's Metric leads: the picker of that Pack with it ticked, which asks before a second one is made. */
const packHref = (m: PackMetric) => `${PICK_FROM_PACK_PAGE}?pack=${m.installId}&key=${encodeURIComponent(m.key)}`;

/** The Name field and its suggestions. */
export function NameStart({ defaultValue, items, own, packs }: {
  defaultValue: string;
  items: CatalogMetric[];
  own: OwnMetric[];
  packs: PackMetric[];
}) {
  const router = useRouter();
  const listId = useId();
  const mayAddPack = usePackOffered();
  const [text, setText] = useState(defaultValue);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  // Debounced: the list follows the typing a moment later.
  useEffect(() => {
    const t = setTimeout(() => setQuery(text), 150);
    return () => clearTimeout(t);
  }, [text]);

  const candidates = useMemo(() => ({
    own: own.map((m) => ({ item: m, name: m.name })),
    catalog: items.map((c) => ({ item: c, name: c.name, aliases: CATALOG_ALIASES[c.name.toLowerCase()] })),
    packs: (mayAddPack ? packs : []).map((m) => ({ item: m, name: m.name })),
  }), [own, items, packs, mayAddPack]);

  const options: Option[] = useMemo(() => {
    const g = groupSuggestions(query, candidates.own, candidates.catalog, candidates.packs);
    return [
      ...g.own.map((m): Option => ({ id: `own-${m.slug}`, group: "You already have", label: m.name, hint: "Open it", go: `/metrics/${m.slug}` })),
      ...g.catalog.map((c): Option => ({ id: `cat-${c.id}`, group: "From the catalog", label: c.name, hint: [c.unit, PERIOD_LABEL[c.period]].filter(Boolean).join(", "), go: `/metrics/new?catalog=${c.id}` })),
      ...g.packs.map((m): Option => ({ id: `pack-${m.installId}-${m.key}`, group: "In a Starter Kit you have added", label: m.name, hint: m.pack, go: packHref(m) })),
    ];
  }, [query, candidates]);

  const shown = open && options.length > 0;
  const choose = (o: Option) => { setOpen(false); setActive(-1); router.push(o.go); };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && shown) { e.preventDefault(); setOpen(false); setActive(-1); return; }
    if (!options.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => (a + 1) % options.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setActive((a) => (a <= 0 ? options.length - 1 : a - 1)); }
    // Only an arrowed suggestion is taken; with none, Enter saves the form as it always did.
    else if (e.key === "Enter" && shown && active >= 0) { e.preventDefault(); choose(options[active]); }
  };

  return (
    <div onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setOpen(false); setActive(-1); } }}>
      <NameField
        defaultValue={defaultValue}
        placeholder="e.g. Customer satisfaction"
        inputProps={{
          role: "combobox", autoComplete: "off", "aria-autocomplete": "list", "aria-expanded": shown, "aria-controls": listId,
          "aria-activedescendant": shown && active >= 0 ? `${listId}-${options[active].id}` : undefined,
          onChange: (e) => { setText(e.target.value); setOpen(true); setActive(-1); },
          onFocus: () => setOpen(true),
          onKeyDown,
        }}
      />
      <ul id={listId} role="listbox" aria-label="Suggestions" hidden={!shown} className="mt-1 divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-control)] border border-[var(--border)] bg-popover text-sm">
        {options.map((o, i) => (
          <li key={o.id} role="presentation">
            {(i === 0 || options[i - 1].group !== o.group) && <div className="bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">{o.group}</div>}
            <div
              id={`${listId}-${o.id}`}
              role="option"
              aria-selected={active === i}
              // Mouse and touch choose without taking the focus from the Name field.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(o)}
              onMouseMove={() => setActive(i)}
              className={`flex min-h-11 cursor-pointer items-baseline justify-between gap-3 px-3 py-2 ${active === i ? "bg-muted" : ""}`}
            >
              <span className="min-w-0 font-medium break-words">{o.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{o.hint}</span>
            </div>
          </li>
        ))}
      </ul>

    </div>
  );
}

/** "Start from:" under step 1: an example from the Metric Catalog, a Starter Kit (only who may add a Pack) and, with
 * `fromFile`, a file with many Metrics. */
export function StartFrom({ items, fit, money, numberStyle, fromFile }: {
  items: CatalogMetric[];
  fit: CatalogFit | null;
  money: { unit: string; unit_position: UnitPosition };
  numberStyle: NumberStyle;
  fromFile: boolean;
}) {
  const mayAddPack = usePackOffered();
  const [panel, setPanel] = useState(false);
  const quiet = "min-h-11 px-1 text-muted-foreground underline sm:min-h-8";
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-sm">
      <span className="text-muted-foreground">Start from:</span>
      <Sheet open={panel} onOpenChange={setPanel}>
        <SheetTrigger render={<Button type="button" variant="link" size="sm" className={quiet} />}><BookOpen aria-hidden /> an example</SheetTrigger>
        <SheetContent short className="p-4">
          <SheetHeader className="p-0">
            <SheetTitle>Examples</SheetTitle>
            <SheetDescription>The Metric Catalog. Choosing one fills the form; change anything afterwards.</SheetDescription>
          </SheetHeader>
          <CatalogBrowser items={items} fit={fit} money={money} numberStyle={numberStyle} compact onPick={() => setPanel(false)} />
        </SheetContent>
      </Sheet>
      {mayAddPack && (
        <Link href={PICK_FROM_PACK_PAGE} className={buttonVariants({ variant: "link", size: "sm", className: quiet })}>
          <Package aria-hidden /> a Starter Kit
        </Link>
      )}
      {fromFile && (
        <Link href="/metrics/new/from-file" className={buttonVariants({ variant: "link", size: "sm", className: quiet })}>
          a file with many Metrics
        </Link>
      )}
    </div>
  );
}
