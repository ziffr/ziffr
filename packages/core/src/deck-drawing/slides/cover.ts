// The cover slide (spec 0069; GLOSSARY: Slide, Slide Type): the deck's name, the period and the day, and an agenda made
// from the headlines that follow, in the form its Deck Design gives, with the deck's accent and cover art. It reads no
// Metric. Pure.
import { coverArt, type CoverArt } from "./art";
import type { DeckDesignId } from "../designs";
import { badge, barArrow } from "../frame";
import { para, type Box, type Obj } from "../objects";
import type { AgendaEntry, Region, SlideType } from "../slide-type";
import type { Role } from "../theme";

/** What the cover says. */
export type CoverContent = { art?: CoverArt; subtitle?: string } & { title: string; period: string; date: string; footer: string; agenda: AgendaEntry[] };

const number = (i: number) => String(i + 1).padStart(2, "0");

/** The deck's name in its box: the largest size that keeps it to two lines without cutting a word apart; a longer one
 * takes three lines, as large as it still can. */
function title({ pen, measure }: Region, words: string, box: Box, color: Role, look: { sizes?: number[]; bold?: boolean; valign?: "top" | "bottom" } = {}): Obj {
  const { sizes = [96, 56, 40], bold = true, valign = "bottom" } = look;
  const setting = (size: number) => ({ size, face: "head" as const, bold });
  const whole = (size: number) => words.split(/\s+/).every((word) => measure.width(word, setting(size)) <= box.w * 0.92);
  const within = (lines: number) => (s: number) => measure.wrap(words, box.w, setting(s)).length <= lines && whole(s);
  const two = sizes.find(within(2));
  const size = two ?? [40, 32].find(within(3)) ?? 26;
  const set = measure.fit(measure.balance(words, box.w, setting(size)), box.w, setting(size), two ? 2 : 3);
  // Room under a bottom-set name for the letters that reach below the line in some fonts.
  return pen.text(box, [set], { size, color, face: "head", bold, line: 1.12, valign, inset: [0, 0, 0, valign === "bottom" ? 12 : 0], placeholder: "title", role: "title" });
}

/** One line of words in a size, cut where it does not fit. */
function oneLine({ pen, measure }: Region, words: string, x: number, y: number, w: number, size: number, color: Role): Obj {
  return pen.text({ x, y, w, h: Math.ceil(size * 1.5) }, [measure.fit(words, w, { size }, 1)], { size, color });
}

/** The line under the name (the period and the deck's cover line) and the day under that. */
function facts(region: Region, content: CoverContent, x: number, y: number, w: number, [first, second]: [Role, Role]): Obj[] {
  return [oneLine(region, [content.period, content.subtitle].filter(Boolean).join(" · "), x, y, w, 22, first), oneLine(region, content.date, x, y + 38, w, 14, second)];
}

/** The footer words, small, in at most two lines. */
function footer({ pen, measure }: Region, words: string, box: Box = { x: 64, y: 664, w: 440, h: 34 }): Obj[] {
  return words ? [pen.text(box, [measure.fit(words, box.w, { size: 11 }, 2)], { size: 11, color: "muted", line: 1.4, role: "footer" })] : [];
}

/** Rising columns as ornament, not a chart: no baseline, no figures. The tallest is in the deck's accent. */
function rising({ pen }: Region, x: number, base: number, heights: number[], w: number, gap: number, rest: Role, opacity?: number): Obj[] {
  return heights.map((h, i) => {
    const last = i === heights.length - 1;
    return pen.rect({ x: x + i * (w + gap), y: base - h, w, h }, last ? "coveraccent" : rest, { role: "bleed", ...(last || !opacity ? {} : { opacity }) });
  });
}

/** The column designs: the agenda in the panel with an accent edge, the name large beside it, and the art (or rising
 * columns that bleed off the bottom edge) under the facts. */
