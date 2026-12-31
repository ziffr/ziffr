// Receives a file that a Workflow fetched for a Spreadsheet Source (spec 0147). The file is read in memory: only the
// confirmed values are recorded and only the held figures reported; neither the file nor its name is kept or logged.
import { readIsolated } from "./spreadsheet-reading-isolated";
import type { FoundValue, HeldFigure, ReceiveSpreadsheetFile } from "./spreadsheet-source";

/** Reads the fetched files and records what is certain. The key is checked before any byte of a file is touched. */
export const receiveSpreadsheetFile: ReceiveSpreadsheetFile = async (ports, request, limits) => {
  const known = await ports.sourceForKey(request.key);
  if (!known) return { ok: false, refusal: "wrong_key" };
  if (request.files.length === 0) return { ok: true, recorded: 0, held: 0, recognised: false };
  // Parsed and read in a worker with a time and memory limit, never on the server's own thread.
  const read = await readIsolated(request.files, known.source, known.context, known.owner, limits);
  if (!read.ok) return { ok: false, refusal: read.refusal };
  // Reading may have waited: a key revoked since, or a person who has left, records and reports nothing.
  if ((await ports.sourceForKey(request.key))?.source.id !== known.source.id) return { ok: false, refusal: "wrong_key" };
  const { reading } = read;
  const values = reading.values
    .filter((v: FoundValue) => v.change !== "same")
    .map(({ metricId, period, value }) => ({ metricId, period, value }));
  const held: HeldFigure[] = reading.held;
  if (values.length > 0) await ports.record(known.source.id, values);
  if (held.length > 0) await ports.report(known.source.id, held);
  return { ok: true, recorded: values.length, held: held.length, recognised: reading.recognised };
};
