// The Analyze page's plain words (GLOSSARY: Analyze, Method; spec 0153): each question as a button's title and one line, which are the
// common ones and which sit behind "More questions", and what a strength means. Pure, so it is tested without a browser.

import { EVERYDAY_TITLES } from "@ziffr/core/analyses-list";

/** A question button: its title and the line under it. `x` is the Metric's name. */
export type Words = { title: string; line: string; more?: boolean };

const WORDS: Record<string, Words> = {
  usual: { title: EVERYDAY_TITLES.usual, line: "Is the latest value unusual?" },
  forecast: { title: EVERYDAY_TITLES.forecast, line: "The next few periods." },
  moves: { title: "What affects it?", line: "Which other Metrics move it." },
  needs: { title: "What would it take to reach a value?", line: "You name the value.", more: true },
  "reach-target": { title: EVERYDAY_TITLES["reach-target"], line: "Yes or no, and how sure.", more: true },
  bridge: { title: "Why did it change?", line: "What is behind the latest change.", more: true },
  "change-point": { title: "When did it change?", line: "The point where it started to behave differently.", more: true },
  "after-date": { title: "Did it work?", line: "What happened after a day, against where it was heading.", more: true },
  "what-if": { title: "What if it changes?", line: "Change it on paper and see what usually went with it.", more: true },
  "top-share": { title: "How much do the biggest rows make up?", line: "The largest rows of the latest Breakdown.", more: true },
  pareto: { title: "Which rows matter most?", line: "The rows that make up most of it.", more: true },
  correlation: { title: EVERYDAY_TITLES.correlation, line: "When one goes up, what does the other do?" },
  lag: { title: "Which one moves first?", line: "And how long before the other." },
  rank: { title: "Do they rise and fall in step?", line: "Even if one is much bigger than the other." },
  matrix: { title: "How do they move together?", line: "All of them, side by side." },
  partial: { title: "Is the link real, or is it the third?", line: "Do the first two still move together with the third held the same?" },
};

/** The words of a question; one the map does not know says its own name and sits with the less common ones. */
export const wordsFor = (id: string, name = id): Words => WORDS[id] ?? { title: name, line: "", more: true };

/** The common questions first, then the ones behind "More questions". When none is common, all are shown at once. */
export function split<T extends { id: string; name: string }>(list: T[]): { main: T[]; more: T[] } {
  const main = list.filter((q) => !wordsFor(q.id).more);
  const more = list.filter((q) => wordsFor(q.id).more);
  return main.length ? { main, more } : { main: more, more: [] };
}

type Setting = { id: string; kind: "whole" | "number" | "date"; required?: boolean };

/** The settings asked before a question runs: the required ones, and the amount or percent of "what if". The rest sit on the answer. */
export const askFirst = <T extends Setting>(entry: string, settings: T[]): T[] => settings.filter((s) => (s.kind !== "whole" && s.required) || (entry === "what-if" && (s.id === "by" || s.id === "percent")));

/** How many dots a strength has (of three) and what it means, by the glossary's words. */
export function strengthWords(text: string): { dots: number; means: string } {
  const t = text.toLowerCase();
  if (t.startsWith("strong")) return { dots: 3, means: "The pattern shows up again and again." };
  if (t.startsWith("moderate")) return { dots: 2, means: "The pattern is there, with some exceptions." };
  if (t.startsWith("weak")) return { dots: 1, means: "A hint only. Do not decide anything on it alone." };
  return { dots: 0, means: "There is too little, or too uneven, history to say." };
}

/** Earlier questions, newest first, each question about the same Metrics once. */
export function withEarlier<T extends { question: string; metricIds: number[] }>(list: T[], next: T): T[] {
  const key = (a: T) => `${a.question}:${a.metricIds.join(",")}`;
  return [next, ...list.filter((a) => key(a) !== key(next))].slice(0, 30);
}

/** The Metrics suggested first: those asked about lately, then those on the canvas; only ones the person may pick, since the ids go to the browser. */
export function recentOf(earlier: { metricIds: number[] }[], canvasIds: number[], pickable: { id: number }[]): number[] {
  const may = new Set(pickable.map((n) => n.id));
  return [...new Set([...earlier.flatMap((a) => a.metricIds), ...canvasIds])].filter((i) => may.has(i));
}
