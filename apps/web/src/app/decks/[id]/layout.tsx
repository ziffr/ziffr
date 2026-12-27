// Every page of one Deck (GLOSSARY: Deck, Starter Kit): closed while a Locked Kit holds it.
import { lockedBoardPage } from "@/components/locked-kit";
import { currentActor } from "@/lib/viewer";

/** Shows the closed page instead of the Deck's own pages while a Locked Kit holds it. */
export default async function DeckLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  return (await lockedBoardPage(await currentActor(), "deck", Number((await params).id))) ?? children;
}
