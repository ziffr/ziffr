// What every content slide shares, placed by its Deck Design (spec 0069; GLOSSARY: Deck Design, Slide): the panel, the
// section tracker, the headline, a so-what, the source line, footer words, the Theme's logo and the page number. What is
// the same on every slide of one form is its layout (a PowerPoint slide layout); the rest is the slide's own. Pure.
import type { Design, Form } from "./designs";
import type { Measure } from "./measure";
import { createPen, keep, para, SLIDE, textBody, type Box, type Obj, type Para, type Pen, type ShapeObj } from "./objects";
import type { Aside, BigFigure } from "./slide-type";
import type { Emphasis, Role } from "./theme";

/** The Theme's logo: its picture as a data address, and its width over its height. */
export type Logo = { src: string; ratio: number } | null;

/** The layout a slide stands on: what is behind every slide of its form. */
export type SlideLayout = { name: string; objects: Obj[] };

/** The form of a slide in its design. */
export type SlideForm = "cover" | "full" | "wide";

/** The sizes a headline takes: the first that keeps it to two lines. */
const HEADLINE_SIZES = [26, 22, 18, 16, 14] as const;
const FOOTER_Y = 668;
const PAGE_W = 44;
const SMALL = 11;
const ARROW_W = 196;
/** The sizes a compact headline takes: the first at which its lines fit the box. */
const DENSE_SIZES = [26, 22, 18, 16] as const;
/** The width a compact slide's foot gives the so-what's heading. */
const FOOT_HEAD_W = 112;

/** The logo in the box a design gives it, as large as its shape allows. On a strong panel it stands on a plate of the
 * slide's own surface, so a logo made for the slides is read there too. */
export function logoObjects(logo: Logo, place: Box & { onPanel?: boolean }, align: "left" | "right", emphasis: Emphasis): Obj[] {
  if (!logo) return [];
  const ratio = logo.ratio > 0 ? logo.ratio : 3;
  const w = Math.min(place.w, place.h * ratio);
  const h = w / ratio;
  const x = align === "left" ? place.x : place.x + place.w - w;
  const y = place.y + (place.h - h) / 2;
  const picture: Obj = { type: "picture", id: "Logo", role: "logo", x, y, w, h, src: logo.src, alt: "Logo" };
  if (!place.onPanel || emphasis !== "strong") return [picture];
  return [{ type: "shape", shape: "rect", id: "Logo plate", role: "bleed", x: x - 6, y: y - 4, w: w + 12, h: h + 8, fill: "surface" }, picture];
}

/** The panel of a design, behind everything. */
export const panelObject = (box: Box): ShapeObj => ({ type: "shape", shape: "rect", id: "Design panel", role: "panel", ...box, fill: "panel" });

/** The arrow at the left end of a bar, which the heading of what the bar says stands on. */
export const barArrow = (pen: Pen, box: Box): ShapeObj => pen.shape("homePlate", box, { fill: "panelmark", role: "bleed" });

/** A so-what that says something; an empty one is none. */
export const soWhat = (aside: Aside | undefined): Aside | undefined => (aside?.points?.length || aside?.figure ? aside : undefined);

/** The thin ink rule that makes a double rule with the editorial design's panel. */
const mastheadRule = (panel: Box): Obj => ({ type: "line", id: "Masthead rule", x1: panel.x, y1: panel.y + panel.h + 4, x2: panel.x + panel.w, y2: panel.y + panel.h + 4, color: "ink", width: 1 });

/** The editorial design's rules above and under the headline. */
function editorialRules(g: Form): Obj[] {
  const y = g.title.y + g.title.h + 8;
  return [mastheadRule(g.panel), { type: "line", id: "Headline rule", x1: g.title.x, y1: y, x2: g.title.x + g.title.w, y2: y, color: "rule", width: 1 }];
}

/** The rules of the editorial cover: the second of the double rule, and the rule above the foot. */
export function editorialCoverRules(panel: Box): Obj[] {
  return [mastheadRule(panel), footerRule(panel.x, panel.w)];
}

