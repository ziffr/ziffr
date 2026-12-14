// The detectability table of the change point (GLOSSARY: Change point, Takeaway; spec 0109, ticket 2): the smallest step in level, in times the usual ups and
// downs, that the change point finds in at least 4 of 5 series, by number of periods. DATA, made by `changePointTable` (test/reference/detectability-simulation.ts):
// 500 seeded series a cell (seed 1000 + the number of periods), independent ups and downs of 1, a step in the middle, steps from 1 to 12 in halves, the first step on
// the grid that is found in 4 of 5 series. Never read by hand: `detectability.ts` reads it, and a seeded run in `detectability.test.ts` holds it to the Method.
// Made once and committed; a change to the change point's bar (change-point.ts) means making it again (`DETECT_RUN`, see the Methods guide, "How small a step Ziffr can see").

/** Periods → the smallest step (in usual ups and downs) found in at least 4 of 5 series; rows that never rise with more periods. */
export const CHANGE_POINT_SEEN_STEP: readonly (readonly [periods: number, step: number])[] = [
  [8, 8], // 7 in the run; held at 8 so that no row rises with more periods
  [10, 8],
  [12, 8],
  [16, 7.5],
  [20, 7.5],
  [24, 7],
  [30, 5.5],
  [36, 5],
  [48, 4],
  [60, 3],
  [72, 3],
  [96, 2.5],
  [120, 2],
];
