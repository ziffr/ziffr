// Receives a file that a Workflow fetched for a Spreadsheet Source (spec 0147). The file is read in memory: only the
// confirmed values are recorded and only the held figures reported; neither the file nor its name is kept or logged.
import { spreadsheetReader } from "./spreadsheet-reading";
import type { FoundValue, HeldFigure, ReceiveSpreadsheetFile, Workbook } from "./spreadsheet-source";

/** Reads the fetched files and records what is certain. The key is checked before any byte of a file is touched. */
export const receiveSpreadsheetFile: ReceiveSpreadsheetFile = async (ports, request, limits) => {
  const known = await ports.sourceForKey(request.key);
  if (!known) return { ok: false, refusal: "wrong_key" };
  const workbooks: Workbook[] = [];
  for (const file of request.files) {
    const read = await spreadsheetReader.read(file, limits);
    // One file that cannot be read stops the whole delivery: it may be the newest one.
    if (!read.ok) return { ok: false, refusal: read.refusal };
    workbooks.push(read.workbook);
  }
  if (workbooks.length === 0) return { ok: true, recorded: 0, held: 0, recognised: false };
  const reading = spreadsheetReader.find(workbooks, known.source, known.context);
  const values = reading.values
    .filter((v: FoundValue) => v.change !== "same")
    .map(({ metricId, period, value }) => ({ metricId, period, value }));
  const held: HeldFigure[] = reading.held;
  if (values.length > 0) await ports.record(known.source.id, values);
  if (held.length > 0) await ports.report(known.source.id, held);
  return { ok: true, recorded: values.length, held: held.length, recognised: reading.recognised };
};
