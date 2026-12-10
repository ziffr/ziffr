// The faults that are already known and filed (GLOSSARY: Method): while one is open, the nightly check of its Method may be out of tolerance
// without failing the night. Each entry names its issue; remove it when the fix lands: an entry whose cells all pass fails the night,
// so nobody forgets (src/nightly/sim.ts, `judge`). Never add an entry to make a night pass without an issue that says what is wrong.
import type { KnownFault } from "./sim";

/** The faults of the Methods that the wrong-model checks (wrong-model.nightly.ts) show. */
export const KNOWN_FAULTS: KnownFault[] = [
  { method: "rank correlation", issue: 2488, why: "the chance rule of rank correlation assumes independent values" },
  { method: "partial correlation", issue: 2488, why: "the chance rule of partial correlation assumes independent values" },
  { method: "lagged correlation", issue: 2488, why: "the best of several delays is judged as if it were the only one, on values that are not independent" },
  { method: "correlation", kind: "season plus trend", issue: 2496, why: "a shared season and trend make a chance that assumes independent values too small" },
  { method: "change point", issue: 2497, why: "a change is reported in series that have none, and nothing warns at 12 periods" },
  { method: "before and after", issue: 2489, why: "a range called four in five holds far fewer, and the season is not taken out" },
  { method: "forecast", kind: "random walk, 3 ahead", issue: 2489, why: "the range is too narrow" },
  { method: "forecast", kind: "carry-over 0.8, 3 ahead", issue: 2489, borderline: true, why: "the range is too narrow" },
  { method: "forecast", kind: "season plus trend, 3 ahead", issue: 2489, why: "the range is off where the season is not seen or is over-fitted" },
  { method: "forecast", kind: "cannot go below zero, 3 ahead", issue: 2489, why: "the range is too narrow" },
  { method: "forecast", kind: "heavy tails (t, 3 df), 3 ahead", issue: 2498, why: "the range is too wide on heavy tails (safe side)" },
];

/** The faults of the reach chance that the calibration check (reach-calibration.nightly.ts) shows. */
export const KNOWN_CALIBRATION_FAULTS: KnownFault[] = [];
