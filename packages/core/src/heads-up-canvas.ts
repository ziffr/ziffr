// A Heads-up opened on the Analysis Canvas (GLOSSARY: Heads-up, Analysis Canvas, Method, Takeaway): which Metrics go on the canvas,
// which question fits what Ziffr noticed, and the answer to it, so that a link to a Heads-up never opens an empty canvas.
// Security (AGENTS.md rules 2 to 4): the address holds only a Heads-up's key. It is untrusted: checked for its shape and length and
// then looked up among the person's OWN Heads-ups (`myHeadsUps`: only Metrics they may see, not Not useful, not muted). Nothing is
// read from the ids in the key, so a key naming a hidden Metric, an unknown one and one that no longer stands all give the same
// null, and the page is as it is without it. The question runs through the method picker, which checks sight again. Nothing is written here.
import type { Actor } from "./actor";
import { listPicker, runPicker, type EntryView, type PickerRun } from "./analysis-picker";
import { keyMetricIds, myHeadsUps, type HeadsUpView } from "./heads-up-state";
import type { EntryId } from "./method-picker";
import { questionFor, type Picked } from "./method-picker-names";

/** The longest key looked up: a kind and two Metric ids fit well within it. */
const LONGEST_KEY = 80;

/** The answer to the Heads-up's question, as the canvas shows a result. */
export type HeadsUpAnswer = { entry: EntryView; title: string; about: string[]; done: Extract<PickerRun, { ok: true }> };

/** What the canvas shows for a Heads-up: its Metrics (the one that moved first comes first), the question, the Heads-up's own sentence and the answer, where there is one. */
export type HeadsUpOnCanvas = { ids: number[]; entry: EntryId; sentence: string; answer: HeadsUpAnswer | null };

/** The question that fits a Heads-up, and the Metrics in the order its Slots take them. */
function questionOf(h: HeadsUpView): { entry: EntryId; ids: number[]; slots: Record<string, number[]> } {
  if (h.kind === "moving-together" || h.kind === "stopped-moving-together") {
    const ids = h.lead === h.metrics[1] ? [h.metrics[1], h.metrics[0]] : [...h.metrics];
    // Only a link that still stands, with a delay, is a question about which comes first.
    const entry = h.kind === "moving-together" && h.lag > 0 ? "lag" : "correlation";
    return { entry, ids, slots: { first: [ids[0]], second: [ids[1]] } };
  }
  const entry = ({ "direction-change": "change-point", "target-out-of-reach": "reach-target", "unusual-for-season": "usual" } as const)[h.kind];
  return { entry, ids: [h.metrics[0]], slots: { metric: [h.metrics[0]] } };
}

/** The canvas for the actor's Heads-up with this key, or null where they have no such Heads-up. `now` is for tests. */
export async function headsUpOnCanvas(actor: Actor, key: unknown, opts: { now?: number } = {}): Promise<HeadsUpOnCanvas | null> {
  if (typeof key !== "string" || key.length > LONGEST_KEY || !keyMetricIds(key)) return null;
  // A list that cannot be read just now is the same as no such Heads-up: nothing says why.
  const mine = await myHeadsUps(actor, { ...opts, audience: "member" }).catch(() => null);
  const h = mine?.items.find((i) => i.key === key);
  if (!h) return null;
  const { entry, ids, slots } = questionOf(h);
  const [list, done] = await Promise.all([listPicker(actor, ids, ids[0]), runPicker(actor, { entry, slots, settings: {} }, { headsUp: true })]);
  const view = list.groups.flatMap((g) => g.entries).find((e) => e.id === entry);
  const names = ids.flatMap((i) => list.canvas.find((m) => m.id === i)?.name ?? []);
  const picked: Picked = ids.length > 1 ? { first: names[0], second: names[1] } : { metric: names[0] };
  const answer = view && done.ok ? { entry: view, title: questionFor(entry, picked, view.generic), about: names, done } : null;
  return { ids, entry, sentence: h.takeaway.sentence ?? "", answer };
}
