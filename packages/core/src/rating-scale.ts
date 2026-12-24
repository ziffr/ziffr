// Scale and Step (GLOSSARY: Rating, Scale, Step; spec 0122): the ordered Steps a Rating Metric's values are chosen from, and the
// rules that keep a Scale small and safe. Pure, so browsers use it too. A Step is a label for reading and a number for working;
// "Not applicable" is the one Step with no number. The Scale is fixed when the Metric is made (the database refuses a change), so
// nothing here converts one Scale into another. Labels are typed by people and arrive by forms, the API, a Pack and an import:
// they are cut to plain text here and drawn as text only everywhere (AGENTS.md rules 3 and 4).
import { Refused } from "./actor";

/** One Step of a Scale: the words people read and the number charts and trends use; null only for "Not applicable". */
export type Step = { label: string; value: number | null };

/** A Scale: its Steps in order, the numbers rising. */
export type Scale = Step[];

/** The most Steps a Scale has. */
export const SCALE_STEPS_MAX = 12;
/** The longest label of a Step, in characters. */
export const STEP_LABEL_MAX = 40;
/** The largest size of a whole Scale as stored (JSON text), in characters. */
export const SCALE_JSON_MAX = 1024;
/** The Step numbers lie between 0 and this. */
export const STEP_VALUE_LIMIT = 1000;

/** The kinds a Metric has: Number is every Metric made before and the default. */
export const METRIC_KINDS = ["number", "rating"] as const;
/** One of the kinds a Metric has. */
export type MetricKind = (typeof METRIC_KINDS)[number];

import { SCALE_PRESETS, type ScalePresetId } from "./rating-presets";
export { SCALE_PRESETS, type ScalePresetId };

/** Whether a text names a preset Scale. */
export const isScalePreset = (v: unknown): v is ScalePresetId => typeof v === "string" && Object.prototype.hasOwnProperty.call(SCALE_PRESETS, v);

/** Whether a text is a kind a Metric can have. */
export const isMetricKind = (v: unknown): v is MetricKind => METRIC_KINDS.includes(v as MetricKind);

/** A label as it is stored: control characters (and line breaks) gone, white space made single, trimmed. Never HTML-escaped: it is only ever drawn as text. */
export function cleanStepLabel(v: unknown): string {
  return String(v ?? "").replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
}

/** The Scale a person or program sent, checked and cleaned, or a refusal in words. Anything but the limits' shape is refused: nothing is passed through. */
export function readScale(input: unknown): Scale {
  if (!Array.isArray(input)) throw new Refused("A Scale is a list of Steps.");
  if (input.length < 2) throw new Refused("A Scale needs at least two Steps.");
  if (input.length > SCALE_STEPS_MAX) throw new Refused(`A Scale has at most ${SCALE_STEPS_MAX} Steps.`);
  const steps: Scale = [];
  const seen = new Set<string>();
  let last = -Infinity;
  let withoutNumber = 0;
  for (const raw of input) {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Refused("Each Step has a label and a number.");
    const label = cleanStepLabel((raw as Record<string, unknown>).label);
    if (!label) throw new Refused("Every Step needs a label.");
    if (label.length > STEP_LABEL_MAX) throw new Refused(`A Step label has at most ${STEP_LABEL_MAX} characters.`);
    const key = label.toLocaleLowerCase();
    if (seen.has(key)) throw new Refused(`Two Steps are called “${label}”: each label is used once.`);
    seen.add(key);
    const v = (raw as Record<string, unknown>).value;
    if (v === null) {
      if (++withoutNumber > 1) throw new Refused("Only one Step may have no number (Not applicable).");
      steps.push({ label, value: null });
      continue;
    }
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > STEP_VALUE_LIMIT) throw new Refused(`A Step number is a number between 0 and ${STEP_VALUE_LIMIT}: a Scale's own Steps are never negative (-1 is Not applicable).`);
    if (v <= last) throw new Refused("The Step numbers rise from the first Step to the last.");
    last = v;
    steps.push({ label, value: v });
  }
  if (steps.filter((s) => s.value !== null).length < 2) throw new Refused("A Scale needs at least two Steps with a number.");
  // A second wall: the limits above keep a Scale under this already (12 Steps of 40 characters), and the database checks the same size.
  if (JSON.stringify(steps).length > SCALE_JSON_MAX) throw new Refused("This Scale is too long: use fewer or shorter labels.");
  return steps;
}

