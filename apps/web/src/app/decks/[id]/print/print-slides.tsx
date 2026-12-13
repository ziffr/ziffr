"use client";
// The slides of a deck Ziffr makes, laid out for paper (GLOSSARY: Deck, Slide; spec 0069): on screen one under the
// other, in print one to a page of 13.333 by 7.5 inches and nothing else of the page around them. The browser makes the
// PDF, with the words as text. It writes nothing but the Audit Log's note that the deck was exported.
import Link from "next/link";
import { useEffect } from "react";
import { noteDeckExport } from "@/app/deck-actions";
import { Button } from "@/components/ui/button";
import { slideFontsHrefs } from "@/decks/slides/fonts";
import { PRINT_CSS } from "@/decks/slides/print-css";
import { SlideView } from "@/decks/slides/slide-view";
import type { DeckDrawing } from "@ziffr/core/deck-drawing/draw-deck";

/** The deck on paper, with the button that prints it. */
export function PrintSlides({ id, name, drawing, back }: { id: number; name: string; drawing: DeckDrawing; back: string }) {
  // For the Audit Log, however printing was started. A note that fails stops nobody, and a browser does not say whether
  // the print was cancelled.
  useEffect(() => {
    const note = () => { noteDeckExport(id, "pdf").catch(() => {}); };
    window.addEventListener("beforeprint", note);
    return () => window.removeEventListener("beforeprint", note);
  }, [id]);
  // The lines were broken by the deck's fonts, so printing waits for them.
  const print = () => void document.fonts.ready.then(() => window.print());
  return (
    <div data-deck-print>
      {slideFontsHrefs(drawing.look.fonts).map((href) => <link key={href} rel="stylesheet" href={href} />)}
      <style>{PRINT_CSS}</style>
      <div className="mb-5 flex flex-wrap items-center gap-3 border-b border-border pb-4">
        <h1 className="min-w-0 flex-1 basis-60 truncate text-xl">{name}</h1>
        <Link href={back} className="inline-flex min-h-11 items-center px-2 text-sm">Back</Link>
        <Button onClick={print} disabled={!drawing.slides.length} className="min-h-11">Print or save as PDF</Button>
        <p className="basis-full text-sm text-muted-foreground">Choose Save as PDF where your browser asks for a printer. If the paper is not set for you, choose landscape.</p>
      </div>
      {drawing.slides.map((slide) => (
        <div key={`${slide.id}.${slide.part ?? 0}`} data-print-page className="mx-auto mb-4 max-w-4xl border border-[var(--border)]">
          <SlideView slide={slide} look={drawing.look} />
        </div>
      ))}
    </div>
  );
}
