// The cover slide (spec 0069; GLOSSARY: Slide, Slide Type): the deck's name, the period and the day, and an agenda made
// from the headlines that follow, in the form its Deck Design gives. It reads no Metric. Pure.
import { coverArt, type CoverArt } from "./art";
import type { DeckDesignId } from "../designs";
import { badge, barArrow } from "../frame";
import { para, type Obj } from "../objects";
import type { AgendaEntry, Region, SlideType } from "../slide-type";
import type { Role } from "../theme";

/** What the cover says. */
export type CoverContent = { art?: CoverArt; subtitle?: string } & { title: string; period: string; date: string; footer: string; agenda: AgendaEntry[] };

const number = (i: number) => String(i + 1).padStart(2, "0");

/** The deck's name in its place: the largest size that keeps it to two lines, or three in the smallest. A `large` one
 * starts bigger, is not bold and stands on the bottom of a taller box, with room under it for the letters that reach
 * below the line in some fonts; it takes no size that would cut a word apart. */
function title({ pen, measure }: Region, words: string, x: number, y: number, w: number, color: Role, large = false): Obj {
  const bold = !large;
  const setting = (size: number) => ({ size, face: "head" as const, bold });
  const whole = (size: number) => words.split(/\s+/).every((word) => measure.width(word, setting(size)) <= w * 0.92);
  const fits = (size: number) => measure.wrap(words, w, setting(size)).length <= 2 && (!large || whole(size));
  const size = (large ? [96, 56, 40] : [56, 40]).find(fits) ?? 26;
  const set = measure.fit(measure.balance(words, w, setting(size)), w, setting(size), size === 26 ? 3 : 2);
  return pen.text({ x, y, w, h: large ? 240 : 140 }, [set], { size, color, face: "head", bold, line: 1.15, valign: large ? "bottom" : "top", inset: [0, 0, 0, large ? 16 : 0], placeholder: "title", role: "title" });
}

/** The period and the day under the name, and the footer words at the bottom. */
function facts({ pen, measure }: Region, content: CoverContent, x: number, y: number, w: number, tone: [Role, Role], footerY = 664): Obj[] {
  return [
    pen.text({ x, y, w, h: 28 }, [measure.fit(content.period, w, { size: 18 }, 1)], { size: 18, color: tone[0] }),
    pen.text({ x, y: y + 32, w, h: 24 }, [measure.fit(content.date, w, { size: 14 }, 1)], { color: tone[1] }),
    ...(content.footer ? [pen.text({ x, y: footerY, w: 440, h: 34 }, [measure.fit(content.footer, 440, { size: 11 }, 2)], { size: 11, color: "muted", line: 1.4, role: "footer" })] : []),
  ];
}

/** The column designs: the agenda in the panel, the name beside it, columns that bleed off the bottom edge. */
function column(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const ix = design.cover.panel.x + 48;
  const { x } = design.cover;
  const objects: Obj[] = [];
  if (content.agenda.length) objects.push(pen.text({ x: ix, y: 160, w: 264, h: 18 }, ["Agenda"], { size: 12, color: "panelmark", bold: true, caps: true, track: 0.14 }));
  let y = 196;
  for (const [i, entry] of content.agenda.entries()) {
    const headline = measure.fit(entry.headline, 218, { size: 12 }, 12);
    const tall = 20 + headline.split("\n").length * 17;
    const pitch = Math.max(96, tall + 30);
    // Whole entries only: one that does not fit is left out, never cut.
    if (y + pitch > 704) break;
    objects.push(pen.rect({ x: ix, y, w: 264, h: 1 }, "panelmark", { opacity: 0.4 }));
    objects.push(badge(pen, ix + 16, y + 32, number(i), 16, "panelmark", "panel"));
    objects.push(pen.text({ x: ix + 46, y: y + 18, w: 218, h: tall + 4 }, [para(entry.section), para(headline, { size: 12, color: "panelmark", bold: false })], { color: "paneltext", bold: true, line: 1.4 }));
    y += pitch;
  }
  // The columns that bleed off the bottom edge are decoration, not a chart: no baseline, no figures.
  [54, 76, 70, 104, 124, 150, 182].forEach((h, i) => objects.push(pen.rect({ x: x + 480 + i * 44, y: 720 - h, w: 28, h }, "neutral2", { role: "bleed" })));
  objects.push(pen.rect({ x, y: 236, w: 56, h: 4 }, "accent"), title(region, content.title, x, 262, 808, "ink"));
  objects.push(...facts(region, content, x, 420, 440, ["ink", "muted"]));
  return objects;
}

