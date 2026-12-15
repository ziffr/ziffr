// The sentence of the Analyze screen (GLOSSARY: Analysis, Method, Metric; ticket #3175): a question is asked as one line, "Show me what
// is usual for Cost at 60,000", whose parts are the question, the Metric and the options of that question. This file is the words only:
// how the line reads, and which questions to offer after a result ("Ask next"). It runs nothing and reads nothing but the list the core
// gave this person, so a suggestion can only be a question the list offers for a Metric they see.
import type { EntryId } from "@ziffr/core/method-picker";
import type { EntryView, PickerList } from "@ziffr/core/analysis-picker";

/** How each question reads after "Show me": the same words the list uses, in the order of the Methods. */
export const PHRASES: Record<EntryId, string> = {
  forecast: "where it is heading",
  "reach-target": "whether it reaches its Target",
  correlation: "whether two Metrics move together",
  matrix: "how several Metrics move together",
  rank: "whether two rise and fall in step",
  partial: "whether two still move together, with a third held the same",
  lag: "whether one comes before the other",
  moves: "what moves it",
  needs: "what it needs to reach a value",
  "what-if": "what happens if it changes",
  "after-date": "whether it worked",
  "change-point": "when it changed",
  bridge: "why it changed from last period",
  usual: "what is usual",
  "top-share": "how much the biggest rows make up",
  pareto: "which few rows make up most",
};

/** The short names of the options, for the fill-ins of the sentence. */
const OPTION_NAMES: Record<string, string> = { ahead: "Periods ahead", value: "A value to check", goal: "Value to reach", by: "Change by", percent: "Or by percent", date: "Day it started" };
/** What an option is called on the screen: its short name, or the Method's own question where there is none. */
export const optionName = (id: string, question: string) => OPTION_NAMES[id] ?? question;

/** The words an option adds to the sentence once it has a value. */
function optionWords(id: string, value: string): string {
  switch (id) {
    case "ahead": return `${value} periods ahead`;
    case "value": return `at ${value}`;
    case "goal": return `to reach ${value}`;
    case "by": return `changed by ${value}`;
    case "percent": return `changed by ${value} %`;
    case "date": return `from ${value}`;
    default: return value;
  }
}

/** The whole sentence as text ("Show me what is usual for Cost at 60,000"), for the line above a result and for a screen reader. */
export function sentenceText(id: EntryId, metrics: string[], settings: { id: string; value: string }[]): string {
  const names = metrics.length ? ` for ${metrics.join(" and ")}` : "";
  const options = settings.filter((s) => s.value.trim() !== "").map((s) => optionWords(s.id, s.value.trim()));
  return `Show me ${PHRASES[id]}${names}${options.length ? ` ${options.join(", ")}` : ""}`;
}

/** A follow-up question to offer under a result: loading it into the sentence is all a press does. */
export type Suggestion = { entry: EntryId; label: string; metricId: number };

// What is worth asking next of the same Metric, best first; any other question falls back to these.
const FOLLOW: Partial<Record<EntryId, EntryId[]>> = {
  usual: ["change-point", "reach-target", "forecast"],
  forecast: ["reach-target", "usual", "change-point"],
  "reach-target": ["forecast", "usual", "change-point"],
};
const FALLBACK: EntryId[] = ["usual", "forecast", "reach-target"];
const LABELS: Partial<Record<EntryId, string>> = { forecast: "Where is it heading?", "reach-target": "Will it reach a Target?", usual: "What is usual?", "change-point": "What changed?" };

// A question that asks for one Metric only (no second Metric, no group of them) can be asked of the Metric of the result as it is.
const oneMetric = (e: EntryView) => e.slots.filter((s) => !s.optional).length === 1 && !e.slots.some((s) => s.many);

/** At most two questions to ask next of the Metric a result was about: only questions the list offers (fitting the canvas and included in the person's plan), asking for one Metric, and never the one just asked. Rule-based; nothing is run. */
export function askNext(list: PickerList | null, from: { entry: EntryId; metricId: number | null }): Suggestion[] {
  if (!list || from.metricId === null || !list.canvas.some((m) => m.id === from.metricId)) return [];
  const offered = new Map(list.groups.flatMap((g) => g.entries).map((e) => [e.id, e]));
  const out: Suggestion[] = [];
  for (const id of FOLLOW[from.entry] ?? FALLBACK) {
    const e = offered.get(id);
    if (!e || id === from.entry || !e.fit.ok || e.locked || !oneMetric(e) || !LABELS[id]) continue;
    out.push({ entry: id, label: LABELS[id]!, metricId: from.metricId });
    if (out.length === 2) break;
  }
  return out;
}
