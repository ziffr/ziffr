"use client";
// The shared pieces of Ziffr's live look editors (GLOSSARY: App Look, Theme; spec 0121): the side panel (a bottom panel on a
// phone) that sits over the real screen without dimming it, and the collapsible group of controls. The App Look editor
// uses them now; the App Content editor (the Theme's editor for dashboards and decks) takes the same ones.
import * as React from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The panel: a header with Close, a scrolling body and a footer for Save. It never dims the page behind it, so the draft is seen true. */
export const LookPanel = React.forwardRef<HTMLElement, { label: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode }>(function LookPanel({ label, onClose, children, footer }, ref) {
  return (
    <aside
      ref={ref}
      aria-label={label}
      data-look-panel
      className="fixed z-[var(--z-popup)] flex min-w-0 flex-col overflow-hidden border border-border bg-popover text-sm text-popover-foreground shadow-[var(--shadow-card)] max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[min(50dvh,var(--overlay-sheet-height))] max-sm:rounded-t-[var(--radius-card)] sm:inset-y-0 sm:right-0 sm:w-[min(var(--overlay-sheet),100vw)]"
    >
      <div className="flex items-center gap-2 border-b border-border p-2 pl-3">
        <h2 className="min-w-0 flex-1 text-base font-semibold">{label}</h2>
        <Button type="button" variant="ghost" onClick={onClose} className="size-11 shrink-0 p-0"><X aria-hidden /><span className="sr-only">Close without saving</span></Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-3">{children}</div>
      <div className="flex items-center gap-2 border-t border-border p-2">{footer}</div>
    </aside>
  );
});

/** One group of controls under a heading that opens and closes; `flag` is a short warning beside the heading. */
export function LookGroupSection({ label, hint, open, onToggle, flag, children }: { label: string; hint: string; open: boolean; onToggle: () => void; flag?: string | null; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="rounded-[var(--radius-card)] border border-border">
      <Button type="button" variant="ghost" aria-expanded={open} onClick={onToggle} className="min-h-11 w-full justify-between gap-2 px-3 font-medium">
        <span>{label}{flag && <span className="ml-2 text-xs font-normal text-destructive">{flag}</span>}</span>
        <span aria-hidden className="text-muted-foreground">{open ? "−" : "+"}</span>
      </Button>
      {open && <div className={cn("flex flex-col gap-1 border-t border-border p-1.5")}><p className="px-1.5 text-xs text-muted-foreground">{hint}</p>{children}</div>}
    </section>
  );
}