/** The name above and the agenda in columns under it. The colours are those of the ground the name stands on: the
 * short mark, the name and the day. */
const stacked =
  ([mark, ink, small]: [Role, Role, Role]) =>
  (content: CoverContent, region: Region): Obj[] => {
    const { pen, measure, design } = region;
    const objects: Obj[] = [pen.rect({ x: 64, y: 156, w: 56, h: 4 }, mark), title(region, content.title, 64, 180, 900, ink)];
    objects.push(...facts(region, content, 64, 340, 640, [ink, small]));
    content.agenda.slice(0, 4).forEach((entry, i) => {
      const x = 64 + i * 294;
      objects.push(pen.line([x, 472], [x + 270, 472], { color: "ink" }), badge(pen, x + 16, 504, number(i), 16, "accent", "onaccent", design.badge));
      const headline = measure.fit(entry.headline, 270, { size: 12 }, 5);
      objects.push(pen.text({ x, y: 528, w: 270, h: 126 }, [para(entry.section), para(headline, { size: 12, color: "muted", bold: false })], { bold: true, line: 1.4 }));
    });
    return objects;
  };

/** The takeaway bar: the name above, and the agenda in the bar at the bottom, named on its arrow. */
function bar(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const { y, h } = design.cover.panel;
  const { x } = design.cover;
  const objects: Obj[] = [pen.rect({ x, y: 160, w: 56, h: 4 }, "accent"), title(region, content.title, x, 184, 1152, "ink")];
  objects.push(...facts(region, content, x, 344, 640, ["ink", "muted"], y - 50));
  if (content.agenda.length) {
    objects.push(barArrow(pen, { x: 0, y, w: 200, h }));
    objects.push(pen.text({ x: 24, y, w: 132, h }, ["Agenda"], { size: 22, color: "panel", bold: true, valign: "middle" }));
  }
  content.agenda.slice(0, 4).forEach((entry, i) => {
    const left = 232 + i * 250;
    objects.push(badge(pen, left + 16, y + 40, number(i), 16, "panelmark", "panel"));
    const headline = measure.fit(entry.headline, 234, { size: 12 }, 5);
    objects.push(pen.text({ x: left, y: y + 68, w: 234, h: 126 }, [para(entry.section), para(headline, { size: 12, color: "panelmark", bold: false })], { color: "paneltext", bold: true, line: 1.4 }));
  });
  return objects;
}

/** The editorial cover: the agenda in a narrow column at the left, and a large name beside it. */
function editorial(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const left = design.cover.panel.x;
  const { x } = design.cover;
  const objects: Obj[] = [];
  if (content.agenda.length) objects.push(pen.text({ x: left, y: 96, w: 264, h: 24 }, ["Agenda"], { size: 16, color: "accent", face: "head" }));
  let y = 136;
  for (const [i, entry] of content.agenda.entries()) {
    const headline = measure.fit(entry.headline, 216, { size: 12 }, 12);
    const tall = 28 + headline.split("\n").length * 17;
    const pitch = Math.max(76, tall + 24);
    // Whole entries only: one that does not fit is left out, never cut.
    if (y + pitch > 640) break;
    objects.push(pen.line([left, y], [left + 264, y]));
    objects.push(pen.text({ x: left, y: y + 10, w: 216, h: tall + 4 }, [para(entry.section, { size: 18, face: "head" }), para(headline, { color: "muted" })], { size: 12, line: 1.4 }));
    objects.push(pen.text({ x: left + 224, y: y + 10, w: 40, h: 30 }, [number(i)], { size: 22, color: "accent", face: "head", align: "right", wrap: false }));
    y += pitch;
  }
  objects.push(pen.line([352, 96], [352, 618]), title(region, content.title, x, 128, 816, "ink", true));
  objects.push(pen.rect({ x, y: 392, w: 96, h: 3 }, "accent"));
  objects.push(...facts(region, content, x, 420, 640, ["ink", "muted"], 668));
  return objects;
}

