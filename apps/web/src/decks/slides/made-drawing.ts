// A deck Ziffr made, drawn for the screen (GLOSSARY: Deck, Deck Description, Slide, Theme; spec 0069): from what the
// core's readDeck answered, which holds only the slides and numbers this person may see (or from what a View Link of the
// deck may show), to the drawing the viewer shows. Visibility: reads nothing but its argument. Pure, so a page and its
// tests can call it anywhere.
import { snapshotTitle } from "@ziffr/core/snapshot-periods";
import type { DeckCover, ReadDeck } from "@ziffr/core/deck-read";
import { formatDate } from "@ziffr/core/format";
import { drawDeck, type DeckDrawing, type DeckDrawingInput } from "@ziffr/core/deck-drawing/draw-deck";
import { periodLabel } from "@ziffr/core/periods";
import { themeFor } from "@ziffr/core/themes";
import type { ViewPayload } from "@ziffr/core/view-links";
import type { DeckDescription } from "@ziffr/pack/deck-description";
import { plainTheme } from "../file/plain";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** What a drawing is made from: of readDeck's answer, the deck's own words and choices and its slides' data. */
type Drawable = { deck: Pick<ReadDeck["deck"], "name" | "themeId" | "footer" | "description">; data: ReadDeck["data"]; offered?: ReadDeck["offered"]; kept?: ReadDeck["kept"]; offeredBy?: ReadDeck["offeredBy"] };

/** The latest period the shown slides have a value for, in the rhythm of their first Metric: only Metrics of that rhythm
 * count, as a week or a quarter cannot be written as a month. A hidden slide's Metric does not count: nothing of a hidden slide reaches the cover or a file. */
function periodOf(read: Drawable, data: ReadDeck["data"]): string {
  const shown = new Set(read.deck.description.slides.filter((s) => !s.hidden).flatMap((s) => s.metrics));
  const metrics = data.metrics.filter((m) => shown.has(m.id));
  const first = metrics[0];
  const latest = metrics.filter((m) => m.period === first?.period).flatMap((m) => (data.series[m.slug] ?? []).map((p) => p.period)).sort().at(-1);
  if (first && latest) return periodLabel(latest, first.period, data.yearStart);
  // A deck of Snapshot Parts only is of the first one's period.
  return read.deck.description.slides.filter((s) => !s.hidden).map((s) => read.kept?.[s.id]?.label).find(Boolean) ?? "";
}

/** The drawing of every slide of a deck as one person is sent it, or null when the Workspace has no Theme to draw in.
 * `today` is the day it is in the Workspace (yyyy-mm-dd): it decides which periods run and is the date on the slides,
 * so that the server's or UTC's day never stands there. A file asks for its own fonts and for links at the
 * Installation's address; a plain file is drawn without the Theme's logo and words. */
export function drawMadeDeck(read: Drawable, today: string, { plain, ...file }: Pick<DeckDrawingInput, "fonts" | "address" | "viewLink"> & { plain?: boolean } = {}): DeckDrawing | null {
  const theme = themeFor(read.data.themes, read.deck.themeId);
  if (!theme) return null;
  // The one place the Offered Metrics are laid over the Workspace's own data (spec 0100 decision 3): for this drawing only, never stored or returned.
  const o = read.offered;
  const data: ReadDeck["data"] = o ? { ...read.data, metrics: [...read.data.metrics, ...o.metrics], series: { ...read.data.series, ...o.series }, breakdowns: { ...read.data.breakdowns, ...o.breakdowns } } : read.data;
  const { description } = read.deck;
  const look = { tokens: theme.tokens, slides: theme.slides };
  return drawDeck({
    name: read.deck.name,
    design: description.design,
    emphasis: description.emphasis,
    accent: description.accent,
    art: description.art,
    topic: description.topic,
    subtitle: description.subtitle,
    slides: description.slides,
    data,
    ...(read.offeredBy ? { offeredBy: read.offeredBy } : {}),
    ...(o ? { offeredIds: o.metrics.map((m) => m.id) } : {}),
    ...(read.kept ? { kept: Object.fromEntries(Object.entries(read.kept).map(([slideId, k]) => [slideId, { type: k.type, metrics: k.metrics, options: k.options, data: k.data, title: k.title, line: `Numbers as of ${formatDate(k.takenAt)} · ${k.name}, ${snapshotTitle(k, formatDate)}${missingWords(k)}`, period: k.label }])) } : {}),
    theme: plain ? plainTheme(look) : look,
    footer: read.deck.footer,
    period: periodOf(read, data),
    date: DAY.format(Date.parse(today)),
    today,
    ...file,
  });
}

