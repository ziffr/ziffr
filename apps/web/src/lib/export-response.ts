// Streams a Workspace Export as a download (GLOSSARY: Workspace Export): shared by the Export page and the page of a
// Closed Workspace. The core checks who asks and when they signed in, and records it; nothing is cached or stored.
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { exportWorkspace, SignInTooOld, WorkspaceExportBusy, WorkspaceExportLimit, WorkspaceExportProblem, type ExportSelection } from "@ziffr/core/workspace-export";
import { SITE_URL } from "@/lib/sign-in";
import { sessionStartedAt } from "@/lib/session-start";

/** Headers of every answer of a download route. */
export const NO_STORE = { "cache-control": "no-store, private" };

/** The file as a response. `back` is the page a person who signed in too long ago is sent to. */
export async function exportResponse(req: Request, actor: Actor, back: string, selection?: ExportSelection): Promise<Response> {
  let file: Awaited<ReturnType<typeof exportWorkspace>>;
  try {
    file = await exportWorkspace(actor, { sessionStartedAt: await sessionStartedAt(), signal: req.signal, selection });
  } catch (e) {
    if (e instanceof SignInTooOld) return Response.redirect(`${SITE_URL}${back}`, 303);
    if (e instanceof Forbidden) return new Response("Not found", { status: 404, headers: NO_STORE });
    if (e instanceof WorkspaceExportLimit) return new Response(e.message, { status: 429, headers: { ...NO_STORE, "retry-after": "3600", "content-type": "text/plain; charset=utf-8" } });
    throw e;
  }
  const bytes = file.stream[Symbol.asyncIterator]();
  // The file is made whole before the first byte is sent (its header holds the digest of everything after it), so the
  // first piece is read here: a busy server or a Workspace over the size limit gets a plain answer, not a broken download.
  let first: IteratorResult<Uint8Array>;
  try {
    first = await bytes.next();
  } catch (e) {
    await bytes.return?.(undefined).catch(() => {});
    const text = { "content-type": "text/plain; charset=utf-8" };
    if (e instanceof WorkspaceExportBusy) return new Response(e.message, { status: 429, headers: { ...NO_STORE, ...text, "retry-after": "300" } });
    if (e instanceof WorkspaceExportProblem) return new Response(e.message, { status: 413, headers: { ...NO_STORE, ...text } });
    throw e;
  }
  let primed: IteratorResult<Uint8Array> | undefined = first;
  const body = new ReadableStream<Uint8Array>({
    // One piece per pull, so the file is read from the database only as fast as it is sent; an error ends the response.
    async pull(controller) {
      const next = primed ?? (await bytes.next());
      primed = undefined;
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() { await bytes.return?.(undefined); },
  });
  return new Response(body, {
    headers: {
      "content-type": "application/gzip",
      "content-disposition": `attachment; filename="${file.filename}"`,
      ...NO_STORE,
      "x-content-type-options": "nosniff",
    },
  });
}
