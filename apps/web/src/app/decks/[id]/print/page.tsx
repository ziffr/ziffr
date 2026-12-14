// The print page of a deck Ziffr makes (GLOSSARY: Deck, Slide; spec 0069): its slides, one to a page, for the browser to
// print or save as PDF. Visibility: drawn from the core's readDeck alone, so a person gets the slides and numbers they
// may see, as in the presentation, except that an Offered Metric is read as `beyond` (a file leaves Ziffr, spec 0100 decision 9).
import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { readDeck } from "@ziffr/core/deck-read";
import { drawMadeDeckFile } from "@/decks/slides/made-drawing";
import { currentActor } from "@/lib/viewer";
import { getToday } from "@/lib/data";
import { PrintSlides } from "./print-slides";

// Visibility: null wherever readDeck refuses, so neither the page nor its title tells of a deck.
const readFor = cache(async (id: number) => readDeck(await currentActor(), id, { forFile: true }).catch((err) => {
  if (err instanceof Forbidden || err instanceof Refused) return null;
  throw err;
}));

/** The deck's name as the page's title: a browser offers it as the name of the saved PDF. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const read = await readFor(Number((await params).id));
  return read ? { title: read.deck.name } : {};
}

/** The print page of one made deck. Where readDeck refuses, there is no such page. */
export default async function DeckPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const read = await readFor(id);
  const drawing = read && drawMadeDeckFile(read, await getToday());
  if (!read || !drawing) notFound();
  // Someone who may only view has no deck page to go back to.
  return <PrintSlides id={id} name={read.deck.name} drawing={drawing} back={read.deck.role === "viewer" ? "/decks" : `/decks/${id}/slides`} />;
}
