"use client";
// The read-only side panel of a Metric (GLOSSARY: Metric, Calculation Note): its info icon in the page title opens it,
// and it holds how the Metric is defined and how it works. It only frames what the server component passes in: that
// content has already been limited to what this person may see.
import { useState } from "react";
import { Info } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** The info icon and the Sheet it opens; `defaultOpen` shows it at once, as right after a Metric was made. */
export function MetricInfoSheet({ name, title, defaultOpen = false, children }: { name: string; title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger aria-label={`About ${name}`} className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11">
        <Info className="size-4" aria-hidden />
      </SheetTrigger>
      <SheetContent className="max-w-[min(26rem,100vw)] gap-0 p-0">
        <div className="border-b border-border px-5 py-4 pr-12">
          <SheetTitle className="leading-snug [overflow-wrap:anywhere]">{title}</SheetTitle>
          <SheetDescription className="[overflow-wrap:anywhere]">{name}. Read only.</SheetDescription>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-2 text-sm">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
