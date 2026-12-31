// What the Spreadsheet Source screens are given by the server (spec 0147; GLOSSARY: Spreadsheet Source): the Metrics the
// person may send values for, and their own Sources with what reading them needs. Nothing about anyone else's.
import type { Actor } from "@ziffr/core/actor";
import { getSpreadsheetSource, listSpreadsheetMetrics, listSpreadsheetSources, spreadsheetReadingContext } from "@ziffr/core/spreadsheet-sources";

/** The person's Metrics, Sources and reading contexts. */
export async function loadSpreadsheet(actor: Actor) {
  const [metrics, summaries] = await Promise.all([listSpreadsheetMetrics(actor), listSpreadsheetSources(actor)]);
  const sources = await Promise.all(
    summaries.map(async ({ id }) => {
      const [{ places, names }, context] = await Promise.all([getSpreadsheetSource(actor, id), spreadsheetReadingContext(actor, id)]);
      return { id, places, names: names ?? [], context };
    }),
  );
  return { metrics, summaries, sources };
}
