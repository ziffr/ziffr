// The print page of a deck Ziffr makes (GLOSSARY: Deck, Slide; spec 0069): its slides, one to a page, for the browser to
// print or save as PDF. Visibility: drawn from the core's readDeck alone, so a person gets the slides and numbers they
// may see, as in the presentation. Nothing leads here while made decks are switched off.
import { notFound } from "next/navigation";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { readDeck } from "@ziffr/core/deck-read";
import { drawMadeDeck } from "@/decks/slides/made-drawing";
import { currentActor } from "@/lib/viewer";
import { getToday } from "@/lib/data";
import { PrintSlides } from "./print-slides";

/** The print page of one made deck. While made decks are off, readDeck refuses and there is no such page. */
export default async function DeckPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const read = await readDeck(await currentActor(), id).catch((err) => {
    if (err instanceof Forbidden || err instanceof Refused) return null;
    throw err;
  });
  const drawing = read && drawMadeDeck(read, await getToday());
  if (!read || !drawing) notFound();
  // Someone who may only view has no deck page to go back to.
  return <PrintSlides id={id} name={read.deck.name} drawing={drawing} back={read.deck.role === "viewer" ? "/decks" : `/decks/${id}/slides`} />;
}
