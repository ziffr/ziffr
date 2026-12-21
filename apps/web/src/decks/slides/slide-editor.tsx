"use client";
// The slide editor of a deck Ziffr makes (GLOSSARY: Deck, Slide; spec 0069): a rail of all Slides in small, one of them
// selected and edited large (slide-card.tsx), and Previous and Next. It holds only which slide is selected: what was
// typed stays in the page, so switching slides loses nothing. The selection is kept in the address (?slide=id).
import { ChevronLeft, ChevronRight, EyeOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SlideCard, type EditedSlide, type SlideEdit } from "@/decks/slides/slide-card";
import { SlideView } from "@/decks/slides/slide-view";
import { TYPE_WORDS } from "@/decks/slides/type-words";
import type { DeckDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import type { PartForm } from "@ziffr/core/deck-drawing/slides/parts-chart";

/** Where an arrow key already means something: a field, a menu, a dialog. */
const OWN_ARROWS = 'input, textarea, select, [contenteditable="true"], [role="menu"], [role="listbox"], [role="dialog"], [role="alertdialog"], [role="radiogroup"], [role="tablist"], [role="slider"]';

/** All slides of the deck and the selected one with its fields. `start` is the slide the address names, if it does. */
export function SlideEditor({ slides, edits, drawing, start, partForms, onChange }: {
  slides: EditedSlide[];
  edits: Record<string, SlideEdit>;
  drawing: DeckDrawing | null;
  start?: string;
  /** The Breakdown charts each slide can be switched to. */
  partForms?: Record<string, PartForm[]>;
  onChange: (slideId: string, change: Partial<SlideEdit>) => void;
}) {
  const [picked, setPicked] = useState(start);
  // A slide the address names and the deck no longer has falls back to the first one.
  const at = Math.max(0, slides.findIndex((s) => s.id === picked));
  const slide = slides[at];
  const current = useRef<HTMLButtonElement>(null);

  const pick = (index: number) => {
    const next = slides[Math.min(slides.length - 1, Math.max(0, index))];
    if (!next) return;
    setPicked(next.id);
    const url = new URL(window.location.href);
    url.searchParams.set("slide", next.id);
    window.history.replaceState(window.history.state, "", url);
  };

  // The rail scrolls inside itself to show all of the selected slide; the page stays where it is. It looks again when
  // the rail or its list changes size, as neither may have its size yet when the page loads with ?slide=.
  useEffect(() => {
    const item = current.current;
    const rail = item?.closest<HTMLElement>("[data-rail]");
    if (!item || !rail) return;
    const show = () => {
      const [i, r] = [item.getBoundingClientRect(), rail.getBoundingClientRect()];
      if (i.top < r.top) rail.scrollTop -= r.top - i.top + 8;
      else if (i.bottom > r.bottom) rail.scrollTop += i.bottom - r.bottom + 8;
      if (i.left < r.left) rail.scrollLeft -= r.left - i.left + 8;
      else if (i.right > r.right) rail.scrollLeft += i.right - r.right + 8;
    };
    show();
    const sized = new ResizeObserver(show);
    sized.observe(rail);
    if (rail.firstElementChild) sized.observe(rail.firstElementChild);
    return () => sized.disconnect();
  }, [at]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!step || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as Element | null;
      // Up and down scroll the page where it has something to scroll, so only left and right step there.
      if (target?.closest?.(OWN_ARROWS) || document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !target?.closest?.("[data-rail]")) return;
      e.preventDefault();
      pick(at + step);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (!slide) return null;
  const drawnOf = (id: string) => drawing?.slides.find((d) => d.id === id && !d.part) ?? null;
  const nameOf = (s: EditedSlide) => TYPE_WORDS[s.type as keyof typeof TYPE_WORDS] ?? s.type;

  return (
    <div className="grid grid-cols-1 overflow-hidden rounded-[var(--radius-card)] border border-border bg-card max-md:mb-20 lg:h-[max(30rem,calc(100dvh-19.5rem))] lg:grid-cols-[10rem_minmax(0,1fr)] xl:grid-cols-[11rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      <nav aria-label="Slides" data-rail className="min-h-0 min-w-0 overflow-x-auto border-b border-border lg:overflow-x-hidden lg:overflow-y-auto lg:border-r lg:border-b-0">
        <ol className="flex w-max gap-2 p-3 lg:w-auto lg:flex-col lg:gap-1 lg:p-2">
          {slides.map((s, i) => {
            const drawn = drawnOf(s.id);
            const hidden = edits[s.id]!.hidden;
            const chosen = i === at;
            return (
              <li key={s.id}>
                <Button ref={chosen ? current : undefined} type="button" variant="ghost" aria-current={chosen ? "true" : undefined} onClick={() => pick(i)} className={`grid h-auto w-32 justify-stretch gap-1.5 p-1.5 text-left font-normal whitespace-normal lg:w-full ${chosen ? "bg-muted hover:bg-muted" : "hover:bg-muted/60"}`}>
                  <span aria-hidden className={`block overflow-hidden rounded-sm border transition-[box-shadow,border-color] ${chosen ? "border-primary ring-2 ring-primary" : "border-border"} ${hidden ? "opacity-40" : ""}`}>
                    {drawn && drawing ? <span className="pointer-events-none block [&_a]:no-underline" inert><SlideView slide={drawn} look={drawing.look} /></span> : <span className="block aspect-video bg-muted" />}
                  </span>
                  <span className={`flex min-w-0 items-center gap-1 text-xs ${chosen ? "font-semibold" : "text-muted-foreground"}`}>
                    <span className="truncate">{i + 1}. {nameOf(s)}</span>
                    {hidden && <><EyeOff aria-hidden className="ml-auto size-3.5 shrink-0" /><span className="sr-only">Hidden</span></>}
                  </span>
                </Button>
              </li>
            );
          })}
        </ol>
      </nav>
      <SlideCard
        key={slide.id}
        number={at + 1}
        typeName={nameOf(slide)}
        slide={slide}
        edit={edits[slide.id]!}
        drawn={drawnOf(slide.id)}
        look={drawing?.look ?? null}
        partForms={partForms?.[slide.id]}
        onChange={(change) => onChange(slide.id, change)}
        toolbar={
          <div role="group" aria-label="Step through the slides" className="flex items-center justify-center gap-2">
            <Button type="button" variant="ghost" className="min-h-11" disabled={at === 0} onClick={() => pick(at - 1)}><ChevronLeft aria-hidden /> Previous</Button>
            <span aria-live="polite" className="min-w-16 text-center text-sm text-muted-foreground tabular-nums">{at + 1} of {slides.length}</span>
            <Button type="button" variant="ghost" className="min-h-11" disabled={at === slides.length - 1} onClick={() => pick(at + 1)}>Next <ChevronRight aria-hidden /></Button>
          </div>
        }
      />
    </div>
  );
}
