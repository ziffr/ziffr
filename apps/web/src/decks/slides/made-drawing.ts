// A deck Ziffr made, drawn for the screen (GLOSSARY: Deck, Deck Description, Slide, Theme; spec 0069): from what the
// core's readDeck answered, which holds only the slides and numbers this person may see (or from what a View Link of the
// deck may show), to the drawing the viewer shows. Visibility: reads nothing but its argument. Pure, so a page and its
// tests can call it anywhere.
import type { ReadDeck } from "@ziffr/core/deck-read";
import { drawDeck, type DeckDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { periodLabel } from "@ziffr/core/periods";
import { themeFor } from "@ziffr/core/themes";
import type { ViewPayload } from "@ziffr/core/view-links";
import type { DeckDescription } from "@ziffr/pack/deck-description";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** What a drawing is made from: of readDeck's answer, the deck's own words and choices and its slides' data. */
type Drawable = { deck: Pick<ReadDeck["deck"], "name" | "themeId" | "footer" | "description">; data: ReadDeck["data"] };

/** The latest period any of the slides' Metrics has a value for, written as the period of the first of them. */
function periodOf(read: Drawable): string {
  const first = read.data.metrics[0];
  const latest = read.data.metrics.flatMap((m) => (read.data.series[m.slug] ?? []).map((p) => p.period)).sort().at(-1);
  return first && latest ? periodLabel(latest, first.period, read.data.yearStart) : "";
}

/** The drawing of every slide of a deck as one person is sent it, or null when the Workspace has no Theme to draw in.
 * `today` is the day it is in the Workspace (yyyy-mm-dd): it decides which periods run and is the date on the slides,
 * so that the server's or UTC's day never stands there. */
export function drawMadeDeck(read: Drawable, today: string): DeckDrawing | null {
  const theme = themeFor(read.data.themes, read.deck.themeId);
  if (!theme) return null;
  const { description } = read.deck;
  return drawDeck({
    name: read.deck.name,
    design: description.design,
    emphasis: description.emphasis,
    slides: description.slides,
    data: read.data,
    theme: { tokens: theme.tokens, slides: theme.slides },
    footer: read.deck.footer,
    period: periodOf(read),
    date: DAY.format(Date.parse(today)),
    today,
  });
}

/** What a definitions slide says in place of words a View Link never carries. */
const NOT_ON_A_LINK = "Not shown through a View Link.";

/** The drawing of the slides a View Link shows (spec 0069; GLOSSARY: View Link). `today` is the Workspace's day when
 * its numbers are from: the slides are dated that day, and a period that was running then is drawn as running.
 * Visibility: no address is given, so no slide links into Ziffr. The core sends no description and no Calculation Note,
 * so their places say that, rather than that there is none. */
export function drawLinkDeck(view: ViewPayload, today: string): DeckDrawing | null {
  const metrics = view.data.metrics.map((m) => ({ ...m, description: NOT_ON_A_LINK, calculation_note: m.formula || m.total ? "" : NOT_ON_A_LINK }));
  const deck = { name: view.name, themeId: view.themeId, footer: view.footer ?? null, description: view.document as DeckDescription };
  return drawMadeDeck({ deck, data: { ...view.data, metrics } }, today);
}