/** The thin rule above the foot of a slide. */
export const footerRule = (x: number, w: number): Obj => ({ type: "line", id: "Footer rule", x1: x, y1: 660, x2: x + w, y2: 660, color: "rule", width: 1 });

/** The layout of the content slides of one form: panel, footer rule and logo. A design with a bar has no footer rule,
 * and an arrow in its tall bar; the editorial design also has rules above and under its headline. */
export function contentLayout(design: Design, form: "full" | "wide", logo: Logo, emphasis: Emphasis): SlideLayout {
  const g = design[form];
  if (design.id === "kicker") {
    const bar: Obj = { type: "shape", shape: "rect", id: "Design panel", role: "panel", ...g.panel, fill: "coveraccent" };
    return { name: `kicker, ${form}`, objects: [bar, ...logoObjects(logo, g.logo, "right", emphasis)] };
  }
  const rule = footerRule(g.footer.x, g.footer.w);
  const bar = g.aside === "bar";
  // A compact slide has a thin rule under its tabs, and one above the foot only where the thick rule stands higher.
  const tabRule: Obj = { type: "line", id: "Tab rule", x1: g.title.x, y1: 42, x2: g.title.x + g.title.w, y2: 42, color: "rule", width: 1 };
  const own: Obj[] = g.aside === "foot" ? [tabRule, ...(form === "full" ? [rule] : [])] : [...(design.id === "editorial" ? editorialRules(g) : []), rule];
  const under: Obj[] = bar ? (form === "full" ? [barArrow(createPen(), { ...g.panel, w: ARROW_W })] : []) : own;
  return { name: `${design.id}, ${form}`, objects: [panelObject(g.panel), ...under, ...logoObjects(logo, g.logo, g.logo.onPanel && !bar ? "left" : "right", emphasis)] };
}

/** A numbered badge: a square, or the design's own shape, with its number inside. */
export function badge(pen: Pen, cx: number, cy: number, label: string | number, r = 16, fill: Role = "accent", ink: Role = "onaccent", shape: "rect" | "ellipse" = "rect"): ShapeObj {
  return pen.shape(shape, { x: cx - r, y: cy - r, w: 2 * r, h: 2 * r }, {
    fill,
    role: "badge",
    body: textBody([String(label)], { size: 14, color: ink, bold: true, line: 1.4, align: "center", valign: "middle", wrap: false }),
  });
}

/** The headline in its place: its break chosen, in the largest size that keeps it to two lines. It stands on the bottom
 * of its box, so the distance to the content is the same for one line and two. The editorial design sets it larger and
 * not bold. */
function headlineObject(pen: Pen, measure: Measure, box: Box, words: string, color: Role, editorial: boolean, dense: boolean): Obj {
  const sizes: readonly number[] = dense ? DENSE_SIZES : editorial ? [40, ...HEADLINE_SIZES] : HEADLINE_SIZES;
  const bold = !editorial;
  const fits = (size: number) => {
    const lines = measure.wrap(words, box.w, { size, face: "head", bold }).length;
    // A compact slide's box is low: a large size stays only where all its lines fit in it.
    return lines <= 2 && (!dense || lines * size * 1.25 + 4 <= box.h);
  };
  const size = sizes.find(fits) ?? sizes[sizes.length - 1]!;
  const setting = { size, face: "head" as const, bold };
  const set = measure.fit(measure.balance(words, box.w, setting), box.w, setting, 2);
  return pen.text(box, [set], { size, color, face: "head", bold, line: editorial ? 1.18 : 1.25, valign: "bottom", inset: [0, 0, 0, 4], placeholder: "title", role: "title" });
}

type Tone = { words: Role; mark: Role };