/** The Scale a new Rating is made with: a preset by id, or a custom list. Anything else is refused in words. */
export function scaleFromChoice(preset: unknown, custom: unknown): Scale {
  if (preset === "custom") return readScale(custom);
  if (isScalePreset(preset)) return SCALE_PRESETS[preset].steps.map((s) => ({ ...s }));
  throw new Refused("Pick a Scale for the Rating.");
}

/** The Scale as the database returned it (jsonb), or null when it holds none that is whole: a Metric of kind Number has none. */
export function scaleOf(stored: unknown): Scale | null {
  if (stored === null || stored === undefined) return null;
  try { return readScale(stored); } catch { return null; }
}

/** The Step a recorded number is, or null when it is none of the Scale's numbered Steps. */
export function stepOfNumber(scale: Scale, value: number): Step | null {
  return scale.find((s) => s.value !== null && s.value === value) ?? null;
}

/** The words a person reads for a recorded number: the Step's label, or the number itself when no Step has it. */
export function stepLabel(scale: Scale, value: number): string {
  return stepOfNumber(scale, value)?.label ?? (value === NOT_APPLICABLE_VALUE ? notApplicableLabel(scale) : null) ?? String(value);
}

/** The reserved stored value of "Not applicable" (see rating-reader.ts, which reads it for calculations). */
export const NOT_APPLICABLE_VALUE = -1;

/** The label of the Scale's Not applicable Step, or null when it has none. */
export const notApplicableLabel = (scale: Scale): string | null => scale.find((s) => s.value === null)?.label ?? null;

/** Whether a number a person or program sent is a value this Scale takes: one of its numbered Steps, or -1 when the Scale has the Not applicable Step. */
export const takesValue = (scale: Scale, value: number): boolean => stepOfNumber(scale, value) !== null || (value === NOT_APPLICABLE_VALUE && notApplicableLabel(scale) !== null);

/** The numbered Steps of a Scale: what charts, averages and trends work on. */
export const numberedSteps = (scale: Scale): (Step & { value: number })[] => scale.filter((s): s is Step & { value: number } => s.value !== null);

/** The numbers a value may be, in words, for the refusal of one that is not a Step. */
export function stepsInWords(scale: Scale): string {
  const na = notApplicableLabel(scale);
  return [...numberedSteps(scale).map((s) => (String(s.value) === s.label ? s.label : `${s.value} (${s.label})`)), ...(na ? [`${NOT_APPLICABLE_VALUE} (${na})`] : [])].join(", ");
}

/** The Step nearest an average of Step numbers; on a tie the lower Step wins, the careful side (spec 0122, Roll-up). */
export function nearestStep(scale: Scale, average: number): Step | null {
  let best: (Step & { value: number }) | null = null;
  for (const s of numberedSteps(scale)) if (!best || Math.abs(s.value - average) < Math.abs(best.value - average)) best = s;
  return best;
}

/** Whether a target given as a Step number is allowed for a Scale: null (no target) or one of its numbered Steps. */
export const isTargetStep = (scale: Scale, v: number | null): boolean => v === null || stepOfNumber(scale, v) !== null;

/** Why a Rating's Target is refused, or null (spec 0122, Targets for Ratings): it is one numbered Step of the Scale (never Not applicable, -1, nor a number between Steps), in the
 * one bound the Polarity fits (at least where higher is better, at most where lower is better); "closer to target" offers none. `min` and `max` are the Target Range's bounds. */
