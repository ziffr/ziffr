// The Deck Designs (spec 0069; GLOSSARY: Deck Design): where the regions of every slide are. A design names no colour
// and no font. `band` has a headline band across the top; `column` a side column at the left, and `column-right` is its
// mirror; `takeaway-bar` has a progress strip at the top and a bar at the bottom that carries the so-what; `editorial`
// has a large headline over thin rules and the so-what in a narrow column at the left, with no filled area; `open` has
// no panel at all: the so-what stands in columns under the content, badges are round and one rule is above the foot;
// `big-number` writes one figure large in a left third, under a thick rule, with the content on the right; `compact`
// is the dense one: a small headline, narrow margins, the sections as tabs, the so-what at the foot under a thick rule,
// and slides that show more of the same figures. Pure.
import type { Box } from "./objects";

/** The id of a Deck Design. */
export type DeckDesignId = "band" | "column" | "column-right" | "takeaway-bar" | "editorial" | "open" | "big-number" | "compact" | "kicker";

/** The places of one form of a content slide. */
export type Form = {
  /** The design's coloured area. */
  panel: Box;
  /** The section line: left, top and width. */
  tracker: { x: number; y: number; w: number };
  title: Box;
  /** Where a slide's content stands. */
  body: Box;
  /** Where the so-what stands: a column left of the content, the side panel, columns under the content, or the panel
   * as a bar at the bottom, which also makes the section line a progress strip. `figure` is a left column that
   * carries the slide's one large figure, and the so-what under it. `foot` is a band for the so-what over the source
   * line, with the sections as tabs at the top. */
  aside: "lead" | "panel" | "row" | "bar" | "figure" | "foot";
  /** The lead column's place, where the form has one. */
  lead?: Box;
  /** The footer: its left edge and width, from the rule above it, and its top where it is not the usual one. */
  footer: { x: number; w: number; y?: number };
  /** The largest box the Theme's logo gets, and whether it stands on the panel. */
  logo: Box & { onPanel?: boolean };
  /** The page number's place where it stands on the panel; left out, the end of the footer. */
  page?: Box;
};

/** One Deck Design, as data. */
export type Design = {
  id: DeckDesignId;
  /** The shape of the numbered badges; left out, square. */
  badge?: "ellipse";
  /** True: its slides set their content closer and show further blocks of the figures they read. */
  dense?: true;
  /** The cover's form: a panel across the top, or a column at one side. `x` is where the words that stand under or
   * beside the panel start. */
  cover: { panel: Box; logo: Box; x: number };
  /** The form of a slide with a so-what beside it. */
  full: Form;
  /** The form of a slide whose content takes the width. */
  wide: Form;
};

const bandTitle: Box = { x: 64, y: 40, w: 1152, h: 74 };
const bandCommon = {
  panel: { x: 0, y: 0, w: 1280, h: 128 },
  tracker: { x: 64, y: 16, w: 1152 },
  title: bandTitle,
  footer: { x: 64, w: 1152 },
  logo: { x: 1048, y: 673, w: 112, h: 22 },
};

/** A form of the takeaway bar: its bar is tall where it carries a so-what, and slim where there is none. */
const barForm = (panel: Box, bodyH: number, footerY: number, logo: Box, page: Box): Form => ({
  panel,
  tracker: { x: 64, y: 28, w: 1152 },
  title: { x: 64, y: 54, w: 1152, h: 74 },
  body: { x: 64, y: 142, w: 1152, h: bodyH },
  aside: "bar",
  footer: { x: 64, w: 1152, y: footerY },
  logo: { ...logo, onPanel: true },
  page,
});

/** The thick rule across the top of an editorial slide: the design's panel, so that it follows the deck's emphasis. */
const editorialRule: Box = { x: 72, y: 47, w: 1136, h: 3 };
const editorialCommon = {
  panel: editorialRule,
  tracker: { x: 808, y: 22, w: 400 },
  title: { x: 72, y: 58, w: 1136, h: 100 },
  footer: { x: 72, w: 1136 },
  logo: { x: 1036, y: 673, w: 112, h: 22 },
};