/** So-what points one under another, each cut to the room it has. */
function points(pen: Pen, measure: Measure, box: Box, items: NonNullable<Aside["points"]>, tone: Tone): Obj[] {
  const shown = items.slice(0, 3);
  const pitch = Math.min(112, box.h / Math.max(1, shown.length));
  const lines = Math.max(2, Math.floor((pitch - 12) / (13 * 1.4)));
  return shown.flatMap((point, i) => {
    const y = box.y + i * pitch;
    const lead = measure.fit(point.lead, box.w, { size: 13, bold: true }, Math.min(2, lines - 1));
    const words = measure.fit(point.words, box.w, { size: 13 }, lines - measure.wrap(lead, box.w, { size: 13, bold: true }).length);
    const rule = i ? [pen.rect({ x: box.x, y: y - 9, w: box.w, h: 1 }, tone.mark, { opacity: 0.4 })] : [];
    return [...rule, pen.text({ x: box.x, y, w: box.w, h: pitch - 12 }, [para(lead, { bold: true }), para(words)], { size: 13, color: tone.words, line: 1.4 })];
  });
}

/** The so-what of a form with room beside the content: a heading, the points and the large figure at the bottom. */
function asideColumn(pen: Pen, measure: Measure, box: Box, aside: Aside, tone: Tone): Obj[] {
  const { x, y, w } = box;
  const bottom = y + box.h;
  const figure = aside.figure;
  const out: Obj[] = [];
  if (aside.points?.length) {
    out.push(pen.text({ x, y, w, h: 24 }, [measure.fit(aside.heading ?? "So what", w, { size: 12, bold: true, caps: true, track: 0.1 }, 1)], { size: 12, color: tone.mark, bold: true, caps: true, track: 0.1, line: 1.4 }));
    out.push(...points(pen, measure, { x, y: y + 42, w, h: (figure ? bottom - 140 : bottom) - y - 42 }, aside.points, tone));
  }
  if (figure) {
    const size = measure.width(figure.value, { size: 40, bold: true }) <= w * 0.92 ? 40 : 26;
    // The space under the line is for the letters that reach below it in some fonts.
    out.push(pen.text({ x, y: bottom - 124, w, h: 58 }, [measure.fit(figure.value, w, { size, bold: true }, 1)], { size, color: tone.mark, bold: true, line: 1.25, valign: "bottom", inset: [0, 0, 0, 6], wrap: false }));
    out.push(pen.text({ x, y: bottom - 62, w, h: 56 }, [measure.fit(figure.words, w, { size: 13 }, 3)], { size: 13, color: tone.words, line: 1.4 }));
  }
  return out;
}

/** The figure first, then the points, side by side in a box. */
function asideColumns(pen: Pen, measure: Measure, box: Box, aside: Aside, tone: Tone): Obj[] {
  const { x, y, w, h } = box;
  const columns: ({ figure: NonNullable<Aside["figure"]> } | { point: NonNullable<Aside["points"]>[number] })[] = [
    ...(aside.figure ? [{ figure: aside.figure }] : []),
    ...(aside.points ?? []).slice(0, 3).map((point) => ({ point })),
  ];
  const cw = (w - 24 * (columns.length - 1)) / columns.length;
  const out: Obj[] = [];
  columns.forEach((c, i) => {
    const cx = x + i * (cw + 24);
    const inner = cw - 12;
    out.push(pen.rect({ x: cx, y, w: 3, h }, tone.mark));
    if ("figure" in c) {
      out.push(pen.text({ x: cx + 12, y: y - 3, w: inner, h: 32 }, [measure.fit(c.figure.value, inner, { size: 22, bold: true }, 1)], { size: 22, color: tone.mark, bold: true, wrap: false }));
      out.push(pen.text({ x: cx + 12, y: y + 30, w: inner, h: h - 30 }, [measure.fit(c.figure.words, inner, { size: 12 }, Math.floor((h - 30) / (12 * 1.3)))], { size: 12, color: tone.words, line: 1.3 }));
    } else {
      const lead = measure.fit(c.point.lead, inner, { size: 12, bold: true }, 2);
      const lines = Math.floor(h / (12 * 1.36)) - measure.wrap(lead, inner, { size: 12, bold: true }).length;
      out.push(pen.text({ x: cx + 12, y, w: inner, h }, [para(lead, { bold: true }), para(measure.fit(c.point.words, inner, { size: 12 }, Math.max(1, lines)))], { size: 12, color: tone.words, line: 1.36 }));
    }
  });
  return out;
}

