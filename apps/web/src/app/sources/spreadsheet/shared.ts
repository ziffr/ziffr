// Words and shapes the Spreadsheet Source screens share (spec 0147; GLOSSARY: Spreadsheet Source).
import type { SpreadsheetMetric } from "@ziffr/core/spreadsheet-sources";
import type { Period } from "@ziffr/core/types";

/** A Metric the person may send values for, or one still being set up in New metric. */
export type ScreenMetric = SpreadsheetMetric;

/** The id a Metric that is not saved yet has on these screens; no stored Metric has it. */
export const DRAFT_ID = -1;

/** The class of a block on these screens. */
export const CARD = "flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-card p-4";

/** A period start date in words. */
export const periodText = (period: string | null, length: Period): string => {
  if (!period) return "";
  const date = new Date(`${period}T00:00:00Z`);
  if (length === "month") return date.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  if (length === "year") return period.slice(0, 4);
  if (length === "quarter") return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${period.slice(0, 4)}`;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
};

/** The word for one period of a length. */
export const periodWord = (length: Period): string => (length === "day" ? "day" : length === "week" ? "week" : length);

/** Where a browser keeps the name of the file last used for a Spreadsheet Source; the name is never sent to the server. */
export const fileNameKey = (sourceId: number) => `ziffr:spreadsheet-file:${sourceId}`;
