// The words of the marks on a row of the Metrics list (spec 0080; GLOSSARY: Metric, Submitter, Due Date, Question, Task).
// Pure: it reads nothing. What may be named is decided in metric-list-marks.ts, which hands a name or null here.
import { format, parseISO } from "date-fns";

/** The first word of a person's name, the one a mark uses. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? "";

const when = (d: { date: string; late: boolean }, today: string) => (d.late ? `late since ${format(parseISO(d.date), "d MMM")}` : d.date === today ? "due today" : `due ${format(parseISO(d.date), "d MMM")}`);
const andOthers = (who: string | null, more: number) => `${who ?? "another person"}${more > 0 ? ` and ${more} ${more === 1 ? "other" : "others"}` : ""}`;

/** The chip of a value the person owes themselves. */
export const yourValueWords = (d: { date: string; late: boolean }, today: string) => `Your value is ${when(d, today)}`;

/** The chip of a value somebody else owes; `who` is null where the person may not be named. */
export const waitingForWords = (d: { date: string; late: boolean; who: string | null; more: number }, today: string) => `Waiting for ${andOthers(d.who, d.more)} · ${when(d, today)}`;

/** The words for open Questions and Tasks colleagues addressed to the person. */
export function asksYouWords(a: { who: string | null; more: number }): string {
  const who = andOthers(a.who, a.more);
  return `${who.charAt(0).toUpperCase()}${who.slice(1)} ${a.more > 0 ? "ask" : "asks"} you`;
}
