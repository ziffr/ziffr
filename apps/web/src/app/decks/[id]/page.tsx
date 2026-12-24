import { notFound, redirect } from "next/navigation";
import { promoteHref } from "@/lib/promote";
import { can } from "@ziffr/core/actor";
import { RequestAccess } from "@/components/who-can-see";
import { getCanvasData, getGroups, getRawShares, revealedBy } from "@/lib/access";
import { currentActor, viewerId } from "@/lib/viewer";
import { deckView } from "@ziffr/core/page-data";
import { countView } from "@/lib/count-view";
import { deckMetricsToShare, readOldDeck } from "@ziffr/core/deck-read";
import { followDemoSuccessor } from "@/lib/demo-follow";
import { MADE_DECKS_ON } from "@ziffr/core/made-decks-on";
import { Empty } from "@/components/ui/empty";
import { OldDeckWords } from "@/decks/old-deck-words";
import { OldDeckActions } from "./old-deck-actions-bar";

/** A deck's own address. A deck Ziffr makes goes on to its page; one made with the old editor says so here and lists
 * its typed words, as far as this person may read them. */
export default async function DeckPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const actor = await currentActor();
  // Only decks of this workspace exist here; another workspace's deck ids and owners stay unknown.
  const view = await deckView(actor, id);
  if (!view) { await followDemoSuccessor("deck", id); notFound(); }
  const { role, deck } = view;
  if (!role || !deck) {
    return (
      <Empty className="border p-8 text-sm">
        <p className="font-medium">This deck isn&rsquo;t shared with you</p>
        <RequestAccess type="deck" id={id} owner={view.ownerFirstName ?? "the owner"} />
      </Empty>
    );
  }
  // A deck Ziffr makes has a page of its own, which a phone does well (spec 0069).
  if (deck.made === true && MADE_DECKS_ON) redirect(role === "viewer" ? `/decks/${id}/present` : `/decks/${id}/slides`);
  void countView(actor, { kind: "deck", id });
  const old = await readOldDeck(actor, id);
  // Sharing is the owner's alone: only their browser gets the people, Groups and Shares.
  let sharing = null;
  if (role === "owner") {
    const viewer = await viewerId();
    const [data, shares, groups, toShare] = await Promise.all([getCanvasData(viewer, []), getRawShares(), getGroups(), deckMetricsToShare(actor, id)]);
    sharing = { ownerId: deck.owner_id, people: data.people, shares, groups, canInvite: can(actor, "manage-members"), reveals: await revealedBy(toShare, deck.owner_id) };
  }
  return (
    <div className="layout-reading">
      <OldDeckActions promote={await promoteHref("deck", id)} id={id} name={old.name} canMake={can(actor, "create")} sharing={sharing} />
      <OldDeckWords name={old.name} slides={old.slides} left={old.left} />
    </div>
  );
}