/** The so-what under the content of a wide form: its heading, then the columns. */
function asideRow(pen: Pen, measure: Measure, box: Box, aside: Aside): Obj[] {
  const { x, y, w } = box;
  const heading = pen.text({ x, y, w, h: 18 }, [measure.fit(aside.heading ?? "So what", w, { size: SMALL, bold: true, caps: true, track: 0.1 }, 1)], { size: SMALL, color: "accent", bold: true, caps: true, track: 0.1 });
  return [heading, ...asideColumns(pen, measure, { x, y: y + 24, w, h: box.h - 24 }, aside, { words: "ink", mark: "accent" })];
}

/** The so-what in a bar: its heading on the arrow, the columns beside it, short of the logo and page number. */
function asideBar(pen: Pen, measure: Measure, bar: Box, aside: Aside): Obj[] {
  const room = ARROW_W - 60;
  const heading = measure.fit(aside.heading ?? "So what", room, { size: 22, bold: true }, 3);
  return [
    pen.text({ x: bar.x + 24, y: bar.y, w: room, h: bar.h }, [heading], { size: 22, color: "panel", bold: true, line: 1.2, valign: "middle" }),
    ...asideColumns(pen, measure, { x: bar.x + 228, y: bar.y + 12, w: 860, h: bar.h - 24 }, aside, { words: "paneltext", mark: "panelmark" }),
  ];
}

/** The compact design's so-what: its heading at the left of the foot, the figure and the points beside it. */
function asideFoot(pen: Pen, measure: Measure, box: Box, aside: Aside): Obj[] {
  const { x, y, w, h } = box;
  const heading = { size: SMALL, bold: true, caps: true, track: 0.1 };
  const room = FOOT_HEAD_W - 12;
  return [
    pen.text({ x, y, w: room, h }, [measure.fit(aside.heading ?? "So what", room, heading, 3)], { ...heading, color: "accent", line: 1.4 }),
    ...asideColumns(pen, measure, { x: x + FOOT_HEAD_W, y: y + 3, w: w - FOOT_HEAD_W, h: h - 3 }, aside, { words: "ink", mark: "accent" }),
  ];
}

/** The compact design's tabs: every section across the top, the current one bold over a mark. */
function tabs(pen: Pen, measure: Measure, at: Form["tracker"], sections: string[], section: string): Obj[] {
  const gap = 24;
  const most = Math.floor((at.w - gap * (sections.length - 1)) / sections.length);
  let x = at.x;
  return sections.flatMap((name) => {
    const current = name === section;
    const setting = { size: SMALL, bold: current, caps: true, track: 0.08 };
    // The width is that of the bold name, so the tabs stand in the same places on every slide.
    const w = Math.min(most, Math.ceil(measure.width(name, { ...setting, bold: true }) / 0.9) + 4);
    const left = x;
    x += w + gap;
    return [
      pen.text({ x: left, y: at.y, w, h: 18 }, [measure.fit(name, w, setting, 1)], { ...setting, color: current ? "ink" : "muted", role: "tracker", wrap: false }),
      ...(current ? [pen.rect({ x: left, y: at.y + 25, w, h: 3 }, "accent", { role: "bleed" })] : []),
    ];
  });
}

/** The sizes the large figure of a slide takes: the largest at which it stands on one line. */
const BIG_SIZES = [144, 96, 56, 40, 26] as const;

/** The big number design's column: what the figure is, the figure, what it means, and any so-what under them. Without a
 * figure the so-what has the whole column. */
