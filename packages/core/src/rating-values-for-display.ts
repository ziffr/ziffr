// The Values of a Rating Metric as a screen draws them (GLOSSARY: Rating, Step, Not applicable; spec 0122): Not applicable is left out.
// TODO swap to the shared reader `rating-reader.ts` when the check-in slice (0122-2) lands; this thin copy is the one place meanwhile.

/** The points of a Rating without its Not applicable periods (the reserved number -1 and anything that is not a finite number). */
export function ratingPointsForDisplay<P extends { period: string; value: number }>(points: readonly P[]): P[] {
  return points.filter((p) => Number.isFinite(p.value) && p.value !== -1);
}
