// What a chat says back about a value sent without being asked (spec 0077, "Capture"; GLOSSARY: Quick add): the words
// for one part of a capture and the choices to offer as buttons. Pure, and the same for every way in; a Connector only
// sends them.
// Visibility: the words are made from the outcome alone, which names only what the sender may be told (capture.ts). A
// total and what it replaced are said only where the outcome carries them. Asking which period is meant never says that
// a period has no value: the sender may be someone who may not read the Metric.
import type { CapturedPart } from "./capture";
import type { CaptureValueProblem } from "./capture-reading";
import type { UndoOffer } from "./undo-offer";

/** One choice to offer: what its button says, and what a pick for it carries beside the part and its words. */
export type CaptureChoice = { label: string; metric?: string; period?: string };
/** The answer about one part: the words, the choices to offer (none when nothing is to be chosen) and the Undo. */
export type CaptureAnswer = { text: string; choices: CaptureChoice[]; undo: UndoOffer | null };

/** The most choices offered for one part. */
export const CAPTURE_BUTTONS = 8;

const NUMBER_PROBLEM: Record<CaptureValueProblem, string> = {
  no_number: "I find no number",
  several_numbers: "I find more than one number",
  unreadable_number: "I cannot read the number",
};

/** The answer about one part of a capture. `format` writes a Metric's number (by its slug) as the Workspace does. */
export function captureAnswer(part: CapturedPart, format: (slug: string, value: number) => string): CaptureAnswer {
  const quoted = part.words ? `“${part.words}”` : "your message";
  const say = (text: string, choices: CaptureChoice[] = [], undo: UndoOffer | null = null): CaptureAnswer =>
    ({ text, choices: choices.slice(0, CAPTURE_BUTTONS), undo });
  const names = (list: { name: string }[]) => list.map((m) => m.name).join(" or ");
  switch (part.kind) {
    case "recorded": {
      const { metric, period, value, total, undo, detail } = part;
      if (!total) return say(`Recorded: ${metric.name}, ${period.label}: ${format(metric.slug, value)}.`, [], undo);
      const before = total.before === null ? "" : ` (before: ${format(metric.slug, total.before)})`;
      return say(`${detail}\nTotal now: ${format(metric.slug, total.after)}${before}.`, [], undo);
    }
    case "proposed": return say(part.detail);
    case "which_metric": {
      const choices = part.choices.map((c) => ({ label: c.period ? `${c.name}, ${c.period.label}` : c.name, metric: c.slug }));
      return say(`Which Metric is ${quoted} for? Nothing is recorded yet.`, choices);
    }
    case "which_period": {
      if (!part.choices.length) return say(`Nothing was recorded for ${quoted}: I cannot tell which period it is for. Send it again with one period.`);
      const metric = part.metrics.length === 1 ? part.metrics[0] : undefined;
      const about = metric ? `${quoted} (${metric.name})` : quoted;
      const why = part.why === "future_period" ? " That period has not begun yet." : "";
      return say(`Which period is ${about} for?${why} Nothing is recorded yet.`, part.choices.map((c) => ({ label: c.label, metric: metric?.slug, period: c.period })));
    }
    case "which_value": return say(`Nothing was recorded for ${quoted}: ${NUMBER_PROBLEM[part.why]}. Send it again with one number for ${names(part.metrics) || "one Metric"}.`);
    case "unclear":
      if (part.why === "too_long") return say("Nothing was recorded: the message is too long. Send fewer values at a time.");
      if (part.why === "too_many") return say("Nothing was recorded: the message holds more than ten values. Send fewer at a time.");
      return say(`Nothing was recorded for ${quoted}: I cannot place ${part.unread.map((w) => `“${w}”`).join(", ") || "all of it"}. Send it again in other words.`);
    case "no_match": return say(`Nothing was recorded for ${quoted}: it fits none of the Metrics you send values for.`);
    case "off": return say("Nothing was recorded: sending a value without being asked is switched off. Reply to a request instead.");
    case "refused":
    case "failed": return say(part.detail);
  }
}
