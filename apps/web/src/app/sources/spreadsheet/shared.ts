// Words and shapes the Spreadsheet Source screens share (spec 0147; GLOSSARY: Spreadsheet Source).
import type { PlaceMetric } from "@ziffr/core/spreadsheet-source";
import type { Period } from "@ziffr/core/types";

/** A Metric the person may send values for. */
export type ScreenMetric = PlaceMetric & { period: Period };

/** The class of a block on these screens. */
export const CARD = "flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-card p-4";

/** A period start date in words. */
export const periodText = (period: string | null, length: Period): string => {
  if (!period) return "";
  const date = new Date(`${period}T00:00:00Z`);
  if (length === "month") return date.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  if (length === "year") return period.slice(0, 4);
  if (length === "quarter") return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${period.slice(0, 4)}`;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
};
