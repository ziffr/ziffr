import { notFound, redirect } from "next/navigation";
import { promoteHref } from "@/lib/promote";
import { can, Forbidden, Refused } from "@ziffr/core/actor";
import { deckMetricsToShare, readDeck } from "@ziffr/core/deck-read";
import { listDeckTemplates } from "@ziffr/core/deck-templates";
import { DEMO_WORKSPACE_ID } from "@ziffr/core/team";
import { getCanvasData, getGroups, getRawShares, revealedBy } from "@/lib/access";
import { getToday } from "@/lib/data";
import { partFormsFor } from "@ziffr/core/deck-drawing/slides/parts-chart";
import { drawMadeDeck } from "@/decks/slides/made-drawing";
import { countView } from "@/lib/count-view";
import { currentActor, viewerId } from "@/lib/viewer";
import { MadeDeckPage } from "./made-deck-page";

/** The deck page of a deck Ziffr makes. Whoever may only present it goes to the presentation; whoever has no role on it
 * or whose deck is not one Ziffr makes finds nothing, so a deck's existence is not told. */
export default async function MadeDeckSlidesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ slide?: string | string[] }> }) {
  const id = Number((await params).id);
  const actor = await currentActor();
  const read = await readDeck(actor, id).catch((err) => {
    if (err instanceof Forbidden || err instanceof Refused) return null;
    throw err;
  });
  if (!read) notFound();
  if (read.deck.role === "viewer") redirect(`/decks/${id}/present`);
  void countView(actor, { kind: "deck", id });
  // The Themes to choose from: the Workspace's own, as everywhere a Theme is picked. Editors may be Guests, so nobody's
  // id goes with them (rule 3), as in the deck as read (deck-read.ts).
  const viewer = await viewerId();
  const data = await getCanvasData(viewer, []);
  const themes = data.themes.map((t) => ({ ...t, owner_id: "" }));
  // Sharing is the owner's alone: only their browser gets the people, Groups and Shares, as in the slide editor.
  const sharing = read.deck.role === "owner"
    ? { ownerId: viewer, people: data.people, shares: await getRawShares(), groups: await getGroups(), canInvite: can(actor, "manage-members"), reveals: await revealedBy(await deckMetricsToShare(actor, id), viewer) }
    : null;
  // Saving as a Deck Template is the owner's alone, and not in the demo, which makes no deck of this kind. Only the
  // Metrics of this deck go with it, of those the owner sees.
  const listed = new Set(read.deck.description.slides.flatMap((s) => s.metrics));
  const asTemplate = read.deck.role === "owner" && actor.workspaceId !== DEMO_WORKSPACE_ID
    ? { metrics: data.metrics.filter((m) => listed.has(m.id)), existing: (await listDeckTemplates(actor)).filter((t) => t.made && t.owner_id === actor.personId).map(({ id, name, description, slots }) => ({ id, name, description, slots })) }
    : null;
  // Only picks which of the slides sent is selected; anything else selects the first.
  const { slide } = await searchParams;
  // Which Breakdown charts each slide can be switched to: from the numbers this person was sent, Offered ones included.
  const held = { metrics: [...read.data.metrics, ...(read.offered?.metrics ?? [])], breakdowns: { ...read.data.breakdowns, ...read.offered?.breakdowns } };
  const partForms = Object.fromEntries(read.deck.description.slides.map((s) => [s.id, partFormsFor(s, held)]));
  return <MadeDeckPage promote={await promoteHref("deck", id)} partForms={partForms} startSlide={typeof slide === "string" ? slide : undefined} asTemplate={asTemplate} id={id} name={read.deck.name} revision={read.deck.revision} footer={read.deck.footer} themeId={read.deck.themeId} themes={themes} canAddThemes={data.canEditThemes} fontSet={read.deck.fontSet} teamFontSet={data.teamFontSet} description={read.deck.description} drawing={drawMadeDeck(read, await getToday())} leftOut={read.leftOut} offeredGone={read.offeredGone} tooMany={read.tooMany} sharing={sharing} />;
}
