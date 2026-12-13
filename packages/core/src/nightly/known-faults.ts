// The faults that are already known and filed (GLOSSARY: Method): one entry per Method AND kind of series AND number of periods, with the
// worst rate measured at 1,000 runs (on main of 2026-12-10 to 2026-12-14). A listed cell may be out of tolerance, but not worse than its
// rate plus a margin: a new fault in the same Method shows as a cell nothing covers or one above its entry. An entry whose cell falls back inside
// the tolerance fails the night, so nobody forgets to remove it (src/nightly/sim.ts, `judge`); `borderline` entries sit near the edge of the tolerance
// (or rest on few unwarned runs) and are never called stale. `issue` is where the fault was described; where that issue is closed, the entry is what
// its fix left. Never add an entry to make a night pass without an issue that says what is wrong.
import type { KnownCalibrationFault, KnownFault } from "./sim";

/** The faults of the Methods that the wrong-model checks (wrong-model.nightly.ts) show. */
export const KNOWN_FAULTS: KnownFault[] = [
  { method: "correlation", kind: "random walk", n: 36, rate: 0.071, issue: 2496, borderline: true, why: "two walks that have nothing to do with each other: the false alarm rate sits at the 7 % ceiling" },
  { method: "correlation", kind: "season plus trend", n: 12, rate: 0.071, issue: 2496, borderline: true, why: "a season and a trend in 12 periods: the false alarm rate sits at the 7 % ceiling" },
  { method: "rank correlation", kind: "season plus trend", n: 12, rate: 0.076, issue: 2496, borderline: true, why: "a season and a trend in 12 periods: the false alarm rate sits at the 7 % ceiling" },
  { method: "lagged correlation", kind: "heavy tails (t, 3 df)", n: 36, rate: 0.076, issue: 2816, borderline: true, why: "the false alarm rate sits near the 7 % ceiling: 7.6 % at seed 901276, within it at seeds 42 and 7 (measured 2026-12-13 on main)" },
  { method: "lagged correlation", kind: "heavy tails (t, 3 df)", n: 60, rate: 0.075, issue: 2816, borderline: true, why: "the false alarm rate sits near the 7 % ceiling: 7.5 % at seed 818411, 5.7 % at seed 42, 5.5 % at seed 7, so about 100 such cells trip the ceiling by chance on some nights (measured 2026-12-12 on main)" },
  { method: "change point", kind: "season plus trend", n: 12, rate: 0.126, issue: 2497, why: "a season and a trend are read as a change in 12 periods, where nothing warns" },
  { method: "change point", kind: "cannot go below zero", n: 12, rate: 0.075, issue: 2497, borderline: true, why: "the false alarm rate sits at the 7 % ceiling: 4.5 to 7.5 % over seeds 42, 7 and 818411 (measured 2026-12-12 on main)" },
  { method: "forecast", kind: "random walk, 3 ahead", n: 12, rate: 0.703, issue: 2489, borderline: true, why: "12 periods of a random walk give a range a little too narrow, at the 72 % floor" },
  { method: "forecast", kind: "season plus trend, 3 ahead", n: 12, rate: 0.543, issue: 2489, why: "12 periods do not show the season, so the range is far too narrow" },
  { method: "forecast", kind: "season plus trend, 3 ahead", n: 36, rate: 0.876, issue: 2489, borderline: true, why: "the range is a little too wide where the season has been seen three times, at the 88 % ceiling" },
  { method: "forecast", kind: "heavy tails (t, 3 df), 3 ahead", n: 12, rate: 0.921, issue: 2498, why: "one huge miss among 12 periods makes the range too wide (safe side)" },
  { method: "forecast", kind: "cannot go below zero, 3 ahead", n: 12, rate: 0.712, issue: 2489, borderline: true, why: "12 periods of a series held at zero give a range at the 72 % floor" },
  { method: "before and after", kind: "random walk", n: 12, rate: 0.459, issue: 2489, why: "a level that wanders is taken for steady, so the range called four in five holds far fewer" },
  { method: "before and after", kind: "random walk", n: 24, rate: 0.417, issue: 2489, why: "a level that wanders is taken for steady, so the range called four in five holds far fewer" },
  { method: "before and after", kind: "random walk", n: 36, rate: 0.333, issue: 2489, borderline: true, why: "a level that wanders is taken for steady, so the range called four in five holds far fewer" },
  { method: "before and after", kind: "carry-over 0.8", n: 12, rate: 0.549, issue: 2489, why: "each value carries over to the next, which the range does not allow for, so it holds far fewer than four in five" },
  { method: "before and after", kind: "carry-over 0.8", n: 24, rate: 0.459, issue: 2489, why: "each value carries over to the next, which the range does not allow for, so it holds far fewer than four in five" },
  { method: "before and after", kind: "carry-over 0.8", n: 36, rate: 0.395, issue: 2489, borderline: true, why: "each value carries over to the next, which the range does not allow for, so it holds far fewer than four in five" },
  { method: "before and after", kind: "season plus trend", n: 12, rate: 0.264, issue: 2489, why: "12 periods cannot take the season out, so the range called four in five holds far fewer" },
  { method: "before and after", kind: "cannot go below zero", n: 12, rate: 0.482, issue: 2489, why: "a series held at zero wanders and is taken for steady, so the range called four in five holds far fewer" },
  { method: "before and after", kind: "cannot go below zero", n: 24, rate: 0.32, issue: 2489, why: "a series held at zero wanders and is taken for steady, so the range called four in five holds far fewer" },
  { method: "before and after", kind: "cannot go below zero", n: 36, rate: 0.355, issue: 2489, borderline: true, why: "a series held at zero wanders and is taken for steady, so the range called four in five holds far fewer" },
];

/** The faults of the reach chance that the calibration check (reach-calibration.nightly.ts) shows. */
export const KNOWN_CALIBRATION_FAULTS: KnownCalibrationFault[] = [];
