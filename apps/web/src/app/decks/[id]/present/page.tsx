import { notFound, redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { deckView } from "@ziffr/core/page-data";
import { countView } from "@/lib/count-view";
import { followDemoSuccessor } from "@/lib/demo-follow";
import { MADE_DECKS_ON } from "@ziffr/core/made-decks-on";
import { MadePresentation } from "./made-present";

export default async function DeckPresentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ at?: string }> }) {
  const id = Number((await params).id);
  const actor = await currentActor();
  const view = await deckView(actor, id);
  if (!view) await followDemoSuccessor("deck", id, "/present");
  const deck = view?.deck;
  if (!deck) notFound();
  // A deck made with the old editor cannot be presented: its own address says so (and counts the open).
  if (deck.made !== true || !MADE_DECKS_ON) redirect(`/decks/${id}`);
  void countView(actor, { kind: "deck", id });
  // A deck Ziffr makes is read, drawn and presented as such: only the slides this person is sent (spec 0069).
  return <MadePresentation id={id} role={view.role!} start={Number((await searchParams).at) || 0} />;
}