/** The one rule of an open slide, above the foot: the design's panel, so that it follows the deck's emphasis. */
const openRule: Box = { x: 64, y: 657, w: 1152, h: 3 };
/** An open slide has one form: the content takes the width, with or without a so-what under it. */
const openForm: Form = {
  panel: openRule,
  tracker: { x: 64, y: 22, w: 1152 },
  title: { x: 64, y: 44, w: 1152, h: 74 },
  body: { x: 64, y: 140, w: 1152, h: 510 },
  aside: "row",
  footer: { x: 64, w: 1152 },
  logo: { x: 1048, y: 673, w: 112, h: 22 },
};

/** What both forms of a big number slide share. */
const bigNumberCommon = {
  tracker: { x: 64, y: 22, w: 1152 },
  title: { x: 64, y: 44, w: 1152, h: 74 },
  aside: "figure" as const,
  footer: { x: 64, w: 1152 },
  logo: { x: 1048, y: 673, w: 112, h: 22 },
};

/** What both forms of a compact slide share. The logo stands at the top, after the deck's name. */
const compactCommon = {
  tracker: { x: 40, y: 14, w: 800 },
  title: { x: 40, y: 48, w: 1200, h: 52 },
  aside: "foot" as const,
  footer: { x: 40, w: 1200 },
  logo: { x: 1128, y: 12, w: 112, h: 22 },
};

/** A bar in the accent over the slide, a kicker line, the headline and the content over the whole width. */
const kickerForm = {
  panel: { x: 0, y: 0, w: 1280, h: 8 },
  tracker: { x: 64, y: 36, w: 1152 },
  title: { x: 64, y: 62, w: 1152, h: 62 },
  body: { x: 64, y: 144, w: 1152, h: 514 },
  footer: { x: 64, w: 1152 },
  logo: { x: 1096, y: 28, w: 120, h: 26 },
};