function figureColumn(pen: Pen, measure: Measure, box: Box, big: BigFigure | undefined, aside: Aside | undefined): Obj[] {
  const tone: Tone = { words: "ink", mark: "accent" };
  const { x, y, w } = box;
  if (!big) return aside ? asideColumn(pen, measure, box, aside, tone) : [];
  const set = (size: number) => ({ size, face: "head" as const, bold: true });
  // The word after the figure is set small beside it, and cut where it would take more than half the line.
  const small = (size: number) => (size > 56 ? 40 : 18);
  const after = (size: number) => (big.after ? `\u00a0${measure.fit(big.after, w / 2, set(small(size)), 1)}` : "");
  // The figure never parts from a unit written in it.
  const figure = keep(big.value);
  const fits = (size: number) => measure.width(figure, set(size)) + measure.width(after(size), set(small(size))) <= w * 0.92;
  const size = BIG_SIZES.find(fits) ?? 26;
  const value = fits(size) ? figure : measure.fit(figure, w / 2, set(size), 1);
  const runs = [{ t: value }, ...(big.after ? [{ t: after(size), size: small(size) }] : [])];
  // What follows the figure stands close under it, whatever size the figure took.
  // The box is a little taller than the line, for fonts that reach further than their size says.
  const tall = Math.ceil(size * 1.3) + 8;
  const under = y + 42 + tall;
  const out: Obj[] = [
    ...(big.label ? [pen.text({ x, y, w, h: 40 }, [measure.fit(big.label, w, { size: 14, bold: true }, 2)], { size: 14, bold: true, line: 1.35 })] : []),
    pen.text({ x, y: y + 42, w, h: tall }, [{ runs }], { size, color: "accent", face: "head", bold: true, line: 1.3, valign: "middle", wrap: false }),
  ];
  if (big.words) out.push(pen.text({ x, y: under, w, h: 52 }, [measure.fit(big.words, w, { size: 18 }, 2)], { size: 18, line: 1.35 }));
  if (aside?.points?.length) {
    const top = under + (big.words ? 68 : 16);
    const heading = { size: SMALL, bold: true, caps: true, track: 0.1 };
    out.push(pen.line([x, top - 6], [x + w, top - 6], { color: "ink" }));
    out.push(pen.text({ x, y: top, w, h: 18 }, [measure.fit(aside.heading ?? "So what", w, heading, 1)], { ...heading, color: "accent" }));
    out.push(...points(pen, measure, { x, y: top + 22, w, h: y + box.h - top - 22 }, aside.points, tone));
  }
  return out;
}

/** The section line as a progress strip: a bar and a name for each section, the current one marked. */
function progress(pen: Pen, measure: Measure, at: Form["tracker"], sections: string[], section: string): Obj[] {
  const gap = 8;
  const w = Math.floor((at.w - gap * (sections.length - 1)) / sections.length);
  return sections.flatMap((name, i) => {
    const x = at.x + i * (w + gap);
    const current = name === section;
    const setting = { size: SMALL, bold: current, caps: true, track: 0.08 };
    return [
      pen.rect({ x, y: at.y - 9, w, h: 4 }, current ? "accent" : "neutral2", { role: "bleed" }),
      pen.text({ x, y: at.y, w, h: 18 }, [measure.fit(name, w, setting, 1)], { ...setting, color: current ? "ink" : "muted", role: "tracker", wrap: false }),
    ];
  });
}

/** The footer: the source line (after a note), the footer words and the page number. */
function footerObjects(pen: Pen, measure: Measure, g: Form, o: { source: string; note?: string; footer: string; page: number | null; logo: Logo }): Obj[] {
  const right = g.footer.x + g.footer.w;
  // A logo that stands at the top of the slide takes none of the footer's room.
  const logoInFooter = Boolean(o.logo) && !g.logo.onPanel && g.logo.y > 600;
  const end = logoInFooter ? g.logo.x - 16 : right - (o.page === null || g.page ? 0 : PAGE_W + 16);
  const y = g.footer.y ?? FOOTER_Y;
  const wordsW = o.footer ? Math.min(360, Math.round(g.footer.w * 0.32)) : 0;
  const sourceW = end - (wordsW ? wordsW + 16 : 0) - g.footer.x;
  const out: Obj[] = [];
  const line = (words: string, most: number) => measure.fit(words, sourceW, { size: SMALL }, most);
  const lines: Para[] = [...(o.note ? [para(line(o.note, 1))] : []), ...(o.source ? [para(line(`Source: ${o.source}`, o.note ? 1 : 2))] : [])];
  if (lines.length) out.push(pen.text({ x: g.footer.x, y, w: sourceW, h: 34 }, lines, { size: SMALL, color: "muted", line: 1.4, placeholder: "source", role: "source" }));
  if (o.footer) {
    out.push(pen.text({ x: end - wordsW, y, w: wordsW, h: 34 }, [measure.fit(o.footer, wordsW, { size: SMALL }, 2)], { size: SMALL, color: "muted", line: 1.4, align: "right", role: "footer" }));
  }
  if (o.page !== null) {
    const at = g.page ?? { x: right - PAGE_W, y: 676, w: PAGE_W, h: 18 };
    const dense = g.aside === "foot";
    const look = g.page ? { size: 16, color: "paneltext" as Role, bold: true } : { size: dense ? 13 : SMALL, color: (dense ? "ink" : "muted") as Role, bold: dense };
    out.push(pen.text(at, [String(o.page)], { ...look, align: "right", wrap: false, placeholder: "number", role: "page" }));
  }
  return out;
}

