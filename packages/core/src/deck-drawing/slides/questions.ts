// The questions slide (spec 0069; GLOSSARY: Slide Type, Period): up to three questions with the answers a person typed.
// An answer shows the day it was written once a newer period has begun. Answers that do not fit go on to another slide.
// Words are drawn as words. Visibility: it shows nothing where a Metric it lists is not there, as an answer may speak
// of it. Pure.
import { formatDate } from "../../format";
import { periodStart, type Span } from "../../periods";
import { badge } from "../frame";
import type { Obj } from "../objects";
import type { Region, SlideType } from "../slide-type";
import { listedData, NOT_THERE, sourceOf } from "./listed";
import { pagesOf } from "./rows";

/** How many questions a slide holds. */
const QUESTIONS = 3;

/** One question, its answer and, where it is from before the current period, the day it was written. */
export type Asked = { number: number; question: string; answer: string; written: string | null };

/** What a questions slide shows. */
export type QuestionsContent = { asked: Asked[] };

const LEFT = 56;
/** The sizes of a question and its answer, best first: the largest at which every question stands on one slide. */
const SIZES = [{ question: 22, answer: 22 }, { question: 18, answer: 18 }, { question: 18, answer: 16 }, { question: 16, answer: 14 }] as const;
type Sizes = (typeof SIZES)[number];
const GAP = 12;
/** The room between the question's column and the answer's. */
const BETWEEN = 40;
/** The most lines an answer of the format's length takes. */
const ANSWER_LINES = 12;
/** The most room a question gets beyond its words where the slide has it to spare. */
const SPARE = 96;

/** Whether a period newer than the one an answer was written in has begun, by any of these spans. */
const outdated = (writtenOn: string, today: string, spans: Span[], yearStart: Parameters<typeof periodStart>[2]) =>
  spans.some((span) => periodStart(today, span, yearStart) > periodStart(writtenOn, span, yearStart));

/** The two columns: the question at the left and its answer, the wider, at the right. */
const columns = (w: number, answered: boolean) => {
  const question = answered ? Math.round((w - LEFT) * 0.36) : w - LEFT;
  return { question, answer: w - LEFT - question - BETWEEN };
};

/** A question's words as they stand in the room it has, and the height of the whole block. */
function set({ w, measure }: Region, asked: Asked, sizes: Sizes) {
  const room = columns(w, !!asked.answer);
  const question = measure.fit(asked.question, room.question, { size: sizes.question, face: "head", bold: true }, asked.answer ? 5 : 3);
  const answer = asked.answer ? measure.fit(asked.answer, room.answer - 4, { size: sizes.answer }, ANSWER_LINES) : "";
  const tall = (words: string, size: number) => Math.ceil(words.split("\n").length * size * 1.35);
  const heights = { question: tall(question, sizes.question), answer: asked.answer ? tall(answer, sizes.answer) : 0, written: asked.written ? 22 : 0 };
  return { room, question, answer, heights, height: 20 + Math.max(heights.question, heights.answer + heights.written) + GAP };
}

/** The sizes these questions are written at, and the height they take together. */
function fitted(region: Region, asked: Asked[]) {
  const used = (sizes: Sizes) => asked.reduce((sum, a) => sum + set(region, a, sizes).height, 0);
  const sizes = SIZES.find((s) => used(s) <= region.h + GAP) ?? SIZES.at(-1)!;
  return { sizes, used: used(sizes) };
}

/** The questions slide. */
export const questions: SlideType<QuestionsContent> = {
  id: "questions",
  section: "Questions",
  wide: true,
  /** The typed questions and answers, each answer dated where the figures have moved on since. */
  fill(slide, data, deck) {
    // Questions may be about no Metric at all.
    const listed = slide.metrics.length ? listedData(slide, data) : null;
    if (slide.metrics.length && !listed) return NOT_THERE;
    const source = sourceOf(listed?.metrics ?? []);
    const typed = (slide.answers ?? []).filter((a) => a.question.trim()).slice(0, QUESTIONS);
    if (!typed.length) return { headline: "Questions", source, cannot: "No question has been typed for this slide yet." };
    const spans: Span[] = listed ? listed.metrics.map((m) => m.period) : ["month"];
    const asked = typed.map((a, i): Asked => {
      const answer = a.text.trim();
      const dated = answer && a.writtenOn && outdated(a.writtenOn, deck.today, spans, data.yearStart);
      return { number: i + 1, question: a.question.trim(), answer, written: dated ? `Written ${formatDate(a.writtenOn!)}` : null };
    });
    const count = asked.length === 1 ? "One question" : `${asked.length === 2 ? "Two" : "Three"} questions`;
    const headline = asked.every((a) => !a.answer) ? count : `${count} and ${asked.length === 1 ? "its answer" : "their answers"}`;
    return { headline, source, content: { asked } };
  },
  /** As many questions to a slide as the region holds. */
  pages(content, region) {
    const { sizes } = fitted(region, content.asked);
    return pagesOf(content.asked, (a) => set(region, a, sizes).height, () => region.h + GAP).map((asked) => ({ asked }));
  },
  /** Each question with its number, its answer beside it behind a mark in the accent, sharing the slide's height. */
  draw(content, region) {
    const { x, y, w, h, pen, design } = region;
    const { sizes, used } = fitted(region, content.asked);
    const spare = Math.max(0, Math.min(SPARE, Math.floor((h + GAP - used) / content.asked.length)));
    let top = y;
    return content.asked.flatMap((asked): Obj[] => {
      const { room, question, answer, heights, height } = set(region, asked, sizes);
      const body = top + 20;
      const beside = x + LEFT + room.question + BETWEEN;
      const objects: Obj[] = [
        pen.rect({ x, y: top, w, h: 1 }, "rule"),
        badge(pen, x + 18, body + 14, asked.number, 18, "accent", "onaccent", design.badge),
        pen.text({ x: x + LEFT, y: body, w: room.question, h: heights.question }, [question], { size: sizes.question, face: "head", bold: true }),
        // A question without an answer stands alone: a presented slide never says that something is missing.
        ...(asked.answer
          ? [
              pen.rect({ x: beside - 20, y: body + 2, w: 3, h: heights.answer + heights.written - 4 }, "accent"),
              pen.text({ x: beside, y: body, w: room.answer, h: heights.answer }, [answer], { size: sizes.answer }),
            ]
          : []),
        ...(asked.written ? [pen.text({ x: beside, y: body + heights.answer + 4, w: room.answer, h: 18 }, [asked.written], { size: 12, color: "muted" })] : []),
      ];
      top += height + spare;
      return objects;
    });
  },
};