/** Every design. */
export const DECK_DESIGNS: Record<DeckDesignId, Design> = {
  kicker: {
    id: "kicker",
    cover: { panel: { x: 780, y: 0, w: 500, h: 720 }, logo: { x: 64, y: 48, w: 140, h: 30 }, x: 64 },
    full: { ...kickerForm, aside: "row" },
    wide: { ...kickerForm, aside: "row" },
  },
  band: {
    id: "band",
    cover: { panel: { x: 0, y: 0, w: 1280, h: 440 }, logo: { x: 64, y: 48, w: 140, h: 30 }, x: 64 },
    full: { ...bandCommon, body: { x: 360, y: 152, w: 856, h: 498 }, aside: "lead", lead: { x: 64, y: 152, w: 264, h: 498 } },
    wide: { ...bandCommon, body: { x: 64, y: 152, w: 1152, h: 498 }, aside: "row" },
  },
  column: {
    id: "column",
    cover: { panel: { x: 0, y: 0, w: 360, h: 720 }, logo: { x: 48, y: 48, w: 140, h: 30 }, x: 408 },
    full: {
      panel: { x: 0, y: 0, w: 360, h: 720 },
      tracker: { x: 408, y: 20, w: 808 },
      title: { x: 408, y: 44, w: 808, h: 74 },
      body: { x: 408, y: 140, w: 808, h: 510 },
      aside: "panel",
      footer: { x: 408, w: 808 },
      logo: { x: 48, y: 668, w: 120, h: 24, onPanel: true },
    },
    wide: {
      panel: { x: 0, y: 0, w: 40, h: 720 },
      tracker: { x: 88, y: 20, w: 1128 },
      title: { x: 88, y: 44, w: 1128, h: 74 },
      body: { x: 88, y: 140, w: 1128, h: 510 },
      aside: "row",
      footer: { x: 88, w: 1128 },
      logo: { x: 1048, y: 673, w: 112, h: 22 },
    },
  },
  "column-right": {
    id: "column-right",
    cover: { panel: { x: 920, y: 0, w: 360, h: 720 }, logo: { x: 968, y: 48, w: 140, h: 30 }, x: 64 },
    full: {
      panel: { x: 920, y: 0, w: 360, h: 720 },
      tracker: { x: 64, y: 20, w: 808 },
      title: { x: 64, y: 44, w: 808, h: 74 },
      body: { x: 64, y: 140, w: 808, h: 510 },
      aside: "panel",
      footer: { x: 64, w: 808 },
      logo: { x: 968, y: 668, w: 120, h: 24, onPanel: true },
    },
    wide: {
      panel: { x: 1240, y: 0, w: 40, h: 720 },
      tracker: { x: 64, y: 20, w: 1128 },
      title: { x: 64, y: 44, w: 1128, h: 74 },
      body: { x: 64, y: 140, w: 1128, h: 510 },
      aside: "row",
      footer: { x: 64, w: 1128 },
      logo: { x: 1024, y: 673, w: 112, h: 22 },
    },
  },
  "takeaway-bar": {
    id: "takeaway-bar",
    cover: { panel: { x: 0, y: 512, w: 1280, h: 208 }, logo: { x: 64, y: 48, w: 140, h: 30 }, x: 64 },
    full: barForm({ x: 0, y: 596, w: 1280, h: 124 }, 408, 558, { x: 1112, y: 616, w: 104, h: 22 }, { x: 1112, y: 668, w: 104, h: 24 }),
    wide: barForm({ x: 0, y: 672, w: 1280, h: 48 }, 484, 634, { x: 988, y: 685, w: 104, h: 22 }, { x: 1120, y: 684, w: 96, h: 24 }),
  },
  editorial: {
    id: "editorial",
    cover: { panel: editorialRule, logo: { x: 1068, y: 669, w: 140, h: 30 }, x: 392 },
    full: { ...editorialCommon, body: { x: 376, y: 178, w: 832, h: 472 }, aside: "lead", lead: { x: 72, y: 178, w: 264, h: 472 } },
    // As wide as the column design's content: at the rules' full width a space at the end of a line could hang past it.
    wide: { ...editorialCommon, body: { x: 72, y: 178, w: 1128, h: 472 }, aside: "row" },
  },
  open: {
    id: "open",
    badge: "ellipse",
    cover: { panel: openRule, logo: { x: 64, y: 48, w: 140, h: 30 }, x: 64 },
    full: openForm,
    wide: openForm,
  },
  "big-number": {
    id: "big-number",
    cover: { panel: { x: 64, y: 144, w: 384, h: 8 }, logo: { x: 64, y: 48, w: 140, h: 30 }, x: 496 },
    // The thick rule stands over the figure; on a slide without one it is at the top edge and the content takes the width.
    full: { ...bigNumberCommon, panel: { x: 64, y: 140, w: 384, h: 8 }, body: { x: 496, y: 140, w: 720, h: 510 }, lead: { x: 64, y: 160, w: 384, h: 490 } },
    wide: { ...bigNumberCommon, panel: { x: 64, y: 0, w: 384, h: 8 }, body: { x: 64, y: 140, w: 1152, h: 510 } },
  },
  compact: {
    id: "compact",
    dense: true,
    cover: { panel: { x: 40, y: 80, w: 1200, h: 3 }, logo: { x: 1100, y: 40, w: 140, h: 28 }, x: 40 },
    // The thick rule stands over the so-what; on a slide without one it is just above the source line.
    full: { ...compactCommon, panel: { x: 40, y: 584, w: 1200, h: 3 }, body: { x: 40, y: 112, w: 1200, h: 462 }, lead: { x: 40, y: 592, w: 1200, h: 64 } },
    wide: { ...compactCommon, panel: { x: 40, y: 655, w: 1200, h: 3 }, body: { x: 40, y: 112, w: 1200, h: 532 } },
  },
};
