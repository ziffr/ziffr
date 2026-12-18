// The preset Scales of the Rating form (spec 0122, decision 3), apart from rating-scale.ts so browsers can import them: this file needs nothing else.
type Step = { label: string; value: number | null };
type Scale = Step[];
const range = (n: number): Scale => Array.from({ length: n }, (_, i) => ({ label: String(i + 1), value: i + 1 }));

/** The preset Scales of the form (spec 0122, decision 3); a custom list of labelled Steps is the sixth choice. */
export const SCALE_PRESETS = {
  "1-10": { name: "1 to 10", steps: range(10) },
  "1-5": { name: "1 to 5", steps: range(5) },
  "1-4": { name: "1 to 4", steps: range(4) },
  "1-4-status": { name: "Off track, At risk, On track, Done", steps: [{ label: "Off track", value: 1 }, { label: "At risk", value: 2 }, { label: "On track", value: 3 }, { label: "Done", value: 4 }] },
  "yes-maybe-no": { name: "Yes, Maybe, No, Not applicable", steps: [{ label: "No", value: 1 }, { label: "Maybe", value: 2 }, { label: "Yes", value: 3 }, { label: "Not applicable", value: null }] },
  "yes-no": { name: "Yes or No", steps: [{ label: "No", value: 1 }, { label: "Yes", value: 2 }] },
} as const satisfies Record<string, { name: string; steps: Scale }>;

/** The id of a preset Scale. */
export type ScalePresetId = keyof typeof SCALE_PRESETS;

/** The preset a Scale is, found by its numbered Steps (the Metric stores the Steps, not the preset's id; Not applicable does not matter); null for a custom Scale. */
export function presetOfSteps(steps: readonly Step[]): ScalePresetId | null {
  const own = (list: readonly Step[]) => list.filter((s) => s.value !== null);
  const same = (a: Step[], b: Step[]) => a.length === b.length && a.every((s, i) => s.label === b[i].label && s.value === b[i].value);
  return (Object.keys(SCALE_PRESETS) as ScalePresetId[]).find((id) => same(own(steps), own(SCALE_PRESETS[id].steps))) ?? null;
}