function column(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const { panel, x } = design.cover;
  const ix = panel.x + 48;
  const objects: Obj[] = [pen.rect({ x: panel.x === 0 ? panel.w - 8 : panel.x, y: 0, w: 8, h: 720 }, "coveraccent", { role: "bleed" })];
  if (content.agenda.length) objects.push(pen.text({ x: ix, y: 128, w: 264, h: 18 }, ["Agenda"], { size: 12, color: "panelmark", bold: true, caps: true, track: 0.14 }));
  let y = 164;
  for (const [i, entry] of content.agenda.entries()) {
    const headline = measure.fit(entry.headline, 216, { size: 12 }, 12);
    const tall = 20 + headline.split("\n").length * 17;
    const pitch = Math.max(104, tall + 30);
    // Whole entries only: one that does not fit is left out, never cut.
    if (y + pitch > 704) break;
    objects.push(pen.rect({ x: ix, y, w: 264, h: 1 }, "panelmark", { opacity: 0.4 }));
    objects.push(pen.text({ x: ix, y: y + 14, w: 44, h: 34 }, [number(i)], { size: 22, color: "panelmark", face: "head", wrap: false }));
    objects.push(pen.text({ x: ix + 48, y: y + 18, w: 216, h: tall + 4 }, [para(entry.section), ...(headline ? [para(headline, { size: 12, bold: false })] : [])], { color: "paneltext", bold: true, line: 1.4 }));
    y += pitch;
  }
  objects.push(title(region, content.title, { x, y: 116, w: 808, h: 256 }, "ink"));
  objects.push(pen.rect({ x, y: 392, w: 96, h: 7 }, "coveraccent"));
  objects.push(...facts(region, content, x, 416, 808, ["ink", "muted"]));
  objects.push(...(content.art ? coverArt(pen, content.art, { x, y: 502, w: 760, h: 142 }) : rising(region, x + 472, 720, [54, 76, 70, 104, 124, 150, 204], 36, 14, "neutral2")));
  objects.push(...footer(region, content.footer, { x, y: 664, w: 440, h: 34 }));
  return objects;
}

/** An agenda entry's words under its number: the section in bold, the fitted headline beneath it, in a column 270 wide. */
function agendaWords({ pen, measure }: Region, entry: AgendaEntry, x: number, y: number, h: number): Obj {
  const headline = measure.fit(entry.headline, 270, { size: 12 }, 5);
  return pen.text({ x, y, w: 270, h }, [para(entry.section), ...(headline ? [para(headline, { size: 12, color: "muted", bold: false })] : [])], { bold: true, line: 1.4 });
}

/** The band cover: the name, its facts and the art on the band; under it the agenda in columns, each headed by a heavy
 * accent rule and a large number. */
function band(content: CoverContent, region: Region): Obj[] {
  const { pen } = region;
  const w = content.art ? 776 : 880;
  const objects: Obj[] = content.art ? coverArt(pen, content.art, { x: 856, y: 140, w: 360, h: 228 }) : rising(region, 992, 440, [48, 76, 66, 108, 144, 196], 28, 12, "panelmark", 0.25);
  objects.push(title(region, content.title, { x: 64, y: 92, w, h: 244 }, "paneltext"));
  objects.push(pen.rect({ x: 64, y: 346, w: 96, h: 7 }, "coveraccent"));
  objects.push(...facts(region, content, 64, 364, w, ["paneltext", "panelmark"]));
  content.agenda.slice(0, 4).forEach((entry, i) => {
    const x = 64 + i * 294;
    objects.push(pen.rect({ x, y: 476, w: 270, h: 4 }, "coveraccent"));
    objects.push(pen.text({ x, y: 492, w: 270, h: 42 }, [number(i)], { size: 32, color: "accent", face: "head", wrap: false }));
    objects.push(agendaWords(region, entry, x, 540, 112));
  });
  objects.push(...footer(region, content.footer));
  return objects;
}

/** The open cover: no panel; a large pale circle off the top corner, the art or a solid circle on it, round marks
 * under the name and round badges in the agenda. */
