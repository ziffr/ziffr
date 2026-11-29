"use client";
// The "More" menu of a row on the Packs page (spec 0072; GLOSSARY: Pack): a row keeps one main action and everything
// else sits under this, shown below the row. It is a disclosure, not a floating menu: what is under it keeps its place
// in the tab order, and stays on the page while closed, so a form or a dialog opened from it is never lost.
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The look of what a row's menu holds: full width under the row. */
export const MENU_PANEL = "flex w-full min-w-0 flex-wrap items-start justify-end gap-2 border-t border-dashed border-[var(--color-rule)] pt-3";

/** The menu of the row called `name`: the button that opens it and what its panel takes. Escape closes it. */
export function useRowMenu(name: string) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // A dialog opened from the menu is drawn elsewhere on the page: its Escape is its own.
    if (e.key !== "Escape" || !open || e.defaultPrevented || !e.currentTarget.contains(e.target as Node)) return;
    e.stopPropagation();
    setOpen(false);
    trigger.current?.focus();
  };
  const button = (
    <Button ref={trigger} variant="outline" className="size-11 shrink-0" aria-label={`More for ${name}`} aria-expanded={open} aria-controls={id} onKeyDown={onKeyDown} onClick={() => setOpen((was) => !was)}>
      <Ellipsis aria-hidden />
    </Button>
  );
  return { button, panel: { id, hidden: !open, onKeyDown } };
}
