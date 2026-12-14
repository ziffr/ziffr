// Setting and clearing a Metric's Allowed range (GLOSSARY: Allowed range; spec 0107): the Metric Owner only.
import type { Actor } from "./actor";
import { updateMetricDetails } from "./metrics";

/** The Metric Owner sets the lowest and highest value the Metric can hold, or clears an end (or both) with null. An end
 * left out stays as it is. Refused for anyone but the owner, for a Derived Metric or Total, for ends that are not finite
 * numbers of reasonable size or whose lowest is above the highest, and where a Target Range or a Target Series value would
 * lie outside. The change is a Version and an Audit Log line. Nothing checks values against it yet (a later ticket). */
export async function setAllowedRange(actor: Actor, metricId: number, ends: { min?: number | null; max?: number | null }): Promise<void> {
  const e = (ends && typeof ends === "object" ? ends : {}) as { min?: number | null; max?: number | null };
  await updateMetricDetails(actor, metricId, { allowedMin: e.min, allowedMax: e.max });
}
