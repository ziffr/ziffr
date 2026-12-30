// The words the Scheduled Export pages share (GLOSSARY: Scheduled Export, Export Run; spec 0132). Pure.

/** A moment in the export's own time zone. */
export const at = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(iso));

/** A size in KB or MB. */
export const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** What the not-fetched warning says. */
export const unfetched = (number: number, expiredAt: string, timeZone: string) =>
  `Run ${number} was not fetched in full: its files could only be fetched until ${at(expiredAt, timeZone)}. Check the program that fetches them.`;
