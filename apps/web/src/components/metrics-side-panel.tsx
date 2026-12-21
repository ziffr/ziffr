"use client";
// The list of Metrics that slides in beside a form (GLOSSARY: Metric, Slide-over): pick one and it goes where the person is
// working, such as into a formula. It dims nothing and keeps the form usable, so several can be picked in a row. One component
// for every place that builds something out of Metrics. It holds no data of its own: the page hands it what the person may use.
import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/** One Metric offered: what is shown, and the small line after it. */
export type PanelMetric = { key: string; name: string; detail?: string };

/** The panel. A press does not take the cursor away from the field; `onPick` gets the key. */
export function MetricsSidePanel({ open, onOpenChange, title = "Metrics", hint, items, onPick, placeholder = "Find a Metric", empty = "{empty}" }: { open: boolean; onOpenChange: (open: boolean) => void; title?: string; hint: string; items: PanelMetric[]; onPick: (key: string) => void; /** Texts for a list of something other than Metrics. */ placeholder?: string; empty?: string }) {
  const [find, setFind] = useState("");
  const shown = items.filter((i) => i.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <Sheet open={open} onOpenChange={onOpenChange} modal={false} disablePointerDismissal>
      <SheetContent backdrop={false} short className="gap-3 p-4">
        <SheetHeader className="p-0 pr-10">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{hint}</SheetDescription>
        </SheetHeader>
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={find} onChange={(e) => setFind(e.target.value)} aria-label={`Find in ${title}`} placeholder={placeholder} className="pl-9 max-md:h-11" />
        </div>
        <ul className="flex min-h-0 flex-col gap-1 overflow-y-auto">
          {shown.map((i) => (
            <li key={i.key}>
              <Button type="button" variant="ghost" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(i.key)} className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal">
                <span className="min-w-0 break-words">{i.name}{i.detail && <span className="block text-xs font-normal text-muted-foreground">{i.detail}</span>}</span>
              </Button>
            </li>
          ))}
          {shown.length === 0 && <li className="p-2 text-sm text-muted-foreground">{empty}</li>}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
