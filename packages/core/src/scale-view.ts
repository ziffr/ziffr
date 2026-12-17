// How a Rating's Scale is drawn (GLOSSARY: Rating, Scale, Step, Polarity; spec 0122): the Steps worst to best with their tone, the one-line meaning a
// preset ships, the words at both ends and whether the Scale is long. One place, so the check-in form, the form link, the Goal tile and the Metric page
// show the same Scale. Tones come from goal-tile.ts (stepTone), never from a second rule. Pure; browsers import it.
import { stepTone, type GoalTone } from "./goal-tile";
import { SCALE_PRESETS } from "./rating-presets";
import { PRESET_MEANINGS } from "./rating-meanings";

/** More Steps than this make a Scale "many": a numbered row, only its ends named. */
export const MANY_STEPS = 6;

/** One Step as drawn: its words, number, tone and, for a preset, what it means. */
export type ScaleStepView = { label: string; value: number; tone: GoalTone; meaning: string | null };

/** A Scale as drawn: Steps worst to best (reversed where lower is better), Not applicable apart, the end words and the direction line. */
export type ScaleView = {
  steps: ScaleStepView[];
  /** The Scale's Not applicable Step, with the reserved number -1 a check-in sends; null when the Scale has none. */
  notApplicable: { label: string; value: number } | null;
  /** The word at the worst end and at the best end: the two end Steps' labels, or for a long preset Scale its own words ("Not at all", "Completely"). */
  ends: { worst: string; best: string };
  /** The direction line above the Steps, "Worse → Better" unless the Polarity is a target. */
  direction: { from: string; to: string };
  many: boolean;
};

type Raw = { label: string; value: number | null };

/** The preset a Scale is, found by its numbered Steps (the Metric stores the Steps, not the preset's id; Not applicable does not matter); null for a custom Scale. */
function presetOf(steps: Raw[]) {
  const own = (list: readonly Raw[]) => list.filter((s) => s.value !== null);
  const same = (a: Raw[], b: Raw[]) => a.length === b.length && a.every((s, i) => s.label === b[i].label && s.value === b[i].value);
  return (Object.keys(SCALE_PRESETS) as (keyof typeof SCALE_PRESETS)[]).find((id) => same(own(steps), own(SCALE_PRESETS[id].steps))) ?? null;
}

/** The view of a Scale: pass the stored Steps (Not applicable has no number) or a check-in's Steps (Not applicable is -1). Reads defensively; a stored
 * Scale that is no list gives no Steps. Meanings are given for a preset and for "higher is better" only, where they read true. */
export function scaleView(scale: unknown, polarity: string): ScaleView {
  const raw: Raw[] = Array.isArray(scale) ? scale.filter((s): s is Raw => typeof s?.label === "string" && (s.value === null || (typeof s.value === "number" && Number.isFinite(s.value)))) : [];
  const na = raw.find((s) => s.value === null || (s.value as number) < 0);
  const numbered = raw.filter((s): s is Raw & { value: number } => s.value !== null && s.value >= 0).sort((a, b) => a.value - b.value);
  const preset = presetOf(numbered);
  const said = preset && polarity === "higher" ? PRESET_MEANINGS[preset] : null;
  const ordered = polarity === "lower" ? [...numbered].reverse() : numbered;
  const steps = ordered.map((s) => ({ label: s.label, value: s.value, tone: stepTone(numbered, s.value, polarity), meaning: said?.steps?.[s.value] ?? null }));
  const many = steps.length > MANY_STEPS;
  const target = polarity !== "higher" && polarity !== "lower";
  return {
    steps,
    notApplicable: na ? { label: na.label, value: -1 } : null,
    ends: many && said?.ends ? said.ends : { worst: steps[0]?.label ?? "", best: steps.at(-1)?.label ?? "" },
    direction: many && said?.ends ? { from: said.ends.worst, to: said.ends.best } : target ? { from: "Lower", to: "Higher" } : { from: "Worse", to: "Better" },
    many,
  };
}

/** The words for a Step in a place with little room: its label, or "7 of 10" for a long Scale whose labels are only numbers. */
export function stepWords(view: ScaleView, step: ScaleStepView): string {
  if (!view.many) return step.label;
  return step.label === String(step.value) ? `${step.label} of ${view.steps.length}` : step.label;
}