/** The sizes the cover's period takes at the left of the big number design. */
const PERIOD_SIZES = [144, 96, 56, 40] as const;

/** The big number cover: the period large in the left third under the thick rule, its year under it; the name, the day
 * and the agenda in rows at the right. */
function bigNumber(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const { panel, x } = design.cover;
  const [left, w] = [panel.x, panel.w];
  const objects: Obj[] = [];
  // "Q3 2026" is written as a large "Q3" over "2026"; words without a year at their end stay together.
  const [, lead = content.period, year = ""] = /^(.*\S)\s+(\d{4})$/.exec(content.period) ?? [];
  // The year follows the words before it, however many lines they took.
  let below = 168;
  if (lead) {
    const setting = (size: number) => ({ size, face: "head" as const, bold: true });
    const size = PERIOD_SIZES.find((s) => measure.width(lead, setting(s)) <= w * 0.92) ?? 40;
    const set = measure.fit(lead, w, setting(size), size === 40 ? 3 : 1);
    const tall = Math.ceil(set.split("\n").length * size * 1.3) + 8;
    objects.push(pen.text({ x: left, y: below, w, h: tall }, [set], { size, color: "accent", face: "head", bold: true, line: 1.3, valign: "middle" }));
    below += tall;
  }
  if (year) objects.push(pen.text({ x: left, y: below, w, h: 80 }, [year], { size: 56, face: "head", bold: true, line: 1.3, wrap: false }));
  objects.push(title(region, content.title, x, 136, 720, "ink"));
  objects.push(pen.text({ x, y: 300, w: 720, h: 24 }, [measure.fit(content.date, 720, { size: 14 }, 1)], { color: "muted" }));
  content.agenda.slice(0, 4).forEach((entry, i) => {
    const y = 416 + i * 58;
    objects.push(pen.line([x, y], [x + 720, y]));
    objects.push(pen.text({ x, y: y + 10, w: 40, h: 24 }, [number(i)], { size: 16, color: "accent", face: "head", bold: true, wrap: false }));
    objects.push(pen.text({ x: x + 56, y: y + 11, w: 168, h: 40 }, [measure.fit(entry.section, 168, { size: 14, bold: true }, 2)], { bold: true, line: 1.35 }));
    objects.push(pen.text({ x: x + 240, y: y + 8, w: 480, h: 48 }, [measure.fit(entry.headline, 480, { size: 12 }, 3)], { size: 12, color: "muted", line: 1.3 }));
  });
  if (content.footer) objects.push(pen.text({ x: left, y: 664, w, h: 34 }, [measure.fit(content.footer, w, { size: 11 }, 2)], { size: 11, color: "muted", line: 1.4, role: "footer" }));
  return objects;
}

/** The compact cover: the footer words over a thick rule, the name small under it, and the agenda as the rows of a
 * table across the width. */
function compact(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const { x, w } = design.cover.panel;
  const objects: Obj[] = [];
  const small = { size: 11, bold: true, caps: true, track: 0.1 };
  if (content.footer) objects.push(pen.text({ x, y: 40, w: 800, h: 32 }, [measure.fit(content.footer, 800, small, 2)], { ...small, color: "muted", line: 1.4, valign: "bottom", role: "footer" }));
  const setting = (size: number) => ({ size, face: "head" as const, bold: true });
  const size = [40, 26].find((s) => measure.wrap(content.title, 960, setting(s)).length <= 2) ?? 22;
  const set = measure.fit(measure.balance(content.title, 960, setting(size)), 960, setting(size), size === 22 ? 3 : 2);
  objects.push(pen.text({ x, y: 112, w: 960, h: 112 }, [set], { size, face: "head", bold: true, line: 1.2, placeholder: "title", role: "title" }));
  objects.push(pen.text({ x, y: 240, w, h: 28 }, [measure.fit(content.period, w, { size: 18 }, 1)], { size: 18 }));
  objects.push(pen.text({ x, y: 272, w, h: 24 }, [measure.fit(content.date, w, { size: 14 }, 1)], { color: "muted" }));
  if (!content.agenda.length) return objects;
  objects.push(pen.text({ x, y: 352, w: 240, h: 18 }, ["Agenda"], { ...small, color: "accent" }), pen.line([x, 378], [x + w, 378], { color: "ink" }));
  content.agenda.slice(0, 4).forEach((entry, i) => {
    const y = 380 + i * 56;
    objects.push(pen.text({ x, y: y + 10, w: 40, h: 22 }, [number(i)], { size: 13, color: "accent", bold: true, wrap: false }));
    objects.push(pen.text({ x: x + 56, y: y + 10, w: 224, h: 40 }, [measure.fit(entry.section, 224, { size: 13, bold: true }, 2)], { size: 13, bold: true, line: 1.35 }));
    objects.push(pen.text({ x: x + 304, y: y + 10, w: w - 304, h: 40 }, [measure.fit(entry.headline, w - 304, { size: 13 }, 2)], { size: 13, line: 1.35 }));
    objects.push(pen.line([x, y + 56], [x + w, y + 56]));
  });
  return objects;
}

