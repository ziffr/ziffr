"use server";
// Decks (GLOSSARY: Deck, Share): thin calls into the core (@ziffr/core/decks). A deck's owner and its Editors change
// it; Viewers only present it. In the demo (spec 0051, ticket 10) a visitor makes, changes and deletes decks of their own:
// each change runs in `attemptAsVisitor` (the write budget, the visit's scope), and the core checks the words and the size.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import * as decks from "@ziffr/core/decks";
import { deckShareGaps } from "@ziffr/core/deck-snapshots";
import { attempt } from "@/lib/action-result";
import { recordDeckExport } from "@ziffr/core/audit-log";
import { attemptAsVisitor } from "@/lib/demo-write";

/** Notes in the Audit Log that the person exported the deck; the file itself is made in the browser. */
export async function noteDeckExport(id: number, format: "pptx" | "pdf") {
  await recordDeckExport(await currentActor(), Number(id), format === "pdf" ? "pdf" : "pptx");
}

/** Who will not see which of the deck's Snapshot Parts, for its owner's share panel (spec 0061). */
export async function deckShareLeftOut(id: number) {
  return attempt(async () => deckShareGaps(await currentActor(), Number(id)));
}

/** The deck's owner deletes it; the core refuses anyone else. */
export async function deleteDeck(id: number) {
  return attemptAsVisitor("deck-actions:deleteDeck", async () => {
    await decks.deleteDeck(await currentActor(), Number(id));
    revalidatePath("/decks");
    return { ok: true as const };
  });
}
