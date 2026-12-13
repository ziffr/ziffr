// The page the PDF service opens (GLOSSARY: Print Pass, Deck, Slide; ticket #2732, ADR 0022): a deck's slides, one to a
// page, and nothing else. Visibility: no session is read here. The only way in is a Print Pass in a request header, taken
// once by the core, which reads the deck again as that person. It has no button, no form and no server action, so the
// pass grants nothing but this one drawing. The proxy answers 404 for this path (docker/compose.yml).
import { cache } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { takeDeckPrintPass } from "@ziffr/core/deck-pdf";
import { drawMadeDeckFile } from "@/decks/slides/made-drawing";
import { slideFontsHrefs } from "@/decks/slides/fonts";
import { PRINT_CSS } from "@/decks/slides/print-css";
import { SlideView } from "@/decks/slides/slide-view";

// Once per request: the title and the page ask together, and a pass works only once.
const takeFor = cache(async (id: number) => takeDeckPrintPass((await headers()).get("x-ziffr-print-pass"), id));

/** The deck's name, so that the PDF carries it as its title. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const taken = await takeFor(Number((await params).id));
  return { robots: { index: false, follow: false }, ...(taken ? { title: taken.read.deck.name } : {}) };
}

/** The slides for one Print Pass; without one there is no such page. */
export default async function PrintPassPage({ params }: { params: Promise<{ id: string }> }) {
  const taken = await takeFor(Number((await params).id));
  const drawing = taken && drawMadeDeckFile(taken.read, taken.today);
  if (!drawing) notFound();
  return (
    <div data-deck-print>
      {slideFontsHrefs(drawing.look.fonts).map((href) => <link key={href} rel="stylesheet" href={href} />)}
      <style>{PRINT_CSS}</style>
      {drawing.slides.map((slide) => (
        <div key={`${slide.id}.${slide.part ?? 0}`} data-print-page>
          <SlideView slide={slide} look={drawing.look} />
        </div>
      ))}
    </div>
  );
}
