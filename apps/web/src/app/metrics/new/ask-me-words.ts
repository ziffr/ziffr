// The words beside "Ask me now, when I save" on New metric (GLOSSARY: Submitter, Prompt, Workflow): where the request goes
// and, unticked, when the first one would otherwise come.

import type { RhythmPreview } from "@ziffr/core/schedule-rhythm";

/** What the words need: the person's own proven address, the ways a request reaches them, and each Workflow's next day. */
export type AskMe = { email: string | null; ways: string[]; workflowId: string; workflows: { id: number; name: string; asks?: string | null }[]; every?: RhythmPreview | null };

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

/** One or two sentences for the ticked or unticked choice, with the Workflow chosen in the form ("" for none). */
export function askMeWords({ email, ways, workflows }: AskMe, now: boolean, workflowId: string): string {
  if (now) {
    const to = email ? ` (your address: ${email})` : "";
    return `A request goes to you ${ways.length ? `by ${ways.join(" and ")}` : "by chat or mail"}${to}.`;
  }
  const w = workflows.find((x) => String(x.id) === workflowId);
  if (!w) return "Nothing is sent to you now. This Metric has no Workflow, so Ziffr will not ask you by itself.";
  return `Nothing is sent to you now.${w.asks ? ` The first request comes on ${day(w.asks)}.` : ""}`;
}

/** "me", "Ben", "me and Ben", "me, Ben and 3 others": who the box says will be asked. */
export function whoIsAsked(names: string[]): string {
  const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} others`] : names;
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0];
}

/** The line under a ticked "Ask me every …": the request that goes with the save and the next one. The person's own way
 * is said only when they are the only one asked. */
export function everyWords(preview: RhythmPreview[keyof RhythmPreview], onlyMe: boolean): string {
  const next = preview.day ? `, then on ${day(preview.day)} at ${String(preview.hour).padStart(2, "0")}:00` : "";
  if (onlyMe && preview.problem) return `${preview.problem}${next ? ` The next request is due on ${day(preview.day!)}.` : ""}`;
  return `first request now${next}${onlyMe && preview.way ? ` ${preview.way}` : ""}`;
}