/** What the frame draws a content slide from. */
export type FrameInput = {
  design: Design;
  form: "full" | "wide";
  pen: Pen;
  measure: Measure;
  headline: string;
  /** What colours the headline: a Section's line that is good or bad. A panel keeps its own colour. */
  tone?: "good" | "bad";
  /** A kicker design's line over the headline: what the deck is about and what this slide is. */
  topic?: string;
  kicker?: string;
  sections: string[];
  section: string;
  source: string;
  note?: string;
  footer: string;
  /** The page number; null where the Theme shows none. */
  page: number | null;
  logo: Logo;
  aside?: Aside;
  /** The large figure, for a design with a column for it. */
  big?: BigFigure;
  /** The deck's name, for a design that writes it on every slide. */
  deck?: string;
};

/** The frame of a content slide: its own shared objects, the box left for its content and the places content may stand. */
export function frame(o: FrameInput): { objects: Obj[]; body: Box; regions: Box[] } {
  const { design, pen, measure } = o;
  const g = design[o.form];
  const onBand = design.id === "band";
  const number = String(o.sections.indexOf(o.section) + 1).padStart(2, "0");
  const onBar = g.aside === "bar";
  const editorial = design.id === "editorial";
  const dense = g.aside === "foot";
  const objects: Obj[] = [];
  if (design.id === "kicker") {
    const { x, y, w } = g.tracker;
    const topic = measure.fit(o.topic ?? o.deck ?? "", 320, { size: 13, bold: true }, 1);
    const wide = topic ? measure.columnFor([[`${topic.toUpperCase()}  /  `, { size: 13, bold: true }]], topic.length * 2 + 10) : 0;
    // Measured in capitals, with room kept for the letter spacing.
    const here = measure.fit((o.kicker ?? o.section).toUpperCase(), (w - wide - 200) * 0.85, { size: 13 }, 1);
    // One line of words: the topic in bold, then where in the deck this is.
    const line: Para = { runs: [...(topic ? [{ t: topic, bold: true, color: "ink" as Role }, { t: "  /  " }] : []), { t: here }] };
    objects.push(pen.text({ x, y, w: w - 160, h: 20 }, [line], { size: 13, color: "muted", caps: true, track: 0.12, role: "tracker", wrap: false }));
    const fits = (size: number) => measure.wrap(o.headline, g.title.w, { size, face: "head", bold: true }).length === 1;
    const size = [32, 26].find(fits) ?? 22;
    const setting = { size, face: "head" as const, bold: true };
    const words = measure.fit(measure.balance(o.headline, g.title.w, setting), g.title.w, setting, 2);
    objects.push(pen.text(g.title, [words], { size, face: "head", bold: true, ...(o.tone && { color: o.tone }), line: 1.25, valign: "bottom", placeholder: "title", role: "title" }));
    objects.push(...footerObjects(pen, measure, g, o));
    return { objects, body: g.body, regions: [g.body] };
  }
  if (dense) {
    objects.push(...tabs(pen, measure, g.tracker, o.sections, o.section));
    // The deck's name ends before the logo, where there is one.
    const end = o.logo ? g.logo.x - 16 : g.title.x + g.title.w;
    const x = g.tracker.x + g.tracker.w + 24;
    if (o.deck) objects.push(pen.text({ x, y: g.tracker.y, w: end - x, h: 18 }, [measure.fit(o.deck, end - x, { size: SMALL }, 1)], { size: SMALL, color: "muted", align: "right", role: "section", wrap: false }));
  } else if (onBar) {
    objects.push(...progress(pen, measure, g.tracker, o.sections, o.section));
  } else if (editorial) {
    // Only this section, with its number, at the right above the double rule.
    const setting = { size: 14, face: "head" as const };
    const here = measure.fit(`${Number(number)}. ${o.section}`, g.tracker.w, setting, 1);
    objects.push(pen.text({ x: g.tracker.x, y: g.tracker.y, w: g.tracker.w, h: 20 }, [here], { ...setting, color: "accent", align: "right", role: "tracker", wrap: false }));
  } else {
    const tracker: Para = {
      runs: o.sections.flatMap((s, i) => [...(i ? [{ t: "    " }] : []), s === o.section ? { t: s, bold: true, color: (onBand ? "panelmark" : "accent") as Role } : { t: s }]),
    };
    objects.push(pen.text({ x: g.tracker.x, y: g.tracker.y, w: g.tracker.w, h: 18 }, [tracker], { size: SMALL, color: onBand ? "paneltext" : "muted", caps: true, track: 0.08, role: "tracker", wrap: false }));
  }
  objects.push(headlineObject(pen, measure, g.title, o.headline, onBand ? "paneltext" : (o.tone ?? "ink"), editorial, dense));

  const body = { ...g.body };
  const regions: Box[] = [];
  const aside = soWhat(o.aside);
  if (g.aside === "bar") {
    // The progress strip says which section this is; the bar holds the so-what.
    if (aside) {
      objects.push(...asideBar(pen, measure, g.panel, aside));
      regions.push(g.panel);
    }
  } else if (g.aside === "foot") {
    if (g.lead && aside) {
      objects.push(...asideFoot(pen, measure, g.lead, aside));
      regions.push(g.lead);
    }
  } else if (g.aside === "figure") {
    if (g.lead && (o.big || aside)) {
      objects.push(...figureColumn(pen, measure, g.lead, o.big, aside));
      regions.push(g.lead);
    }
  } else if (g.aside === "panel") {
    // The side column: which section this is, and the so-what below.
    const ix = g.panel.x + 48;
    objects.push(badge(pen, ix + 16, 44, number, 16, "panelmark", "panel"));
    objects.push(pen.text({ x: ix + 46, y: 35, w: 218, h: 18 }, [o.section], { size: 12, color: "paneltext", bold: true, caps: true, track: 0.1, role: "section", wrap: false }));
    if (aside) {
      const place = { x: ix, y: 140, w: 264, h: 510 };
      objects.push(...asideColumn(pen, measure, place, aside, { words: "paneltext", mark: "panelmark" }));
      regions.push(place);
    }
  } else {
    if (design.id === "column" || design.id === "column-right") objects.push(badge(pen, g.panel.x + g.panel.w / 2, 44, number, 14, "panelmark", "panel"));
    if (aside && g.aside === "lead") {
      const place = g.lead!;
      objects.push(...asideColumn(pen, measure, place, aside, { words: "ink", mark: "accent" }));
      objects.push(pen.line([place.x + place.w + 16, place.y], [place.x + place.w + 16, place.y + place.h], { color: "rule" }));
      regions.push({ ...place, w: place.w + 18 });
    }
    if (aside && g.aside === "row") {
      body.h -= 114;
      const place = { x: body.x, y: body.y + body.h + 10, w: body.w, h: 104 };
      objects.push(...asideRow(pen, measure, place, aside));
      regions.push(place);
    }
  }
  objects.push(...footerObjects(pen, measure, g, o));
  return { objects, body, regions: [body, ...regions] };
}

/** The sentence a slide shows where its data cannot carry it any more. */
export function cannotObjects(pen: Pen, measure: Measure, body: Box, sentence: string): Obj[] {
  const w = Math.min(body.w, 640);
  return [pen.text({ x: body.x, y: body.y + 24, w, h: SLIDE.h / 4 }, [measure.fit(sentence, w, { size: 18 }, 6)], { size: 18, color: "muted", line: 1.45 })];
}
