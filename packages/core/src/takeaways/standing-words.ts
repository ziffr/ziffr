// The small words of a peer standing that more than one place writes (GLOSSARY: Peer standing, Peers, Place, Middle, Middle half; spec 0097, ticket 6).
// One writer, so the Takeaway under the result and the picture above it say a place and the middle the same way. The long sentences stay with the feature.

/** English ordinal of a place: 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(n: number): string {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** The title of the picture of a standing: the Metric's name, then what is drawn. */
export function standingChartTitle(name: string, hasHalf: boolean): string {
  return `${name}: each peer's place, with the middle${hasHalf ? " and the middle half" : ""}`;
}

/** The line under the picture, which names the line and the shade so that nothing is told apart by colour alone. `half` is null below 5 peers. */
export function standingChartLegend(middle: string, half: { lo: string; hi: string } | null): string {
  return `The dark line is the middle (${middle}).${half ? ` The shaded stretch is the middle half, ${half.lo} to ${half.hi}.` : ""}`;
}