function open(content: CoverContent, region: Region): Obj[] {
  const { pen, design } = region;
  const objects: Obj[] = [pen.shape("ellipse", { x: 820, y: -200, w: 640, h: 640 }, { fill: "coveraccent", opacity: 0.12, role: "bleed" })];
  if (content.art) objects.push(...coverArt(pen, content.art, { x: 856, y: 130, w: 360, h: 220 }));
  else {
    objects.push(pen.shape("ellipse", { x: 944, y: 112, w: 232, h: 232 }, { fill: "coveraccent", role: "bleed" }));
    objects.push(pen.shape("ellipse", { x: 876, y: 300, w: 88, h: 88 }, { stroke: { color: "coveraccent", width: 4 }, role: "bleed" }));
  }
  objects.push(title(region, content.title, { x: 64, y: 96, w: 776, h: 244 }, "ink"));
  for (const i of [0, 1, 2]) objects.push(pen.shape("ellipse", { x: 64 + i * 24, y: 350, w: 12, h: 12 }, { fill: "coveraccent", opacity: 1 - i * 0.3 }));
  objects.push(...facts(region, content, 64, 376, 776, ["ink", "muted"]));
  content.agenda.slice(0, 4).forEach((entry, i) => {
    const x = 64 + i * 294;
    objects.push(pen.line([x + 40, 492], [x + 270, 492]), badge(pen, x + 16, 492, number(i), 16, "accent", "onaccent", design.badge));
    objects.push(agendaWords(region, entry, x, 524, 126));
  });
  objects.push(...footer(region, content.footer));
  return objects;
}

/** The takeaway bar: a progress strip at the top, the name above with the art (or three arrows) beside it, and the
 * agenda in the bar at the bottom, named on its arrow. */
function bar(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const { y, h } = design.cover.panel;
  const { x } = design.cover;
  const objects: Obj[] = [0, 1, 2, 3].map((i) => pen.rect({ x: i * 322, y: 0, w: i === 3 ? 314 : 316, h: 10 }, i ? "neutral2" : "coveraccent", { role: "bleed" }));
  if (content.art) objects.push(...coverArt(pen, content.art, { x: 856, y: 150, w: 360, h: 256 }));
  else [0, 1, 2].forEach((i) => objects.push(pen.shape("homePlate", { x: 896, y: 176 + i * 88, w: 184 + i * 68, h: 64 }, { fill: "coveraccent", opacity: [0.2, 0.5, 1][i], role: "bleed" })));
  const w = 776;
  objects.push(title(region, content.title, { x, y: 104, w, h: 244 }, "ink"));
  objects.push(pen.rect({ x, y: 366, w: 96, h: 7 }, "coveraccent"));
  objects.push(...facts(region, content, x, 390, w, ["ink", "muted"]));
  objects.push(...footer(region, content.footer, { x, y: y - 46, w: 440, h: 34 }));
  objects.push(pen.rect({ x: 0, y, w: 1280, h: 6 }, "coveraccent", { role: "bleed" }));
  if (content.agenda.length) {
    objects.push(barArrow(pen, { x: 0, y: y + 6, w: 200, h: h - 6 }));
    objects.push(pen.text({ x: 24, y: y + 6, w: 132, h: h - 6 }, ["Agenda"], { size: 22, color: "panel", bold: true, valign: "middle" }));
  }
  content.agenda.slice(0, 4).forEach((entry, i) => {
    const left = 232 + i * 250;
    objects.push(pen.text({ x: left, y: y + 24, w: 80, h: 40 }, [number(i)], { size: 26, color: "panelmark", face: "head", wrap: false }));
    const headline = measure.fit(entry.headline, 234, { size: 12 }, 5);
    objects.push(pen.text({ x: left, y: y + 72, w: 234, h: 126 }, [para(entry.section), ...(headline ? [para(headline, { size: 12, bold: false })] : [])], { color: "paneltext", bold: true, line: 1.4 }));
  });
  return objects;
}

/** The editorial cover: a masthead with the footer words and the period, the agenda in a narrow column at the left, a
 * large name beside it, and the art at the foot of the page. No filled area. */