export function ratingTargetRefusal(scale: Scale, polarity: unknown, min: unknown, max: unknown): string | null {
  const bound = (v: unknown): number | null | "bad" => (v === null || v === undefined ? null : typeof v === "number" && Number.isFinite(v) ? v : "bad");
  const lo = bound(min);
  const hi = bound(max);
  if (lo === "bad" || hi === "bad") return "A Rating's target is one of the Steps of its Scale.";
  if (lo === null && hi === null) return null;
  if (polarity !== "higher" && polarity !== "lower") return "A Rating whose better is \"closer to target\" has no Step to reach. Choose higher or lower is better to set a target.";
  if (polarity === "higher" && hi !== null) return "A Rating's target is a Step to reach: where higher is better it is the lowest Step that counts, with no upper end.";
  if (polarity === "lower" && lo !== null) return "A Rating's target is a Step to reach: where lower is better it is the highest Step that counts, with no lower end.";
  return isTargetStep(scale, polarity === "higher" ? lo : hi) ? null : "A Rating's target is one of the Steps of its Scale.";
}

/** The In-period Aggregation rules (Submission Rules) a Rating allows: a check-in replaces the period's Step or is refused when there is one. Steps are never added up or kept beside each other as a total. */
export const RATING_SUBMISSION_RULES = ["overwrite", "reject"] as const;

/** The columns of a Rating that are fixed with its Scale: a Step is no amount, so no unit, format, decimals or way of adding up applies. */
const RATING_FIXED = { aggregation: "its way of adding up", unit: "its unit", unit_position: "the side of its unit", format: "its format", decimals: "its decimals" } as const;

/** Why a change to a Rating's description is refused, or null: `current` is the Metric's row, `next` only the columns the change writes. A column sent back as it
 * is changes nothing (the form sends every field). The final targets must be Steps of the Scale and the rule one a Rating allows. */
export function ratingChangeRefusal(current: Record<string, unknown>, next: Record<string, unknown>): string | null {
  const scale = scaleOf(current.scale);
  if (!scale) return "This Rating's Scale could not be read, so it is not changed.";
  for (const [col, words] of Object.entries(RATING_FIXED)) if (col in next && String(next[col] ?? "") !== String(current[col] ?? "")) return `A Rating's ${words} cannot be changed.`;
  // Average, Min and Max are stored as `overwrite`, so what the period's value is made from is looked at too.
  if (("submission_rule" in next && !(RATING_SUBMISSION_RULES as readonly unknown[]).includes(next.submission_rule)) || ["average", "min", "max"].includes(next.in_period_aggregation as string)) return "A Rating takes one check-in per period: its rule is to replace the value or to refuse a second one.";
  // A Step is no amount, so no range of amounts applies: -1 (Not applicable) would lie outside it. Clearing one is allowed.
  for (const col of ["allowed_min", "allowed_max"]) if (col in next && next[col] !== null && next[col] !== undefined) return "A Rating has no allowed range: its values are Steps of its Scale.";
  // The Target: one Step, in the one bound the final Polarity fits. Checked when a target column or the Polarity is written, so a row older than this rule can still be edited otherwise.
  if ("target_min" in next || "target_max" in next || "polarity" in next) {
    const at = (col: string) => (col in next ? next[col] : current[col]);
    const why = ratingTargetRefusal(scale, at("polarity"), at("target_min"), at("target_max"));
    if (why) return why;
  }
  return null;
}

/** Why an Analysis refuses a Rating (spec 0122): it works on figures, and a Rating's values are Steps. */
export const RATING_NOT_ANALYSED = "An Analysis works on figures. A Rating's values are Steps, so it takes none.";

/** The words a Rating's Prompt asks with (GLOSSARY: Check-in); never the Metric's own wording. */
export const CHECK_IN_QUESTION = "How is this going, and what changed?";

/** The answer choices of a check-in, in the Scale's order, Not applicable last with its reserved number -1 where the Scale has it. */
export function checkInSteps(scale: Scale): { label: string; value: number }[] {
  const steps = numberedSteps(scale).map((s) => ({ label: s.label, value: s.value }));
  const na = notApplicableLabel(scale);
  return na === null ? steps : [...steps, { label: na, value: NOT_APPLICABLE_VALUE }];
}
