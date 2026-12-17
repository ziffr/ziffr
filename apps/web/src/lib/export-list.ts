// Words beside a Metric in the Workspace Export list (GLOSSARY: Workspace Export): how long ago its newest value was loaded, and which period it is for.
// Pure, so the page can compute them in the browser from the stored time and a test can pin them.

const DAY = 86_400_000;

/** "just now", "5 minutes ago", "3 days ago", "2 months ago" for an ISO time, against `now` (ms); an empty or unreadable time gives null. */
export function agoText(iso: string | null | undefined, now: number): string | null {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return null;
  const ms = Math.max(0, now - t);
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? "" : "s"} ago`;
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return n(Math.floor(ms / 60_000), "minute");
  if (ms < DAY) return n(Math.floor(ms / 3_600_000), "hour");
  if (ms < 30 * DAY) return n(Math.floor(ms / DAY), "day");
  if (ms < 365 * DAY) return n(Math.floor(ms / (30 * DAY)), "month");
  return n(Math.floor(ms / (365 * DAY)), "year");
}

/** A period start as people read it: "2026-11" when it is the first of a month, else the whole date. */
export function periodText(start: string | null | undefined): string | null {
  if (!start || !/^\d{4}-\d{2}-\d{2}/.test(start)) return null;
  return start.slice(8, 10) === "01" ? start.slice(0, 7) : start.slice(0, 10);
}
