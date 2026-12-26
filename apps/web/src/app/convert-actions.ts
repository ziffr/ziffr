"use server";
// Turning one into another (spec 0010, ticket #149; specs 0061 and 0069): a deck from a dashboard or a Snapshot, and a
// Widget or a Snapshot added to a deck. Ziffr makes every such deck, also in the demo, where the core counts it against
// the visit and keeps the decks the demo came with as they are. The core checks the person may open the source, may
// create or change the deck, and sees every Metric copied.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { attemptAsVisitor } from "@/lib/demo-write";
import { addSnapshotToMadeDeck, addWidgetToMadeDeck, makeDeckFromDashboard, makeDeckFromWidget, makeMadeDeckFromSnapshot } from "@ziffr/core/deck-write";
import { RevealNeedsConfirm, revealAsk } from "@ziffr/core/reveal-consent";
import { DeckTooLong, type SectionChoice } from "@ziffr/core/deck-sections";
import { deckTargets } from "@ziffr/core/deck-additions";

/** Makes a new deck from a dashboard's Metrics as they are now and opens it; the core checks the person opens the
 * dashboard, may create and sees every Metric it shows. Where the deck would be too long nothing is made, and the answer lists its Sections to leave out (`leaveOut`, checked by the core). */
export async function makeDeck(sourceId: number, leaveOut: number[] = []) {
  return attemptAsVisitor("convert-actions:makeDeck", async () => openOrAsk(async () => makeDeckFromDashboard(await currentActor(), Number(sourceId), { leaveOut })));
}

/** Makes a deck of a shown Snapshot's kept numbers and opens it, or answers what to leave out as `makeDeck` does. */
export async function makeDeckFromSnapshot(snapshotId: number, leaveOut: number[] = []) {
  return attemptAsVisitor("convert-actions:makeDeckFromSnapshot", async () => openOrAsk(async () => makeMadeDeckFromSnapshot(await currentActor(), Number(snapshotId), { leaveOut })));
}

/** Opens the deck once it is made; one that would have too many slides comes back as its Sections to choose from. */
async function openOrAsk(make: () => Promise<number>): Promise<{ tooLong: { slides: number; sections: SectionChoice[] } }> {
  let made: number;
  try {
    made = await make();
  } catch (e) {
    if (e instanceof DeckTooLong && e.sections.length) return { tooLong: { slides: e.slides, sections: e.sections } };
    throw e;
  }
  return openSlides(made);
}

/** The decks the viewer may add a widget or a Snapshot to, for "Add to deck…". */
export async function deckChoices() {
  return attempt(async () => deckTargets(await currentActor()));
}

/** Adds a shown Snapshot's slides at the end of a deck (or a new one, `deckId` null) and opens it. The core checks both ends. */
export async function addSnapshotToDeck(snapshotId: number, deckId: number | null) {
  return attemptAsVisitor("convert-actions:addSnapshotToDeck", async () => {
    const actor = await currentActor();
    if (deckId === null) return openSlides(await makeMadeDeckFromSnapshot(actor, Number(snapshotId)));
    await addSnapshotToMadeDeck(actor, Number(deckId), Number(snapshotId));
    return openSlides(Number(deckId));
  });
}

/** Adds a widget as a new slide at the end of a deck (or a new one, `deckId` null) and opens it. The core checks the
 * viewer may open the widget, change the deck and see every Metric. */
export async function addToDeck(widgetId: number, deckId: number | null, confirmReveal?: boolean, expectedCount?: number) {
  return attemptAsVisitor("convert-actions:addToDeck", async () => {
    const actor = await currentActor();
    if (deckId === null) return openSlides(await makeDeckFromWidget(actor, Number(widgetId)));
    try {
      await addWidgetToMadeDeck(actor, Number(deckId), Number(widgetId), { confirmReveal: confirmReveal === true, ...(confirmReveal === true && Number.isSafeInteger(expectedCount) ? { expectedCount } : {}) });
    } catch (e) {
      // Someone would newly see the slide's Metrics: the person confirms first (#2949); names only the editor may see.
      if (e instanceof RevealNeedsConfirm) return { reveal: await revealAsk(actor, e) };
      throw e;
    }
    return openSlides(Number(deckId));
  });
}

/** Opens a made deck's slides after making or changing them. */
function openSlides(deckId: number): never {
  revalidatePath("/", "layout");
  redirect(`/decks/${deckId}/slides`);
}
