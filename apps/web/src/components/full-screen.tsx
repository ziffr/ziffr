"use client";
// GLOSSARY: Widget, Analysis Canvas. One button and one full-viewport view for anything drawn on a page: an Analysis chart ("Full screen")
// and every Widget ("Maximise"). The view draws the same thing again at the size of the screen, not a scaled copy of the small one.
// It shows exactly what the page already shows: the caller passes in the element it already has, so nothing more is fetched and
// nothing is shown that the person could not see before. The dialog is the app's own (focus is kept inside, Escape closes, focus
// returns to the button); the button is left out of print and of anything that is not a page you work on (deck slides, Previews).
import { useState, type ReactNode } from "react";
import { Maximize2, X } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** A button that opens `children` over the whole viewport; `children` are drawn only while it is open. */
export function FullScreenButton({ label = "Full screen", name, children, className }: { /** The button's word: "Full screen" for a chart, "Maximise" for a widget. */ label?: "Full screen" | "Maximise"; /** What is shown, in the person's words (a title); said after the label for a screen reader and as the view's title. */ name: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const said = name ? `${label}: ${name}` : label;
  return (
    <>
      <button
        type="button"
        aria-label={said}
        title={label}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        onMouseDown={(e) => e.stopPropagation()}
        className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-md:size-11 print:hidden", className)}
      >
        <Maximize2 aria-hidden className="size-4" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          // The whole viewport on any screen; the page behind does not scroll sideways because this view does not either.
          className="inset-0 top-0 left-0 h-dvh w-screen max-w-none translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)] gap-2 overflow-hidden rounded-none p-3 sm:max-w-none sm:p-4"
          onContextMenu={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2">
            <DialogTitle className="min-w-0 flex-1 truncate text-base leading-normal">{name || label}</DialogTitle>
            <DialogClose aria-label="Close" className="inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              <X aria-hidden className="size-5" />
            </DialogClose>
          </div>
          <div className="min-h-0 min-w-0 overflow-y-auto overflow-x-hidden">{open && children}</div>
        </DialogContent>
      </Dialog>
    </>
  );
}
