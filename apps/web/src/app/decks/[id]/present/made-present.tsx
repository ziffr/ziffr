import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { readDeck } from "@ziffr/core/deck-read";
import { DownloadDeck } from "@/decks/file/download-deck";
import { drawMadeDeck } from "@/decks/slides/made-drawing";
import { currentActor } from "@/lib/viewer";
import { getToday } from "@/lib/data";
import { Presenter } from "./presenter";

/** Present for a deck Ziffr makes: the slides this person is sent, drawn on the server by the one renderer. Someone who
 * may only present has no deck page to go back to, so they go to the list. */
export async function MadePresentation({ id, role, start }: { id: number; role: string; start: number }) {
  const read = await readDeck(await currentActor(), id).catch((err) => {
    if (err instanceof Forbidden || err instanceof Refused) return null;
    throw err;
  });
  const drawing = read && drawMadeDeck(read, await getToday());
  if (!read || !drawing) notFound();
  return <Presenter name={read.deck.name} drawing={drawing} start={start} back={role === "viewer" ? "/decks" : `/decks/${id}/slides`} actions={
    <>
      <Link href={`/decks/${id}/print`} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-white/10 px-4 text-sm font-medium text-white no-underline hover:bg-white/20">PDF</Link>
      <DownloadDeck id={id} className="shrink-0 rounded-full bg-white/10 px-4 text-white hover:bg-white/20" />
    </>
  } />;
}
