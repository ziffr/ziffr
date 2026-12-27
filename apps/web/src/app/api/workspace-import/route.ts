// POST /api/workspace-import (spec 0040, ticket 9; GLOSSARY: Workspace Export): receives the file of a Workspace Export
// as the raw body, writes it to a temporary file within the size limit while it arrives, and starts the import job
// (core: startWorkspaceImport), which reads and deletes the file. It answers with the job's id; the progress page
// follows it. Only for a signed-in person on an Installation that is not hosted Ziffr.
// Security: the upload is untrusted. The size is counted as the bytes arrive and the stream is stopped at the limit,
// never after; the file is made readable by this process only and is deleted when the job ends or the upload fails.
// A browser of another site cannot send this request: it carries a header that makes a cross-site request ask first,
// and the session cookie is SameSite=Lax. With `x-ziffr-import-mode: check` it only reads the file and answers with the dry-run report. Nothing of the file's content is looked at here. A selection (`x-ziffr-import-selection`, kinds to bit sets) can only narrow what the file holds.
import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { beginImport, claimUpload, dropUpload, importedWorkspaceId, importLimits, importOffered, previewWorkspaceImport, sweepUploads, touchUpload, uploadPathFor } from "@ziffr/core/workspace-import";
import { reopenKits } from "@ziffr/ee-kit-unlock";
import { ImportSelectionProblem, parseImportSelectionHeader } from "@ziffr/core/workspace-import-selection";
import { forPeople } from "@/lib/action-result";
import { isDemo, personFor, sessionUser } from "@/lib/auth";

async function reopenImportedKits(job: string) {
  const workspaceId = await importedWorkspaceId(job);
  if (workspaceId) await reopenKits(workspaceId);
}

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** An upload that sends no byte for this long is cut, and one that takes this long altogether. */
const IDLE_MS = 30_000;
const UPLOAD_MS = 15 * 60_000;

const say = (error: string, status: number) => Response.json({ error }, { status, headers: { "cache-control": "no-store" } });

/** Takes the file and starts the import. */
export async function POST(req: Request) {
  if (!importOffered()) return say("A new Workspace on hosted Ziffr is a trial: import a Workspace Export on an Installation of your own.", 403);
  if (req.headers.get("x-ziffr-import") !== "1" || !req.body) return say("Send the file as the body of the request.", 400);
  const user = await sessionUser();
  if (!user || (await isDemo())) return say("Sign in to import a Workspace.", 401);
  const person = await personFor(user);
  // What the person ticked (untrusted): shape and size are checked here, the core only ever narrows the file by it. Read before the upload starts, so a bad one claims no place.
  let selection;
  try {
    selection = parseImportSelectionHeader(req.headers.get("x-ziffr-import-selection"));
  } catch (e) {
    return say(e instanceof ImportSelectionProblem ? e.message : "The selection is not readable.", 400);
  }
  const { fileBytes } = importLimits();
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > fileBytes) return say(`The file is larger than ${fileBytes.toLocaleString("en")} bytes, which is the most this Installation reads.`, 413);
  // Refused before a byte is written: a person who may not import, or one who has an import running, fills no disk.
  // A place is claimed first: it counts against the person's and the Installation's limits at once.
  let job: string;
  try {
    job = await claimUpload(person);
  } catch (e) {
    return say(forPeople(e) ?? "The import could not be started.", 400);
  }
  await sweepUploads().catch(() => undefined);
  const path = uploadPathFor(person);
  let size = 0;
  let beat = 0;
  const stop = new AbortController();
  // A byte must come within IDLE_MS of the last (or of the start); every arriving chunk is a sign of life for the job.
  let idle = setTimeout(() => stop.abort(), IDLE_MS);
  const count = new Transform({
    transform(chunk: Buffer, _enc, done) {
      size += chunk.length;
      clearTimeout(idle);
      idle = setTimeout(() => stop.abort(), IDLE_MS);
      if (Date.now() - beat > 10_000) {
        beat = Date.now();
        void touchUpload(person, job).catch(() => undefined);
      }
      done(size > fileBytes ? new Error("too large") : null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as never), count, createWriteStream(path, { mode: 0o600 }), { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(UPLOAD_MS)]) });
  } catch {
    await dropUpload(person, job, path);
    return size > fileBytes ? say(`The file is larger than ${fileBytes.toLocaleString("en")} bytes, which is the most this Installation reads.`, 413) : say("The upload was cut off. Try again.", 400);
  } finally {
    clearTimeout(idle);
  }
  // The dry run (header `x-ziffr-import-mode: check`): the file is read and checked, nothing is written, and the report
  // comes back to be shown. The file is deleted; sending it again with the report's confirmation starts the import.
  if (req.headers.get("x-ziffr-import-mode") === "check") {
    try {
      return Response.json({ report: await previewWorkspaceImport(person, job, path, { selection }) }, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      return say(forPeople(e) ?? "The file could not be checked.", 400);
    }
  }
  // The confirmation is the digest of the report the person saw; the core compares it with the file's own report, and a file of version 4 without it starts nothing.
  const confirmation = req.headers.get("x-ziffr-import-confirm")?.slice(0, 64) || undefined;
  try {
    const { id, done } = await beginImport(person, job, path, { confirmation, selection });
    // The import leaves every priced kit locked; a genuine Unlock Code in the file is checked once it is there.
    void done.then(() => reopenImportedKits(id)).catch((e) => console.error("A moved kit could not be unlocked:", e instanceof Error ? e.message : e));
    return Response.json({ id }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return say(forPeople(e) ?? "The import could not be started.", 400);
  }
}
