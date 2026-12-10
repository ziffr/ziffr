"use server";
// The download of a deck Ziffr makes (GLOSSARY: Deck, Slide, Share; spec 0069): what the browser writes the .pptx from.
// Whoever may open the deck may download it, Viewers included. There is no download through a View Link: this needs a
// signed-in person.
import { Forbidden } from "@ziffr/core/actor";
import { recordDeckExport } from "@ziffr/core/audit-log";
import { readDeck } from "@ziffr/core/deck-read";
import { MADE_DECKS_ON } from "@ziffr/core/made-decks-on";
import { FONT_SET, type DeckFileKind } from "@/decks/file/write-deck-file";
import { drawMadeDeckFile } from "@/decks/slides/made-drawing";
import { attempt } from "@/lib/action-result";
import { getToday } from "@/lib/data";
import { SITE_URL } from "@/lib/sign-in";
import { currentActor } from "@/lib/viewer";

/** The drawing of a deck in the fonts of one kind of file, and the download noted in the Audit Log. Visibility: drawn
 * from `readDeck`'s answer for a file (offered numbers as `beyond`, like a View Link) to this person alone, so it holds no slide or number they are not sent. */
export async function readDeckForFile(id: number, kind: DeckFileKind) {
  return attempt(async () => {
    // The kind comes from a browser: only the three there are.
    if (!MADE_DECKS_ON || !Number.isSafeInteger(id) || typeof kind !== "string" || !Object.hasOwn(FONT_SET, kind)) throw new Forbidden();
    const actor = await currentActor();
    const read = await readDeck(actor, id, { forFile: true });
    const drawing = drawMadeDeckFile(read, await getToday(), { fonts: FONT_SET[kind], address: SITE_URL, plain: kind === "plain" });
    if (!drawing) throw new Forbidden();
    await recordDeckExport(actor, id, "pptx");
    return { name: read.deck.name, drawing, address: SITE_URL };
  });
}
