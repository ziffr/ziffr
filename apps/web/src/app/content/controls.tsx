"use client";
// GLOSSARY: Content. The Content page's one control row: a search box and a Filters button that opens a bottom sheet (on a
// phone and wider alike) with the kinds, owner, sharing and age, plus a removable chip for each active choice. Plain GET
// forms, so a view lives in the address and can be linked.
import { useState } from "react";
import Link from "next/link";
import { Search, XIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/** An active choice: what the chip says and the address without it. */
export type Chip = { key: string; label: string; removeHref: string };

type Option = { id: string; label: string };
/** What the page passes: the current choices (as address parameters), the words of each, and the owners to pick from (none for a Member). */
type Props = {
  q: string;
  kinds: string;
  owner: string;
  shared: string;
  days: string;
  link: string;
  kindOptions: Option[];
  owners: Option[];
  dayOptions: Option[];
  chips: Chip[];
  clearHref: string;
};

/** The search box, the Filters button and its sheet, and the chips of what is on. */
export function ContentControls({ q, kinds, owner, shared, days, link, kindOptions, owners, dayOptions, chips, clearHref }: Props) {
  const [open, setOpen] = useState(false);
  const active = chips.filter((c) => c.key !== "q").length;
  const kept = { kinds, owner, shared, days, link };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <form action="/content" role="search" className="flex min-w-0 flex-1 items-center gap-1">
          {Object.entries(kept).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label htmlFor="content-search" className="sr-only">Search by name</label>
          <Input id="content-search" name="q" type="search" defaultValue={q} placeholder="Search by name" maxLength={100} className="h-11 flex-1" />
          <Button type="submit" variant="ghost" size="icon" className="size-11 shrink-0" aria-label="Search"><Search aria-hidden className="size-5" /></Button>
        </form>
        <Button type="button" variant="ghost" className="h-11 shrink-0 px-2" onClick={() => setOpen(true)}>{active ? `Filters · ${active}` : "Filters"}</Button>
      </div>
      {chips.length > 0 && (
        <ul aria-label="Active choices" className="flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <li key={c.key} className="max-w-full">
              <Link href={c.removeHref} aria-label={`Remove ${c.label}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-11 max-w-full gap-1")}>
                <span className="truncate">{c.label}</span>
                <XIcon aria-hidden className="size-4 shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="mx-auto max-h-[85dvh] overflow-y-auto pb-[env(safe-area-inset-bottom)] md:max-w-lg">
          <SheetHeader><SheetTitle>Filters</SheetTitle></SheetHeader>
          <form action="/content" className="space-y-4 px-4 pb-4">
            {q && <input type="hidden" name="q" value={q} />}
            <fieldset className="space-y-1 text-sm">
              <legend className="text-muted-foreground">Show</legend>
              {kindOptions.map((o) => (
                <label key={o.id} className="flex min-h-11 items-center gap-3">
                  <NativeCheckbox name="kinds" value={o.id} defaultChecked={!kinds || kinds.split(",").includes(o.id)} />
                  {o.label}
                </label>
              ))}
            </fieldset>
            {owners.length > 0 && <Select id="sheet-owner" name="owner" label="Owner" value={owner} options={owners} all="Everyone" />}
            <Select id="sheet-shared" name="shared" label="Shared with" value={shared} options={[{ id: "private", label: "Only the owner" }, { id: "shared", label: "Other people" }]} all="Anyone" />
            <Select id="sheet-days" name="days" label="Not changed for" value={days} options={dayOptions} all="Any time" />
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <NativeCheckbox name="link" value="1" defaultChecked={link === "1"} />
              Has a View Link
            </label>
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

function Select({ id, name, label, value, options, all }: { id: string; name: string; label: string; value: string; options: Option[]; all: string }) {
  return (
    <div className="space-y-1 text-sm">
      <label className="text-muted-foreground" htmlFor={id}>{label}</label>
      <NativeSelect id={id} name={name} defaultValue={value} className="w-full">
        <option value="">{all}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </NativeSelect>
    </div>
  );
}