function editorial(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const left = design.cover.panel.x;
  const { x } = design.cover;
  const objects: Obj[] = [];
  const small = { size: 11, bold: true, caps: true, track: 0.1 };
  if (content.footer) objects.push(pen.text({ x: left, y: 12, w: 720, h: 32 }, [measure.fit(content.footer, 720, small, 2)], { ...small, color: "muted", line: 1.4, valign: "bottom", role: "footer" }));
  if (content.period) objects.push(pen.text({ x: 856, y: 18, w: 352, h: 26 }, [measure.fit(content.period, 352, { size: 16, face: "head" }, 1)], { size: 16, color: "accent", face: "head", align: "right", valign: "bottom" }));
  if (content.agenda.length) objects.push(pen.text({ x: left, y: 80, w: 264, h: 24 }, ["Agenda"], { size: 16, color: "accent", face: "head" }));
  let y = 120;
  for (const [i, entry] of content.agenda.entries()) {
    const headline = measure.fit(entry.headline, 216, { size: 12 }, 12);
    const tall = 28 + headline.split("\n").length * 17;
    const pitch = Math.max(88, tall + 28);
    // Whole entries only: one that does not fit is left out, never cut.
    if (y + pitch > 648) break;
    objects.push(pen.line([left, y], [left + 264, y]));
    objects.push(pen.text({ x: left, y: y + 12, w: 216, h: tall + 4 }, [para(entry.section, { size: 18, face: "head" }), ...(headline ? [para(headline, { color: "muted" })] : [])], { size: 12, line: 1.4 }));
    objects.push(pen.text({ x: left + 224, y: y + 12, w: 40, h: 30 }, [number(i)], { size: 22, color: "accent", face: "head", align: "right", wrap: false }));
    y += pitch;
  }
  // Without art the name and what follows it stand lower, so the page is not heavy at the top.
  const down = content.art ? 0 : 96;
  objects.push(pen.line([360, 80], [360, 636]), title(region, content.title, { x, y: 88 + down, w: 816, h: 252 }, "ink", { bold: false }));
  objects.push(pen.rect({ x, y: 364 + down, w: 96, h: 5 }, "coveraccent"));
  if (content.subtitle) objects.push(pen.text({ x, y: 392 + down, w: 816, h: 76 }, [measure.fit(content.subtitle, 816, { size: 26, face: "head" }, 2)], { size: 26, face: "head", line: 1.3 }));
  objects.push(oneLine(region, content.date, x, (content.subtitle ? 480 : 392) + down, 816, 14, "muted"));
  if (content.art) objects.push(...coverArt(pen, content.art, { x, y: 520, w: 816, h: 116 }));
  return objects;
}

/** The sizes the cover's period takes at the left of the big number design. */
const PERIOD_SIZES = [144, 96, 56, 40] as const;

/** The big number cover: the period large in the left third, on a pale column that hangs from a thick accent rule, its
 * year and the art under it; the name, its facts and the agenda in rows at the right. */
function bigNumber(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const { panel, x } = design.cover;
  const [left, w] = [panel.x, panel.w];
  const objects: Obj[] = [pen.rect({ x: left, y: panel.y + panel.h, w, h: 720 - panel.y - panel.h }, "coveraccent", { opacity: 0.09, role: "bleed" }), pen.rect(panel, "coveraccent", { role: "bleed" })];
  // The words in the column stand a little in from its edges.
  const [ix, iw] = [left + 24, w - 48];
  // "Q3 2026" is written as a large "Q3" over "2026"; words without a year at their end stay together.
  const [, lead = content.period, year = ""] = /^(.*\S)\s+(\d{4})$/.exec(content.period) ?? [];
  // The year follows the words before it, however many lines they took.
  let below = 176;
  if (lead) {
    const setting = (size: number) => ({ size, face: "head" as const, bold: true });
    const size = PERIOD_SIZES.find((s) => measure.width(lead, setting(s)) <= iw * 0.92) ?? 40;
    const set = measure.fit(lead, iw, setting(size), size === 40 ? 3 : 1);
    const tall = Math.ceil(set.split("\n").length * size * 1.3) + 8;
    objects.push(pen.text({ x: ix, y: below, w: iw, h: tall }, [set], { size, color: "accent", face: "head", bold: true, line: 1.3, valign: "middle" }));
    below += tall;
  }
  if (year) objects.push(pen.text({ x: ix, y: below, w: iw, h: 80 }, [year], { size: 56, face: "head", bold: true, line: 1.3, wrap: false }));
  objects.push(...(content.art ? coverArt(pen, content.art, { x: ix, y: 480, w: iw, h: 150 }) : rising(region, ix, 632, [32, 52, 44, 72, 96, 132], 40, 19, "coveraccent", 0.25)));
  objects.push(title(region, content.title, { x, y: 136, w: 720, h: 150 }, "ink", { sizes: [56, 40], valign: "top" }));
  if (content.subtitle) objects.push(oneLine(region, content.subtitle, x, 292, 720, 22, "ink"));
  objects.push(oneLine(region, content.date, x, content.subtitle ? 330 : 292, 720, 14, "muted"));
  content.agenda.slice(0, 4).forEach((entry, i) => {
    const y = 416 + i * 58;
    objects.push(pen.line([x, y], [x + 720, y], i ? {} : { color: "ink", width: 2 }));
    objects.push(pen.text({ x, y: y + 10, w: 40, h: 24 }, [number(i)], { size: 16, color: "accent", face: "head", bold: true, wrap: false }));
    objects.push(pen.text({ x: x + 56, y: y + 11, w: 168, h: 40 }, [measure.fit(entry.section, 168, { size: 14, bold: true }, 2)], { bold: true, line: 1.35 }));
    objects.push(pen.text({ x: x + 240, y: y + 8, w: 480, h: 48 }, [measure.fit(entry.headline, 480, { size: 12 }, 3)], { size: 12, color: "muted", line: 1.3 }));
  });
  objects.push(...footer(region, content.footer, { x: ix, y: 664, w: iw, h: 34 }));
  return objects;
}

