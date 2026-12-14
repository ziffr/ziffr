// What the deck endpoints share (ticket #2732; GLOSSARY: Deck, Slide): the deck of a key's creator drawn as their own
// PowerPoint file is, its slides' words, its PDF from the core, and the refusals in words. Visibility: the core's readDeckWithKey decides what
// is in it; this draws that answer and reads nothing else, so the words and the file hold the same slides and numbers.
import { Refused, type KeyActor } from "@ziffr/core/actor";
import { DECK_FILE_MAX_BYTES, DeckFileLimit, claimDeckFile, readDeckWithKey, recordDeckFileWithKey } from "@ziffr/core/api-decks";
import type { ReadDeck } from "@ziffr/core/deck-read";
import { DECK_PDF_NOT_AVAILABLE, deckPdf, deckPdfAvailable, DeckPdfBusy } from "@ziffr/core/deck-pdf";
import type { DeckDrawing, SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { flatten, type TextBody } from "@ziffr/core/deck-drawing/objects";
import { deckFileName, deckPdfName } from "@/decks/file/file-name";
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

function drawn({ read, today }: { read: ReadDeck; today: string }): { name: string; today: string; leftOut: number; drawing: DeckDrawing } {
  const drawing = drawMadeDeckFile(read, today, { fonts: FONT_SET.powerpoint, address: SITE_URL });
  if (!drawing?.slides.length) throw new Refused("This deck has no slide you can be given.");
  return { name: read.deck.name, today, leftOut: read.leftOut, drawing };
}

/** One deck as GET /decks/{id} answers it: the words of the slides its file would hold, as they are written today. */
export async function deckWords(actor: KeyActor, req: Request, id: number) {
  const { name, today, leftOut, drawing } = drawn(await readDeckWithKey(actor, id));
  return {
    id, name, asOf: today, url: new URL(`/decks/${id}`, req.url).toString(), slidesLeftOut: leftOut,
    slides: drawing.slides.map((s, i) => ({ number: i + 1, headline: s.headline, words: slideWords(s) })),
  };
}

/** One deck as a PowerPoint file, inside the answer: written by the code the member's own download uses, and recorded in
 * the Audit Log before it is sent. No picture is turned into another kind here, so an SVG logo is left out. */
export async function deckPowerPoint(actor: KeyActor, id: number) {
  // A deck they may not open costs nothing; from here on the building counts, whether or not its file can be handed over.
  const read = await readDeckWithKey(actor, id);
  await claimDeckFile(actor);
  const { name, leftOut, drawing } = drawn(read);
  const bytes = await writeDeckFile(drawing, { kind: "powerpoint", title: name, address: SITE_URL });
  if (bytes.byteLength > DECK_FILE_MAX_BYTES) throw new Refused("This deck's file is too large to hand over here. Download it in Ziffr.");
  await recordDeckFileWithKey(actor, { id, name });
  return { id, name, fileName: deckFileName(name, "powerpoint"), mimeType: PPTX, size: bytes.byteLength, slidesLeftOut: leftOut, data: Buffer.from(bytes).toString("base64") };
}

/** One deck as a PDF, inside the answer (ticket #2732): made by the core's deckPdf, under the same day's files, size and
 * Audit Log as the PowerPoint file. Where no PDF service is set up it is refused and nothing is counted. */
export async function deckPdfAnswer(actor: KeyActor, id: number) {
  const read = await readDeckWithKey(actor, id);
  if (!deckPdfAvailable()) throw new Refused(`${DECK_PDF_NOT_AVAILABLE} Ask for format=powerpoint instead.`);
  drawn(read);
  await claimDeckFile(actor);
  const { bytes, name, leftOut } = await deckPdf(actor, id, { maxBytes: DECK_FILE_MAX_BYTES });
  return { id, name, fileName: deckPdfName(name), mimeType: "application/pdf", size: bytes.byteLength, slidesLeftOut: leftOut, data: Buffer.from(bytes).toString("base64") };
}

/** The file a Deck Mail carries (deck-mails.ts), from what its sender may see now: written by the same code. A PDF's bytes come from the core (`pdf`), asked only once there is a slide to give. */
export async function deckMailFile(read: ReadDeck, today: string, pdf: (() => Promise<Uint8Array>) | null = null): Promise<{ filename: string; content: Buffer }> {
  const { name, drawing } = drawn({ read, today });
  if (pdf) return { filename: deckPdfName(name), content: Buffer.from(await pdf()) };
  const bytes = await writeDeckFile(drawing, { kind: "powerpoint", title: name, address: SITE_URL });
  return { filename: deckFileName(name, "powerpoint"), content: Buffer.from(bytes) };
}

/** Turns what a deck call is refused with into an answer: used-up files are 429, a reason about the deck is 422, and
 * anything else goes on to keyRoute (a deck the creator may not open stays "not found"). */
export async function deckAnswer(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof DeckPdfBusy) return apiError("rate_limited", e.message, { "retry-after": "30" });
    if (e instanceof DeckFileLimit) return apiError("rate_limited", e.message, { "retry-after": "3600" });
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    throw e;
  }
}