/** What a kept slide's Snapshot was taken without, short enough for the line below it: of the Metrics on this slide, as the
 * core gave them to this reader, and never who was asked, as a file goes to outsiders. */
function missingWords(k: NonNullable<Drawable["kept"]>[string]): string {
  const names = (k.missing?.lines ?? []).flatMap((l) => (l.kind === "value" && k.metrics.includes(l.metricId) ? [l.name] : []));
  return names.length ? ` · Missing then: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}` : "";
}

/** What a definitions slide says in place of words a View Link never carries. */
const NOT_ON_A_LINK = "Not shown through a View Link.";

/** The drawing of a deck as a file a member saves (PPTX, PDF): the same as the screen's, but no slide names the Workspace an offered number
 * comes from (owner decision 2026-12-10: an Offer is internal, a file goes to outsiders). Nothing is marked here. Which offered numbers a file carries
 * (and which slides are left out) is decided in the core's `forFile` read, never here. */
export function drawMadeDeckFile(read: Drawable, today: string, file: Parameters<typeof drawMadeDeck>[2] = {}): DeckDrawing | null {
  return drawMadeDeck({ ...read, offeredBy: {} }, today, file);
}

/** The drawing of the slides a View Link shows (spec 0069; GLOSSARY: View Link). `today` is the Workspace's day when
 * its numbers are from: the slides are dated that day, and a period that was running then is drawn as running.
 * Visibility: no address is given, so no slide links into Ziffr, and the about slide says nothing of downloaded files.
 * The core sends no description and no Calculation Note,
 * so their places say that, rather than that there is none. */
export function drawLinkDeck(view: ViewPayload, today: string): DeckDrawing | null {
  const metrics = view.data.metrics.map((m) => ({ ...m, description: NOT_ON_A_LINK, calculation_note: m.formula || m.total ? "" : NOT_ON_A_LINK }));
  const deck = { name: view.name, themeId: view.themeId, footer: view.footer ?? null, description: view.document as DeckDescription };
  return drawMadeDeck({ deck, data: { ...view.data, metrics } }, today, { viewLink: true });
}

/** The cover of a deck for its small picture on the Decks page: the one slide `deckCovers` sent, drawn in the deck's Theme.
 * Visibility: the data is empty, so nothing but the cover's own words can show. Null where the drawing fails, so the card
 * keeps its quiet box rather than an error. */
export function drawDeckCover(cover: DeckCover, today: string): DeckDrawing | null {
  try {
    const { description } = cover;
    const data = { viewer: "", metrics: [], series: {}, people: [], openActions: {}, submitters: {}, targets: {}, projections: {}, breakdowns: {}, pending: {}, locked: {}, templates: [], themes: [], groups: [], canEditThemes: false } as unknown as ReadDeck["data"];
    return drawDeck({
      name: cover.name, design: description.design, emphasis: description.emphasis, accent: description.accent, art: description.art, topic: description.topic, subtitle: description.subtitle,
      slides: description.slides, data, theme: { tokens: cover.theme.tokens, slides: cover.theme.slides }, footer: cover.footer, period: "", date: DAY.format(Date.parse(today)), today,
    });
  } catch {
    return null;
  }
}
