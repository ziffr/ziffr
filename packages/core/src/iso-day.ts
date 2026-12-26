// A calendar day as the text Ziffr keys Periods by (GLOSSARY: Period). Written by hand because it is read thousands
// of times while one page is built (Home with many Metrics), where date-fns `format` was a large share of the time.
// Nothing is cached: the day is read from the Date's local fields on every call, so no text can cross between time zones.

/** The day of a Date as yyyy-mm-dd in local time; the same text, and the same RangeError for a Date that is no day, as
 * date-fns `format(d, "yyyy-MM-dd")`. */
export function isoDay(d: Date): string {
  const year = d.getFullYear();
  if (Number.isNaN(year)) throw new RangeError("Invalid time value");
  const month = d.getMonth() + 1;
  const date = d.getDate();
  // "yyyy" counts years before year 1 by era, without a sign: year 0 is written 0001.
  return `${String(year > 0 ? year : 1 - year).padStart(4, "0")}-${month < 10 ? "0" : ""}${month}-${date < 10 ? "0" : ""}${date}`;
}
