// Drawing a deck (spec 0069; GLOSSARY: Deck, Slide, Theme): from its description, its data and its Theme to the one
// list of objects of every slide, which the screen and a file both read. Visibility: it draws what it is given and reads
// nothing else. The core's readDeck hands it only the slides and data a person may see, so hidden slides, the agenda and
// page numbers are counted from that. Words are data here: nothing in them is markup. Pure.
import { readableOn } from "../theme-look";
import { worded } from "./slides/board";
import { listedData } from "./slides/listed";
import { ACCENTS, type CoverArt, type DeckAccent } from "./slides/art";
import { cleanLogo } from "../theme-look";
import { provisionalText } from "../provisional-words";
import type { CanvasData, ThemeSlides, ThemeTokens } from "../types";
import { DECK_DESIGNS, type DeckDesignId } from "./designs";
import { deckFonts, type DeckFonts, type DrawingFonts } from "./fonts";
import { cannotObjects, contentLayout, editorialCoverRules, footerRule, frame, logoObjects, panelObject, soWhat, type Logo, type SlideForm, type SlideLayout } from "./frame";
import { createMeasure } from "./measure";
import { createPen, SLIDE, type Box, type Obj, type Pen } from "./objects";
import type { AgendaEntry, Aside, BigFigure, DeckFacts, SlideFill, SlideSource, SlideType } from "./slide-type";
import { SLIDE_TYPES } from "./slides";
import { partName } from "./slides/section";
import { SECTION_SUMMARY_SLIDE } from "../deck-sections";
import { deckSlots, roleColours, type Emphasis, type Role, type Slots } from "./theme";

/** The size of the line that names a slide's Provisional values. */
const CAPTION_SIZE = 11;

/** What a deck is drawn from. */
export type DeckDrawingInput = {
  name: string;
  design: DeckDesignId;
  emphasis: Emphasis;
  slides: SlideSource[];
  /** Only what the viewer may see. */
  data: CanvasData;
  /** By slide id, what a `snapshot` slide is drawn from instead of `data`: the numbers its Snapshot kept (spec 0061). */
  kept?: Record<string, KeptNumbers>;
  /** By slide id, whose Offered Metrics the slide shows ("Alder"): its source line then ends "Offered by Alder" (spec 0100 ticket 4). */
  offeredBy?: Record<string, string>;
  /** The ids of Metrics laid over from other Workspaces: "About these slides" never lists them (their names and links stay out of a copy). */
  offeredIds?: number[];
  theme: { tokens: ThemeTokens; slides: ThemeSlides };
  /** The deck's own footer words; absent or null: the Theme's. */
  footer?: string | null;
  /** The Theme's fonts (the screen's choice) or the ones any computer has. */
  fonts?: DrawingFonts;
  period: string;
  date: string;
  /** The day the deck shows, yyyy-mm-dd. */
  today: string;
  /** The Installation's own address, for the about slide's links. Left out through a View Link, which gets none. */
  address?: string;
  /** The deck is shown through a View Link: the about slide says nothing of downloaded files, which a link never gives. */
  viewLink?: boolean;
  /** The deck's own accent, cover art, topic and cover line, as its description names them. */
  accent?: DeckAccent;
  art?: CoverArt;
  topic?: string;
  subtitle?: string;
};

/** A Snapshot Part as it is drawn: the slide type and Metrics it takes, its numbers, and `line`, which says what they
 * are as of. */
export type KeptNumbers = Pick<SlideSource, "type" | "metrics" | "options"> & { data: CanvasData; title: string | null; line: string; period: string };

/** How a drawn deck looks: its design, emphasis, fonts and colours. */
export type DeckLook = { design: DeckDesignId; emphasis: Emphasis; fonts: DeckFonts; slots: Slots; colours: Record<Role, string> };

/** One slide as drawn. */
export type SlideDrawing = {
  /** The slide's id in the description. */
  id: string;
  /** Which of the slides it goes on over, counted from 0; absent on the first. */
  part?: number;
  type: string;
  form: SlideForm;
  layout: SlideLayout;
  /** The slide's own objects, drawn over its layout's. */
  objects: Obj[];
  /** Where content may stand, for the quality check. */
  regions: Box[];
  headline: string;
};

/** A drawn deck. */
export type DeckDrawing = { look: DeckLook; slides: SlideDrawing[] };