/** The compact cover: the footer words on top, a masthead block with the name, its facts and the art, and the agenda
 * as the rows of a table across the width. */
function compact(content: CoverContent, region: Region): Obj[] {
  const { pen, measure, design } = region;
  const { panel, x: ix } = design.cover;
  const { x, w } = panel;
  const objects: Obj[] = [pen.rect({ x, y: panel.y, w: 8, h: panel.h }, "coveraccent", { role: "bleed" })];
  const small = { size: 11, bold: true, caps: true, track: 0.1 };
  if (content.footer) objects.push(pen.text({ x, y: 40, w: 800, h: 32 }, [measure.fit(content.footer, 800, small, 2)], { ...small, color: "muted", line: 1.4, valign: "bottom", role: "footer" }));
  objects.push(...(content.art ? coverArt(pen, content.art, { x: 856, y: 136, w: 344, h: 160 }) : rising(region, 952, 304, [36, 54, 48, 72, 66, 92, 108, 102, 132, 160], 16, 10, "panelmark", 0.3)));
  objects.push(title(region, content.title, { x: ix, y: 100, w: 736, h: 150 }, "paneltext", { sizes: [40] }));
  objects.push(...facts(region, content, ix, 256, 736, ["paneltext", "panelmark"]));
  if (!content.agenda.length) return objects;
  objects.push(pen.text({ x, y: 364, w: 240, h: 18 }, ["Agenda"], { ...small, color: "accent" }), pen.line([x, 390], [x + w, 390], { color: "ink", width: 2 }));
  content.agenda.slice(0, 4).forEach((entry, i) => {
    const y = 392 + i * 67;
    objects.push(pen.text({ x, y: y + 15, w: 48, h: 34 }, [number(i)], { size: 22, color: "accent", face: "head", wrap: false }));
    objects.push(pen.text({ x: x + 56, y: y + 18, w: 224, h: 40 }, [measure.fit(entry.section, 224, { size: 14, bold: true }, 2)], { bold: true, line: 1.35 }));
    objects.push(pen.text({ x: x + 304, y: y + 18, w: w - 304, h: 40 }, [measure.fit(entry.headline, w - 304, { size: 14 }, 2)], { line: 1.35 }));
    objects.push(pen.line([x, y + 67], [x + w, y + 67]));
  });
  return objects;
}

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
    // A name of three lines pushes the art down.
    ...(art ? coverArt(pen, art, { x: 64, y: Math.max(446, under + 48), w: 660, h: 626 - Math.max(446, under + 48) }) : []),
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

/** How each design's cover is drawn. */
const COVERS: Record<DeckDesignId, (content: CoverContent, region: Region) => Obj[]> = {
  kicker: kickerCover,
  band,
  column,
  "column-right": column,
  "takeaway-bar": bar,
  editorial,
  open,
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
