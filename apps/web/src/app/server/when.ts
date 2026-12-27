// The times of the Server Section (GLOSSARY: Server Section) as the console writes them, in the Workspace's time zone.

/** "26 Dec 2026, 09:41" from "2026-12-26 08:41 UTC" or an ISO time ending in Z; anything else as it came. */
export function consoleTime(at: string, timeZone: string): string {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(?: UTC|Z)$/.exec(at);
  const date = m && new Date(`${m[1]}T${m[2]}Z`);
  if (!date || Number.isNaN(date.getTime())) return at;
  return new Intl.DateTimeFormat("en-GB", { timeZone, dateStyle: "medium", timeStyle: "short" }).format(date);
}
