// The review slide (spec 0069; GLOSSARY: Slide Type, Slide): two columns of numbered questions, as highlights and risks,
// over a band that asks what comes next. Each question's typed answer stands under it. Visibility: it reads no figure but a card's;
// a slide that lists Metrics is shown only to someone who has all of them. With `figures`, one column of questions stands
// beside cards of its listed Metrics. Pure.
import type { Obj } from "../objects";
import type { Region, SlideSource, SlideType } from "../slide-type";
import { card, standingOf, type Standing } from "./board";
import { listedData, nameOf, NOT_THERE, sourceOf } from "./listed";

type Asked = { question: string; text: string };

/** What a review slide shows: the two columns and the band. */
export type ReviewContent = { left: string; right: string; next: string; columns: [Asked[], Asked[]]; last: Asked | null; cards?: { name: string; standing: Standing | null }[] };

const heading = (slide: SlideSource, key: string, otherwise: string) => {
  const typed = slide.options[key];
  return typeof typed === "string" ? typed : otherwise;
};

/** One column: its heading and its questions, numbered, each over a rule. */
function column({ pen, measure }: Region, x: number, y: number, w: number, high: number, name: string, items: Asked[]): Obj[] {
  // Questions nobody has answered yet stand closer, as there is nothing to put under them.
  const room = high / Math.max(3, items.length);
  const pitch = items.some((item) => item.text) ? room : Math.min(76, room);
  return [
    pen.text({ x, y, w, h: 20 }, [name], { size: 13, bold: true, color: "accent", caps: true, track: 0.12, wrap: false }),
    ...items.flatMap((item, i) => {
      const top = y + 36 + i * pitch;
      const inner = w - 52;
      const asked = measure.fit(item.question, inner, { size: 16, bold: true }, item.text ? 1 : 2);
      const lines = Math.floor((pitch - 36) / 18);
      return [
        pen.rect({ x, y: top, w, h: 1 }, "rule"),
        pen.text({ x, y: top + 8, w: 44, h: 36 }, [String(i + 1).padStart(2, "0")], { size: 26, color: "accent", face: "head", wrap: false }),
        pen.text({ x: x + 52, y: top + 14, w: inner, h: item.text ? 22 : pitch - 16 }, [asked], { size: 16, bold: true, line: 1.3 }),
        ...(item.text && lines > 0 ? [pen.text({ x: x + 52, y: top + 36, w: inner, h: pitch - 38 }, [measure.fit(item.text, inner, { size: 13 }, lines)], { size: 13, line: 1.3 })] : []),
      ];
    }),
  ];
}

/** The review slide. */
export const review: SlideType<ReviewContent> = {
  id: "review",
  section: "Review",
  wide: true,
  /** The last question goes to the band; the others fill the left column, then the right. */
  fill(slide, data) {
    const listed = listedData(slide, data);
    if (!listed) return NOT_THERE;
    const all = (slide.answers ?? []).map(({ question, text }) => ({ question, text }));
    const rest = all.slice(0, -1);
    const half = Math.ceil(rest.length / 2);
    const headline = "What went well, what may not, and what we do next";
    const source = sourceOf(listed.metrics);
    const content: ReviewContent = {
      left: heading(slide, "left", "Highlights"),
      right: heading(slide, "right", "Risks"),
      next: heading(slide, "next", "Next steps"),
      columns: [rest.slice(0, half), rest.slice(half)],
      last: all.at(-1) ?? null,
    };
    if (slide.options.figures === true && listed.metrics.length) {
      content.columns = [rest, []];
      content.cards = listed.metrics.slice(0, 2).map((m) => ({ name: nameOf(m), standing: standingOf(m, listed.data) }));
    }
    return { headline, source, content };
  },
  /** Two columns over the band. */
  draw(content, region) {
    const { x, y, w, h, pen, measure } = region;
    const band = Math.min(186, h * 0.37);
    const each = (w - 48) / 2;
    const high = h - band - 72;
    const top = y + h - band - 10;
    const inner = w - 56;
    const { last } = content;
    return [
      ...(content.cards
        ? [
            ...column(region, x, y + 10, w - 392, h - band - 66, content.left, content.columns[0]),
            ...content.cards.flatMap((c, i) => card(region, { x: x + w - 344, y: y + 16 + i * 128, w: 344, h: 112 }, c.standing, c.name)),
          ]
        : [...column(region, x, y + 26, each, high, content.left, content.columns[0]), ...column(region, x + each + 48, y + 26, each, high, content.right, content.columns[1])]),
      pen.rect({ x, y: top, w, h: band }, "cover"),
      pen.rect({ x, y: top, w, h: 4 }, "coveraccent"),
      pen.text({ x: x + 28, y: top + 22, w: inner, h: 20 }, [content.next], { size: 13, bold: true, color: "covertext", caps: true, track: 0.12, wrap: false }),
      ...(last
        ? [
            pen.text({ x: x + 28, y: top + 50, w: inner, h: 30 }, [measure.fit(last.question, inner, { size: 18 }, 1)], { size: 18, color: "covertext", wrap: false }),
            ...(last.text ? [pen.text({ x: x + 28, y: top + 88, w: inner, h: band - 100 }, [measure.fit(last.text, inner, { size: 14 }, Math.floor((band - 100) / 20))], { size: 14, color: "covertext", line: 1.35 })] : []),
          ]
        : []),
    ];
  },
};
