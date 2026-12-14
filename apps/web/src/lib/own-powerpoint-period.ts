// The periods the check screen of an Own PowerPoint offers (spec 0118, ticket 8; GLOSSARY: Filled Copy): the ones that
// have ended by the Workspace's day, newest first. What a browser sends back is only cut apart here; the core decides whether it is a period.
import { periodLabel, periodStart, shiftPeriod, type YearStart } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";

const OFFERED: [Period, string, number][] = [["month", "Months", 24], ["quarter", "Quarters", 12], ["year", "Years", 5], ["week", "Weeks", 12], ["day", "Days", 14]];

/** One entry of the choice: "month:2026-11-01" and its words. */
export type PeriodGroup = { label: string; periods: { value: string; label: string }[] };

/** The ended periods of each span; the first of the first group is the one proposed. */
export function endedPeriods(today: string, yearStart: YearStart): PeriodGroup[] {
  return OFFERED.map(([span, label, count]) => {
    const current = periodStart(today, span, yearStart);
    return {
      label,
      periods: Array.from({ length: count }, (_, i) => {
        const start = shiftPeriod(current, span, -1 - i);
        return { value: `${span}:${start}`, label: periodLabel(start, span, yearStart) };
      }),
    };
  });
}

/** A chosen value as the core takes it; anything else comes out as a period the core refuses. */
export function periodOf(value: unknown): { span: string; start: string } {
  const [span = "", start = ""] = typeof value === "string" ? value.slice(0, 20).split(":") : [];
  return { span, start };
}
