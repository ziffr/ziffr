// How many of a period's newest values a Metric keeps unfolded, and how many days after a period ends it is rolled up (GLOSSARY: Raw Record;
// spec 0110, ticket 4): a Metric's own setting, else the Workspace's, else the built-in default. Read by the write path and the roll-up job; the
// numbers say nothing about a value, so reading them needs no check of who asks. No screen sets them yet (ticket 9).
import { db } from "./db";
import { DEFAULT_KEEP_NEWEST, DEFAULT_ROLL_UP_DAYS } from "./raw-fold";

/** The most values a Metric may keep unfolded: a period holds up to twice this many live rows, and one read returns at most 20000 (supabase/config.toml max_rows), so a larger K would make writes fail as "changed meanwhile". */
export const MAX_KEEP_NEWEST = 5000;

/** The settings of one Metric, as they stand. */
export type RawSettings = { keepNewest: number; rollUpDays: number };

const whole = (v: unknown, from: number, to: number): number | null => (typeof v === "number" && Number.isInteger(v) && v >= from && v <= to ? v : null);

/** A Metric's settings: its own, else its Workspace's, else the defaults. A value outside the allowed range counts as unset (the database holds the same bounds). */
export async function rawSettings(workspaceId: string, metricId: number): Promise<RawSettings> {
  const [{ data: m }, { data: w }] = await Promise.all([
    db().from("metrics").select("raw_keep_newest, raw_roll_up_days").eq("id", metricId).maybeSingle(),
    db().from("workspaces").select("raw_keep_newest, raw_roll_up_days").eq("id", workspaceId).maybeSingle(),
  ]);
  return {
    keepNewest: whole(m?.raw_keep_newest, 2, MAX_KEEP_NEWEST) ?? whole(w?.raw_keep_newest, 2, MAX_KEEP_NEWEST) ?? DEFAULT_KEEP_NEWEST,
    rollUpDays: whole(m?.raw_roll_up_days, 1, 3650) ?? whole(w?.raw_roll_up_days, 1, 3650) ?? DEFAULT_ROLL_UP_DAYS,
  };
}
