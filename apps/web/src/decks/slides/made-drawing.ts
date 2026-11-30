// A deck Ziffr made, drawn for the screen (GLOSSARY: Deck, Deck Description, Slide, Theme; spec 0069): from what the
// core's readDeck answered, which holds only the slides and numbers this person may see, to the drawing the viewer shows.
// Visibility: reads nothing but its argument. Pure, so a page and its tests can call it anywhere.
import type { ReadDeck } from "@ziffr/core/deck-read";
import { drawDeck, type DeckDrawing, type DeckDrawingInput } from "@ziffr/core/deck-drawing/draw-deck";
import { periodLabel } from "@ziffr/core/periods";
import { themeFor } from "@ziffr/core/themes";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The latest period any Metric of the slides that are shown has a value for, written as the period of the first of
 * them. A hidden slide's Metric does not count: nothing of a hidden slide reaches the cover or a file. */
function periodOf(read: ReadDeck): string {
  const shown = new Set(read.deck.description.slides.filter((s) => !s.hidden).flatMap((s) => s.metrics));
  const metrics = read.data.metrics.filter((m) => shown.has(m.id));
  const first = metrics[0];
  const latest = metrics.flatMap((m) => (read.data.series[m.slug] ?? []).map((p) => p.period)).sort().at(-1);
  return first && latest ? periodLabel(latest, first.period, read.data.yearStart) : "";
}

/** The drawing of every slide of a deck as one person is sent it, or null when the Workspace has no Theme to draw in.
 * `today` is the day it is in the Workspace (which periods run); `now` is only the date written on the slides.
 * A file asks for its own fonts and for links at the Installation's address. */
export function drawMadeDeck(read: ReadDeck, today: string, now: Date = new Date(), file: Pick<DeckDrawingInput, "fonts" | "address"> = {}): DeckDrawing | null {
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
    date: DAY.format(now),
    today,
    ...file,
  });
}
