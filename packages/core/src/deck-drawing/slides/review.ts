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

/** The sizes of an answer in a column, best first. */
const ANSWERS = [18, 16, 14] as const;

/** One column: its heading over a mark in the accent, and its questions, numbered, each over a rule. An answer is what
 * the slide is shown for, so it is the larger of the two. */
function column({ pen, measure }: Region, x: number, y: number, w: number, high: number, name: string, items: Asked[]): Obj[] {
  const pitch = high / Math.max(3, items.length);
  const answered = items.some((item) => item.text);
  const inner = w - 56;
  const lines = (words: string, size: number, bold: boolean) => measure.wrap(words, inner, { size, bold }).length;
  // Every question of a column is set alike, so one long answer makes them all smaller.
  const holds = (size: number) => items.every((item) => !item.text || 18 + lines(item.text, size, false) * size * 1.3 + 14 <= pitch);
  const size = ANSWERS.find(holds) ?? 13;
  const asks = (at: number) => items.every((item) => lines(item.question, at, true) * at * 1.3 + 16 <= pitch);
  const question = [18, 16].find(asks) ?? 14;
  return [
    pen.text({ x, y, w, h: 20 }, [name], { size: 14, bold: true, color: "accent", caps: true, track: 0.12, wrap: false }),
    pen.rect({ x, y: y + 28, w, h: 3 }, "accent"),
    ...items.flatMap((item, i) => {
      const top = y + 31 + i * pitch;
      const room = Math.floor((pitch - 32) / (size * 1.3));
      const asked = answered ? measure.fit(item.question, inner, { size: 13, bold: true }, 1) : measure.fit(item.question, inner, { size: question, bold: true }, Math.max(1, Math.floor((pitch - 16) / (question * 1.3))));
      return [
        ...(i ? [pen.rect({ x, y: top, w, h: 1 }, "rule")] : []),
        pen.text({ x, y: top + 8, w: 48, h: 34 }, [String(i + 1).padStart(2, "0")], { size: 22, color: "accent", face: "head", wrap: false }),
        answered
          ? pen.text({ x: x + 56, y: top + 8, w: inner, h: 18 }, [asked], { size: 13, bold: true, color: item.text ? "muted" : "ink", line: 1.3, wrap: false })
          : pen.text({ x: x + 56, y: top + 12, w: inner, h: pitch - 14 }, [asked], { size: question, bold: true, line: 1.3 }),
        ...(item.text && room > 0 ? [pen.text({ x: x + 56, y: top + 28, w: inner, h: pitch - 28 }, [measure.fit(item.text, inner, { size }, room)], { size, line: 1.3 })] : []),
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
  /** Two columns over the band, which takes more of the slide where there is an answer to put in it. */
  draw(content, region) {
    const { x, y, w, h, pen, measure } = region;
    const { last } = content;
    const band = Math.min(last?.text ? 176 : 132, h * 0.36);
    const each = (w - 48) / 2;
    const top = y + h - band;
    const high = h - band - 52;
    const inner = w - 56;
    // What comes next: the answer large, under the question it answers; without one, the question is large.
    const said = [22, 18, 16].find((size) => !last?.text || measure.wrap(last.text, inner, { size }).length * size * 1.35 <= band - 90) ?? 14;
    return [
      ...(content.cards
        ? [
            ...column(region, x, y + 8, w - 392, high, content.left, content.columns[0]),
            ...content.cards.flatMap((c, i) => card(region, { x: x + w - 344, y: y + 16 + i * 128, w: 344, h: 112 }, c.standing, c.name)),
          ]
        : [...column(region, x, y + 8, each, high, content.left, content.columns[0]), ...column(region, x + each + 48, y + 8, each, high, content.right, content.columns[1])]),
      pen.rect({ x, y: top, w, h: band }, "cover"),
      pen.rect({ x, y: top, w, h: 5 }, "coveraccent"),
      pen.text({ x: x + 28, y: top + 22, w: inner, h: 20 }, [content.next], { size: 14, bold: true, color: "covertext", caps: true, track: 0.12, wrap: false }),
      ...(last?.text
        ? [
            pen.text({ x: x + 28, y: top + 50, w: inner, h: 20 }, [measure.fit(last.question, inner, { size: 14 }, 1)], { size: 14, color: "covertext", wrap: false }),
            pen.text({ x: x + 28, y: top + 76, w: inner, h: band - 84 }, [measure.fit(last.text, inner, { size: said }, Math.max(1, Math.floor((band - 84) / (said * 1.35))))], { size: said, color: "covertext", line: 1.35 }),
          ]
        : last
          ? [pen.text({ x: x + 28, y: top + 58, w: inner, h: band - 66 }, [measure.fit(last.question, inner, { size: 22 }, Math.max(1, Math.floor((band - 66) / 30)))], { size: 22, color: "covertext", line: 1.35 })]
          : []),
    ];
  },
};