/** How each design's cover is drawn. */
/** The kicker cover: a short bar, the title, the line under it and the art on the dark side; the agenda at the right. */
function kickerCover({ title: words, period, subtitle, art, agenda }: CoverContent, { pen, measure }: Region): Obj[] {
  const set = measure.fit(measure.balance(words, 620, { size: 56, face: "head", bold: true }), 620, { size: 56, face: "head", bold: true }, 3);
  const lines = measure.wrap(set, 620, { size: 56, face: "head", bold: true }).length;
  const under = 236 + lines * 64 + 16;
  const pitch = Math.min(76, 450 / Math.max(1, agenda.length));
  return [
    pen.rect({ x: 64, y: 208, w: 98, h: 7 }, "coveraccent"),
    pen.text({ x: 64, y: 236, w: 640, h: lines * 64 + 8 }, [set], { size: 56, color: "covertext", face: "head", bold: true, line: 1.12, role: "title", placeholder: "title" }),
    pen.text({ x: 64, y: under, w: 640, h: 32 }, [measure.fit([period, subtitle].filter(Boolean).join(" · "), 640, { size: 22 }, 1)], { size: 22, color: "covertext", wrap: false }),
    ...(art ? coverArt(pen, art) : []),
    ...(agenda.length ? [pen.text({ x: 836, y: 152, w: 380, h: 20 }, ["Agenda"], { size: 13, bold: true, color: "accent", caps: true, track: 0.14, wrap: false })] : []),
    ...agenda.flatMap((entry, i) => {
      const top = 192 + i * pitch;
      return [
        pen.rect({ x: 836, y: top, w: 388, h: 1 }, "rule"),
        pen.text({ x: 836, y: top + pitch / 2 - 18, w: 52, h: 36 }, [String(i + 1).padStart(2, "0")], { size: 26, color: "accent", face: "head", wrap: false }),
        pen.text({ x: 900, y: top + pitch / 2 - 13, w: 324, h: 26 }, [measure.fit(entry.section, 324, { size: 18, bold: true }, 1)], { size: 18, bold: true, wrap: false }),
      ];
    }),
  ];
}

const COVERS: Record<DeckDesignId, (content: CoverContent, region: Region) => Obj[]> = {
  kicker: kickerCover,
  // The band design's name stands on its panel; the open design's on the slide itself.
  band: stacked(["panelmark", "paneltext", "panelmark"]),
  column,
  "column-right": column,
  "takeaway-bar": bar,
  editorial,
  open: stacked(["accent", "ink", "muted"]),
  "big-number": bigNumber,
  compact,
};

/** The cover. */
export const cover: SlideType<CoverContent> = {
  id: "cover",
  section: "Cover",
  agenda: false,
  cover: true,
  /**
   *
   */
  fill(slide, _data, deck) {
    const title = slide.headline ?? deck.name;
    return { headline: title, source: "", content: { title, period: deck.period, date: deck.date, footer: deck.footer, agenda: deck.agenda, art: deck.art, subtitle: deck.subtitle } };
  },
  /**
   *
   */
  draw: (content, region) => COVERS[region.design.id](content, region),
};
