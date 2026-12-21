"use client";
// The small controls that keep the top of the Metrics list short (GLOSSARY: Metric): a pill for each filter on a wide screen,
// Filters in a sheet on a phone, and the colour legend behind an ⓘ. The page hands them its own links, already checked; they only open and close.
import { ChevronDown, Info, ListFilter } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** The Filters button with its count; opens `children` (the page's filter links and the sort) in a bottom sheet. */
export function FiltersSheet({ count, shown, children }: { count: number; shown: number; children: React.ReactNode }) {
  return (
    <Sheet>
      <SheetTrigger render={<Button type="button" variant="outline" className="h-11 shrink-0 md:hidden" />}>
        <ListFilter aria-hidden /> Filters{count > 0 && <span className="fig rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{count}</span>}
      </SheetTrigger>
      <SheetContent short className="gap-4 p-4">
        <SheetHeader className="p-0">
          <SheetTitle>Filters and order</SheetTitle>
          <SheetDescription>Each choice shows the list again with it applied.</SheetDescription>
        </SheetHeader>
        {children}
        <p className="text-xs text-muted-foreground">{shown} {shown === 1 ? "Metric" : "Metrics"} listed now.</p>
      </SheetContent>
    </Sheet>
  );
}

/** A filter as a pill: its name (with how many choices are on) opens a list of choices, each a link the page already checked. */
export function FilterMenu({ label, on, children }: { label: string; on: number; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" variant="outline" className={cn("h-9 rounded-full px-3.5", on > 0 && "border-primary")} />}>
        {label}{on > 0 && <span className="fig rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{on}</span>}<ChevronDown aria-hidden className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-80 w-64 gap-0 overflow-y-auto p-1">{children}</PopoverContent>
    </Popover>
  );
}

/** An ⓘ that opens a short explanation. */
export function Hint({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" variant="ghost" size="icon" aria-label={label} className="size-11 shrink-0 text-muted-foreground md:size-9" />}><Info aria-hidden /></PopoverTrigger>
      <PopoverContent align="end" className="w-72 text-sm">{children}</PopoverContent>
    </Popover>
  );
}
