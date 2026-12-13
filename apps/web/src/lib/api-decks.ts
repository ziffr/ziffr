// What the deck endpoints share (ticket #2732; GLOSSARY: Deck, Slide): the deck of a key's creator drawn as their own
// PowerPoint file is, its slides' words, and the refusals in words. Visibility: the core's readDeckWithKey decides what
// is in it; this draws that answer and reads nothing else, so the words and the file hold the same slides and numbers.
import { Refused, type KeyActor } from "@ziffr/core/actor";
import { DECK_FILE_MAX_BYTES, DeckFileLimit, assertDeckFileRoom, readDeckWithKey, recordDeckFileWithKey } from "@ziffr/core/api-decks";
import type { DeckDrawing, SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { flatten, type TextBody } from "@ziffr/core/deck-drawing/objects";
import { deckFileName } from "@/decks/file/file-name";
import { FONT_SET, writeDeckFile } from "@/decks/file/write-deck-file";
import { drawMadeDeckFile } from "@/decks/slides/made-drawing";
import { apiError } from "@/lib/api";
import { SITE_URL } from "@/lib/sign-in";

const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

const lines = (body: TextBody): string[] => body.paras.map((p) => p.runs.map((r) => r.t).join("").trim()).filter(Boolean);

// The furniture every slide carries (where it stands in the deck, its number, its footer): no part of what a slide says.
const FURNITURE = new Set(["tracker", "page", "footer"]);

/** The words of one drawn slide under its headline, in the order they are drawn: text, the labels of its charts and the
 * rows of its tables. */
export function slideWords(slide: SlideDrawing): string[] {
  return flatten(slide.objects).flatMap((o) => {
    if ("role" in o && o.role && FURNITURE.has(o.role)) return [];
    if (o.type === "text") return o.placeholder ? [] : lines(o.body);
    if (o.type === "shape") return o.body ? lines(o.body) : [];
    if (o.type === "table") return o.rows.map((r) => r.cells.map((c) => lines(c.body).join(" ")).join(" | "));
    return [];
  });
}

async function drawn(actor: KeyActor, id: number): Promise<{ name: string; today: string; leftOut: number; drawing: DeckDrawing }> {
  const { read, today } = await readDeckWithKey(actor, id);
  const drawing = drawMadeDeckFile(read, today, { fonts: FONT_SET.powerpoint, address: SITE_URL });
  if (!drawing?.slides.length) throw new Refused("This deck has no slide you can be given.");
  return { name: read.deck.name, today, leftOut: read.leftOut, drawing };
}

/** One deck as GET /decks/{id} answers it: the words of the slides its file would hold, as they are written today. */
export async function deckWords(actor: KeyActor, req: Request, id: number) {
  const { name, today, leftOut, drawing } = await drawn(actor, id);
  return {
    id, name, asOf: today, url: new URL(`/decks/${id}`, req.url).toString(), slidesLeftOut: leftOut,
    slides: drawing.slides.map((s, i) => ({ number: i + 1, headline: s.headline, words: slideWords(s) })),
  };
}

/** One deck as a PowerPoint file, inside the answer: written by the code the member's own download uses, and recorded in
 * the Audit Log before it is sent. No picture is turned into another kind here, so an SVG logo is left out. */
export async function deckPowerPoint(actor: KeyActor, id: number) {
  await assertDeckFileRoom(actor);
  const { name, leftOut, drawing } = await drawn(actor, id);
  const bytes = await writeDeckFile(drawing, { kind: "powerpoint", title: name, address: SITE_URL });
  if (bytes.byteLength > DECK_FILE_MAX_BYTES) throw new Refused("This deck's file is too large to hand over here. Download it in Ziffr.");
  await recordDeckFileWithKey(actor, { id, name });
  return { id, name, fileName: deckFileName(name, "powerpoint"), mimeType: PPTX, size: bytes.byteLength, slidesLeftOut: leftOut, data: Buffer.from(bytes).toString("base64") };
}

/** Turns what a deck call is refused with into an answer: used-up files are 429, a reason about the deck is 422, and
 * anything else goes on to keyRoute (a deck the creator may not open stays "not found"). */
export async function deckAnswer(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof DeckFileLimit) return apiError("rate_limited", e.message, { "retry-after": "3600" });
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    throw e;
  }
}
