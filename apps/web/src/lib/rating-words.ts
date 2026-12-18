// How a Rating's latest value is written where a list or a card shows one figure (GLOSSARY: Rating, Scale, Step; spec 0122). A Rating's value is a Step of its
// Scale, so it is shown as the Step's label, never as a number with a change in percent or a line (those mean something only for a number). Pure.
import { isNotApplicable } from "@ziffr/core/rating-reader";
import { scaleView } from "@ziffr/core/scale-view";

/** The Step label of a Rating's value, "Not applicable" for that mark, or the value as it is when the Scale has no such Step; null when the Metric is no Rating. */
export function ratingValueWords(m: { kind?: string | null; scale?: unknown; polarity: string }, value: number | undefined): string | null {
  if (m.kind !== "rating") return null;
  if (value === undefined) return "–";
  const view = scaleView(m.scale, m.polarity);
  if (isNotApplicable(value)) return view.notApplicable?.label ?? "Not applicable";
  return view.steps.find((s) => s.value === value)?.label ?? String(value);
}
