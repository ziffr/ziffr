// What a slide type is (spec 0069; GLOSSARY: Slide, Slide Type): two pure steps, `fill` (what the slide says, from the
// data) and `draw` (where it says it, inside the region its Deck Design gives). One file per slide type in `slides/`.
// Visibility: `fill` may read only the Metrics the slide lists, from data already cut to what the viewer sees (the
// core's readDeck); drawing adds nothing of its own. Pure.
import type { CoverArt } from "./slides/art";
import type { SectionPart } from "../section-rules";
import type { CanvasData } from "../types";
import type { Design } from "./designs";
import type { Measure } from "./measure";
import type { Box, Obj, Pen } from "./objects";

/**
 * What a drawing reads of one slide of a deck's description (`ziffr.deck/1`, spec 0069). The checked
 * `SlideDescription` of `@ziffr/pack` fits it.
 */
export type SlideSource = {
  id: string;
  type: string;
  metrics: number[];
  options: Record<string, unknown>;
  /** The person's own headline; null for Ziffr's. */
  headline: string | null;
  hidden?: boolean;
  /** The slide's own short name, for its kicker line and the agenda. */
  kicker?: string;
  /** A headline worded around the figures, as a Deck Template wrote it. */
  says?: string;
  answers?: { question: string; text: string; writtenOn: string | null }[];
};

/** One line of the cover's agenda: a section and the headline that opens it. */
export type AgendaEntry = { section: string; headline: string };

/** What a slide knows of its deck. `agenda` is filled for the cover only, from the other slides' headlines. */
export type DeckFacts = {
  name: string;
  /** The period the deck is about, in words ("Third quarter 2026"). */
  period: string;
  /** The day it shows, in words. */
  date: string;
  /** The day it shows, yyyy-mm-dd: it decides whether a period is over. */
  today: string;
  /** The ids of the Metrics the other shown slides list and the data holds, in the order of the slides: what the
   * about slide names. */
  listed: number[];
  /** Ziffr's own address, without a slash at the end, for links to a Metric; null: no links. */
  address: string | null;
  /** Shown through a View Link, where nobody can download the deck. */
  viewLink?: boolean;
  /** The slides fill the further blocks of a dense Deck Design. Never through a View Link, whose viewer gets no number
   * another design would not write. */
  dense?: boolean;
  /** The Theme's or the deck's footer words. */
  footer: string;
  agenda: AgendaEntry[];
  /** What the shown Section slides say, in their order: for the Summary of Sections only. */
  parts?: { name: string; line: SectionPart[] }[];
  /** A kicker design's cover art and line under the title. */
  art?: CoverArt;
  subtitle?: string;
};

/** A so-what beside the content: short points, and one large figure. */
export type Aside = { heading?: string; points?: { lead: string; words: string }[]; figure?: { value: string; words: string } };

type Filled = {
  /** Ziffr's headline. The person's own, where given, takes its place. */
  headline: string;
  /** Where the numbers come from, without "Source:". */
  source: string;
  /** Headlines it takes instead, best first, where a summary slide of the deck already says `headline`. */
  others?: string[];
  /** A Section's name: a kicker design writes it over the headline. */
  name?: string;
  /** What a Section's line says, for the Summary, and whether it is good or bad. */
  line?: SectionPart[];
  tone?: "good" | "bad";
};

/** The one figure a Deck Design with a place for it writes large: what it is, the figure, a word set small after it
 * and what it means. Made only from what the slide itself shows. */
export type BigFigure = { label: string; value: string; after?: string; words?: string };

/** What `fill` gives: the content to draw, or, where the data cannot carry the slide, the sentence that says why. */
export type SlideFill<Content> =
  // `note` stands above the source line: what a reader must know to read the figures. `big` is the slide's one main
  // figure, or a count of what it shows; a slide of words has none.
  | (Filled & { note?: string; aside?: Aside; big?: BigFigure; content: Content })
  | (Filled & { cannot: string });

/** The room a slide type draws in, with the design it is drawn in and the slide's pen and measures. */
export type Region = Box & { design: Design; pen: Pen; measure: Measure };

/** One slide type. */
export type SlideType<Content = unknown> = {
  /** The name a description gives it. */
  id: string;
  /** The section the tracker and the agenda put it in. */
  section: string;
  /** False: the cover's agenda does not name it. */
  agenda?: false;
  /** The cover: its region is the whole slide, and it gets no headline, tracker or footer from the frame. */
  cover?: true;
  /** True: the content needs the design's wide form, and a so-what stands under it. */
  wide?: boolean;
  fill(slide: SlideSource, data: CanvasData, deck: DeckFacts): SlideFill<Content>;
  /** The content in as many pieces as it takes to fit the region, a slide for each, so that nothing is dropped.
   * Absent: it is always one slide. */
  pages?(content: Content, region: Region): Content[];
  draw(content: Content, region: Region): Obj[];
};
