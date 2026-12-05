"use client";
// GLOSSARY: Schedule. On a phone the Schedule's filters (Show, Workflow, Metric) are one compact
// row: a Filters button with the number of active filters, a bottom sheet holding the labelled selects, and a removable
// chip for each active filter. A plain GET form, so the choice stays in the address and a view can be linked.
import { useState } from "react";
import Link from "next/link";
import { XIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/** One filter: its address parameter, its label, the chosen id ("" is All), the options and the address without it. A `multi` filter
 * is a set of boxes (the chosen ids, comma-separated, in `value`): none ticked and all ticked both mean everything. */
export type Filter = { name: string; label: string; value: string; options: { id: string; label: string }[]; removeHref: string; multi?: boolean };

/** The phone's one-row filters; `base` are the address parameters to keep, `clearHref` the address with no filter. */
export function PhoneFilters({ filters, base, clearHref, children }: { filters: Filter[]; base: Record<string, string>; clearHref: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const active = filters.filter((f) => f.value);
  const chip = (f: Filter) => `${f.label}: ${f.multi ? f.value.split(",").map((v) => f.options.find((o) => o.id === v)?.label ?? v).join(", ") : (f.options.find((o) => o.id === f.value)?.label ?? f.value)}`;
  return (
    <div className="space-y-2 md:hidden">
      {/* The one control row: what the page passes (the quarter) on the left, the Filters button on the right. */}
      <div className="flex items-center justify-between gap-1">
        <div className="flex min-w-0 items-center">{children}</div>
        <Button type="button" variant="ghost" className="h-11 shrink-0 px-2" onClick={() => setOpen(true)}>
          {active.length ? `Filters · ${active.length}` : "Filters"}
        </Button>
      </div>
      {active.length > 0 && (
        <ul aria-label="Active filters" className="flex flex-wrap gap-1.5">
          {active.map((f) => (
            <li key={f.name} className="max-w-full">
              <Link href={f.removeHref} aria-label={`Remove filter ${chip(f)}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11 max-w-full gap-1")}>
                <span className="truncate">{chip(f)}</span>
                <XIcon aria-hidden className="size-4 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="overflow-y-auto pb-[env(safe-area-inset-bottom)] md:hidden">
          <SheetHeader><SheetTitle>Filters</SheetTitle></SheetHeader>
          <form action="/schedule" className="space-y-4 px-4 pb-4">
            {Object.entries(base).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            {filters.map((f) => f.multi ? (
              <fieldset key={f.name} className="space-y-1 text-sm">
                <legend className="text-muted-foreground">{f.label}</legend>
                {f.options.map((o) => (
                  <label key={o.id} className="flex min-h-11 items-center gap-3">
                    <NativeCheckbox name={f.name} value={o.id} defaultChecked={!f.value || f.value.split(",").includes(o.id)} />
                    {o.label}
                  </label>
                ))}
              </fieldset>
            ) : (
              <div key={f.name} className="space-y-1 text-sm">
                <label className="text-muted-foreground" htmlFor={`sheet-${f.name}`}>{f.label}</label>
                <NativeSelect id={`sheet-${f.name}`} name={f.name} defaultValue={f.value} className="w-full">
                  <option value="">All</option>
                  {f.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </NativeSelect>
              </div>
            ))}
            <div className="flex gap-2">
              <Link href={clearHref} onClick={() => setOpen(false)} className={cn(buttonVariants({ variant: "outline" }), "h-11 flex-1")}>Clear all</Link>
              <Button type="submit" className="h-11 flex-1">Apply</Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}