/** A slide of a type this Ziffr does not draw stays, and says so. */
const unknown = (id: string): SlideType => ({
  id,
  section: "Slides",
  agenda: false,
  fill: () => ({ headline: "This slide cannot be shown", source: "", cannot: "Ziffr cannot draw this kind of slide." }),
  draw: () => [],
});

/** An address a link may be built from: http or https, with no sign-in, query or fragment kept. */
function ownAddress(address: string | undefined): string | null {
  const url = address && URL.canParse(address) ? new URL(address) : null;
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password) return null;
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

/** The first headline of each section the agenda names, four at most. */
function agendaOf(slides: { type: SlideType; headline: string }[]): AgendaEntry[] {
  const entries = new Map<string, string>();
  for (const { type, headline } of slides) {
    if (type.agenda !== false && !entries.has(type.section)) entries.set(type.section, headline);
  }
  return [...entries].slice(0, 4).map(([section, headline]) => ({ section, headline }));
}

/** The large figure of a slide and the so-what that is left beside it: the so-what's own figure where it has one, else
 * the slide's. Both are the slide's own words, so nothing more is read. */
function bigOf(filled: SlideFill<unknown>): { big?: BigFigure; aside?: Aside } {
  if ("cannot" in filled) return {};
  const { aside } = filled;
  if (!aside?.figure) return { big: filled.big, aside };
  const { figure, ...rest } = aside;
  // The column says "So what" over the points, so the figure needs no label that would say it again.
  return { big: { label: "", value: figure.value, words: figure.words }, aside: rest };
}

