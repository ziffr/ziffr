// GLOSSARY: Widget, Analysis Canvas, Maximise. One full-viewport view for anything drawn on a page: an Analysis chart (its "Full screen"
// button) and every Widget ("Maximise" in the card's ⋯ menu). The view draws the same thing again at the size of the screen, not a scaled
// copy of the small one. It shows exactly what the page already shows: the caller passes in the element it already has, so nothing more is
// fetched and nothing is shown that the person could not see before. The dialog is the app's own (focus is kept inside, Escape closes,
// focus returns to the button that opened it); the buttons are left out of print and of anything that is not a page you work on (deck
// slides, Previews).
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { Maximize2, MoreHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/** The view over the whole viewport; `children` are drawn only while it is open. Focus goes back to `returnFocus` on close. */
export function FullScreenDialog({ open, onOpenChange, name, children, returnFocus }: { open: boolean; onOpenChange: (open: boolean) => void; /** The view's title, in the person's words. */ name: string; children: ReactNode; returnFocus?: RefObject<HTMLElement | null> }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        finalFocus={returnFocus}
        // The whole viewport on any screen; one column that may shrink, so a long title truncates instead of widening the view; the page behind does not scroll sideways because this view does not either.
        className="inset-0 top-0 left-0 h-dvh w-screen max-w-none translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)] grid-cols-[minmax(0,1fr)] gap-2 overflow-hidden rounded-none p-3 sm:max-w-none sm:p-4"
        onContextMenu={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2">
          <DialogTitle className="min-w-0 flex-1 truncate text-base leading-normal">{name}</DialogTitle>
          <DialogClose aria-label="Close" className="inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
            <X aria-hidden className="size-5" />
          </DialogClose>
        </div>
        <div className="min-h-0 min-w-0 overflow-y-auto overflow-x-hidden">{open && children}</div>
      </DialogContent>
    </Dialog>
  );
}

/** An Analysis chart's "Full screen" button. */
export function FullScreenButton({ name, children, className }: { /** What is shown, in the person's words (a title); said after "Full screen" for a screen reader and as the view's title. */ name: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={name ? `Full screen: ${name}` : "Full screen"}
        title="Full screen"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        onMouseDown={(e) => e.stopPropagation()}
        className={cn("shrink-0 text-muted-foreground max-md:size-11 print:hidden", className)}
      >
        <Maximize2 aria-hidden className="size-4" />
      </Button>
      <FullScreenDialog open={open} onOpenChange={setOpen} name={name || "Full screen"}>{children}</FullScreenDialog>
    </>
  );
}

/** The ⋯ menu of a Widget card that has no other menu (a View Link): its one entry is "Maximise". */
export function MaximiseMenu({ name, children, className }: { /** The card's title. */ name: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger ref={trigger} render={<Button type="button" variant="ghost" size="icon-sm" aria-label={`Options for ${name}`} className={cn("shrink-0 text-muted-foreground max-md:size-11 pointer-coarse:size-11 print:hidden", className)} />}>
          <MoreHorizontal aria-hidden className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem className="max-md:min-h-11 pointer-coarse:min-h-11" onClick={() => setTimeout(() => setOpen(true), 0)}><Maximize2 aria-hidden /> Maximise</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FullScreenDialog open={open} onOpenChange={setOpen} name={name} returnFocus={trigger}>{children}</FullScreenDialog>
    </>
  );
}