/** Draws every slide of a deck that is not hidden, with the slide types given (all that Ziffr has, unless a test says). */
export function drawDeck(input: DeckDrawingInput, types: Record<string, SlideType> = SLIDE_TYPES): DeckDrawing {
  const design = DECK_DESIGNS[input.design];
  const { tokens, slides: theme } = input.theme;
  const fonts = deckFonts(tokens, input.fonts);
  const slots = deckSlots(tokens);
  // A deck's own accent is one of a closed list, and takes the cover accent's place, made readable on the cover.
  if (input.accent) slots.accent2 = readableOn(ACCENTS[input.accent], slots.dk2);
  const look: DeckLook = { design: design.id, emphasis: input.emphasis, fonts, slots, colours: roleColours(slots, input.emphasis) };
  const measure = createMeasure(fonts);
  // Only a checked picture carried as data is drawn: never an address that would be fetched.
  const src = cleanLogo(theme.logo);
  const logo: Logo = src ? { src, ratio: theme.logo_ratio } : null;
  const all = input.slides.filter((s) => !s.hidden).map((stored) => {
    const kept = stored.type === "snapshot" ? input.kept?.[stored.id] : undefined;
    const source: SlideSource = kept ? { ...stored, type: kept.type, metrics: kept.metrics, options: kept.options } : stored;
    return { source, kept, type: Object.hasOwn(types, source.type) ? types[source.type]! : unknown(source.type) };
  });
  const isPart = (s: (typeof all)[number]) => s.type.id === "section";
  // A Summary of one Section would only say it twice.
  const shown = all.filter((s) => s.type.id !== SECTION_SUMMARY_SLIDE || all.filter(isPart).length > 1);
  const held = new Set(input.data.metrics.map((m) => m.id));
  const offeredIds = new Set(input.offeredIds ?? []);
  const offeredNoteOf = (slideId: string): string | undefined => {
    const by = input.offeredBy?.[slideId];
    return by ? `Offered by ${by}` : undefined;
  };
  const facts: DeckFacts = {
    name: input.name,
    period: input.period,
    date: input.date,
    today: input.today,
    footer: input.footer ?? theme.footer,
    agenda: [],
    // Kept numbers are not what "About these slides" is about: each of those slides says what it is as of.
    listed: [...new Set(shown.flatMap(({ source, kept }) => (kept ? [] : source.metrics.filter((id) => held.has(id) && !offeredIds.has(id)))))],
    address: input.viewLink ? null : ownAddress(input.address),
    viewLink: input.viewLink === true,
    dense: design.dense === true && input.viewLink !== true,
    art: input.art,
    subtitle: input.subtitle,
  };
  // The content slides say what they say first: the cover's agenda is made from their headlines.
  const fillOf = (s: (typeof shown)[number], facts: DeckFacts) => {
    const { kept } = s;
    const asked = kept ? s.type.fill(s.source, kept.data, { ...facts, period: kept.period, today: kept.data.today ?? facts.today }) : s.type.fill(s.source, input.data, facts);
    // Under a Snapshot Part stands what its numbers are as of, in place of the live source line.
    const by = input.offeredBy?.[s.source.id];
    const filled = kept ? { ...asked, source: kept.line } : by && !("cannot" in asked) ? { ...asked, source: [asked.source, `Offered by ${by}`].filter(Boolean).join(" · ") } : asked;
    // A template's worded headline reads only the slide's own listed Metrics, and none where one of them is not there.
    const listed = s.source.says && !("cannot" in filled) ? listedData(s.source, input.data) : null;
    const said = listed ? worded(s.source.says!, listed.metrics, listed.data) : null;
    return { ...s, filled, headline: s.source.headline || kept?.title || said || filled.headline };
  };
  // The Summary says what the Section slides say, a headline of the person's own included, so they are filled first.
  const inside = shown.filter((s) => !s.type.cover);
  const parts = new Map(inside.filter(isPart).map((s) => [s, fillOf(s, facts)]));
  const says = [...parts.values()].flatMap(({ source, filled }) => (filled.name === undefined ? [] : [{ name: filled.name, line: source.headline ? [{ text: source.headline, tone: "neutral" as const }] : (filled.line ?? []) }]));
  const filling = inside.map((s) => parts.get(s) ?? fillOf(s, { ...facts, parts: says }));
  // A slide that has other headlines does not repeat what a summary or a chart says, wherever they stand. A person's own
  // stays.
  const taken = new Set(filling.filter((s) => !s.filled.others).map((s) => s.headline));
  const content = filling.map((s) => {
    const other = !s.kept && !s.source.headline && !s.source.says && taken.has(s.headline) ? s.filled.others?.find((words) => !taken.has(words)) : undefined;
    return other ? { ...s, headline: other } : s;
  });
  const sections = [...new Set(content.map((s) => s.type.section))];
  // A kicker design's agenda names each slide's own words, as many as the cover holds.
  const kickers = [...new Set(content.filter((s) => s.type.agenda !== false).map((s) => s.source.kicker ?? s.type.section))];
  const agenda = design.id === "kicker" ? kickers.slice(0, 7).map((section) => ({ section, headline: "" })) : agendaOf(content);

  // Content slides are numbered as they are drawn: one that goes on to a second slide takes two numbers.
  let number = 0;
  const slides = shown.flatMap(({ source, type, kept }): SlideDrawing[] => {
    const pen = createPen();
    const base = { id: source.id, type: source.type };
    if (type.cover) {
      const filled = type.fill(source, input.data, { ...facts, agenda });
      const whole: Box = { x: 0, y: 0, w: SLIDE.w, h: SLIDE.h };
      const objects = "cannot" in filled ? cannotObjects(pen, measure, whole, filled.cannot) : type.draw(filled.content, { ...whole, design, pen, measure });
      // A cover's logo stands on its panel, except where the panel is a bar at the bottom or only a rule.
      const editorial = design.id === "editorial";
      const open = design.id === "open";
      const figure = design.full.aside === "figure";
      const foot = design.full.aside === "foot";
      const { panel } = design.cover;
      const kicker = design.id === "kicker";
      const mark = logoObjects(logo, { ...design.cover.logo, onPanel: !editorial && !open && !figure && !foot && design.full.aside !== "bar" }, editorial || foot ? "right" : "left", input.emphasis);
      const under = editorial ? editorialCoverRules(panel) : open || foot ? [footerRule(panel.x, panel.w)] : [];
      const ground: Obj[] = kicker
        ? [{ type: "shape", shape: "rect", id: "Cover ground", role: "bleed", x: 0, y: 0, w: design.cover.panel.x, h: SLIDE.h, fill: "cover" }, { type: "shape", shape: "rect", id: "Design panel", role: "panel", ...design.cover.panel, fill: "canvas" }]
        : [panelObject(design.cover.panel)];
      const layout = { name: `${design.id}, cover`, objects: [...ground, ...under, ...mark] };
      return [{ ...base, form: "cover", layout, objects, regions: [whole], headline: filled.headline }];
    }
    const { filled, headline } = content.find((s) => s.source === source)!;
    const { big, aside } = design.full.aside === "figure" ? bigOf(filled) : { big: undefined, aside: "cannot" in filled ? undefined : filled.aside };
    // A design that keeps its so-what in a column of the content's width gives the content that width where there is
    // none; a design with a bar makes its bar slim; one with a column for a large figure keeps it only where a figure or
    // a so-what stands in it; one with a band at the foot gives that band's room to the content where there is none.
    const column = design.full.aside === "bar" || design.full.aside === "foot" ? Boolean(soWhat(aside)) : design.full.aside === "figure" ? Boolean(big || soWhat(aside)) : null;
    const form = column === null ? (type.wide || (design.full.aside === "lead" && !aside) ? "wide" : "full") : column ? "full" : "wide";
    // A Section slide says which of its slides it is; the period is in the Summary and on the cover.
    const kicker = filled.name === undefined ? `${source.kicker ?? type.section} · ${kept?.period ?? facts.period}` : filled.name;
    // Only Ziffr's own line has a colour, never words a person typed.
    const tone = source.headline || headline !== filled.headline ? undefined : filled.tone;
    const framing = (on: Pen, page: number, part = 1, of = 1) =>
      frame({
        design,
        form,
        pen: on,
        measure,
        headline,
        tone,
        sections,
        section: type.section,
        // A kicker design shows its own line; the offered note must stay in it, first so that a long line never cuts it.
        source: design.id === "kicker" && filled.source && !kept ? [offeredNoteOf(source.id), `Ziffr · ${facts.period}`].filter(Boolean).join(" · ") : filled.source,
        topic: input.topic,
        // A Section whose headline is its own name says it once: the line over it says which slide, or the period.
        kicker: filled.name !== undefined && headline === filled.name ? (of > 1 ? `${part} of ${of}` : (kept?.period ?? facts.period)) : partName(kicker, part, of),
        note: "cannot" in filled ? undefined : filled.note,
        footer: facts.footer,
        page: theme.show_slide_number ? page : null,
        logo,
        aside,
        big,
        deck: facts.name,
      });
    // The early numbers of the running period (spec 0149), in words under what the slide shows: a slide holds no mark, and
    // none is left out for room. A Snapshot slide is kept numbers, and the definitions show no values.
    const early = kept || source.type === "definitions" || source.type === "about" ? [] : source.metrics.flatMap((id) => {
      const metric = input.data.metrics.find((m) => m.id === id);
      const held = input.data.provisional?.[id];
      return metric && held ? [`${metric.name} ${provisionalText(metric, held, input.data.numberStyle)}`] : [];
    });
    const caption = early.join(" · ");
    const framed = (on: Pen, page: number, part?: number, of?: number) => {
      const whole = framing(on, page, part, of);
      if (!caption) return { ...whole, mark: [] as Obj[] };
      const h = Math.ceil(measure.wrap(caption, whole.body.w, { size: CAPTION_SIZE }).length * CAPTION_SIZE * 1.4) + 4;
      const body = { ...whole.body, h: whole.body.h - h };
      return { ...whole, body, mark: [on.text({ x: body.x, y: body.y + body.h, w: body.w, h }, [caption], { size: CAPTION_SIZE, color: "muted", line: 1.4, role: "provisional" })] };
    };
    // The room is the same on every slide it goes on over, so it is asked once, with a pen whose objects are not kept.
    const spare = createPen();
    const pieces = "cannot" in filled ? [null] : (type.pages?.(filled.content, { ...framed(spare, number + 1).body, design, pen: spare, measure }) ?? [filled.content]);
    return pieces.map((piece, part): SlideDrawing => {
      const on = part ? createPen() : pen;
      const at = framed(on, ++number, part + 1, pieces.length);
      const own = "cannot" in filled ? cannotObjects(on, measure, at.body, filled.cannot) : type.draw(piece, { ...at.body, design, pen: on, measure });
      return {
        ...base,
        ...(part ? { part } : {}),
        form,
        layout: contentLayout(design, form, logo, input.emphasis),
        objects: [...at.objects, ...own, ...at.mark],
        regions: at.regions,
        headline,
      };
    });
  });
  return { look, slides };
}
