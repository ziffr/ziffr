// POST /settings/export/download (spec 0040, ticket 8; GLOSSARY: Workspace Export): the Workspace Export as a file, for
// the Workspace's Owner after a sign-in from the last 10 minutes. The core checks who asks and when they signed in,
// records it, and builds the file while it is read; this only streams it, never cached and never stored, and ends the
// response with an error, not a short file, when the core cannot finish it.
import { currentActor } from "@/lib/viewer";
import { Forbidden } from "@ziffr/core/actor";
import { exportWorkspace, parseExportSelection, SelectionProblem, SignInTooOld, WorkspaceExportBusy, WorkspaceExportLimit, WorkspaceExportProblem } from "@ziffr/core/workspace-export";
import { BodyTooLarge, readCappedBody } from "@/lib/capped-body";
import { SELECTION_MAX_TEXT } from "@ziffr/core/workspace-export";
import { SITE_URL } from "@/lib/sign-in";
import { refuseOtherSites } from "@/lib/own-origins";
import { sessionStartedAt } from "@/lib/session-start";

/** The most a request body may hold: the selection at its longest, the form field around it and a little room. */
const BODY_MAX = SELECTION_MAX_TEXT + 1024;
const NO_STORE = { "cache-control": "no-store, private" };

/** Streams the file. Anyone but the Owner gets 404; an Owner who signed in too long ago is sent back to the page. */
export async function POST(req: Request) {
  // Only from this site's own page: a page of another site, or of a sibling subdomain, cannot start a download.
  const refused = refuseOtherSites(req, NO_STORE);
  if (refused) return refused;
  // Who asks is settled before a byte of the body is read, so nobody but the Owner makes the server hold a body. The core checks
  // the Owner (and the sign-in) again against the database when it builds the file.
  let actor;
  try {
    actor = await currentActor();
  } catch {
    return new Response("Not found", { status: 404, headers: NO_STORE });
  }
  if (actor.role !== "owner") return new Response("Not found", { status: 404, headers: NO_STORE });
  // What the Owner ticked, as the form field `selection` (JSON) or a JSON body: untrusted, read only up to the most a selection may be (plus a form's own framing), checked for shape and size by the core, and only ever
  // matched against what the Owner sees. Absent means the whole Workspace, as before.
  let selection;
  try {
    const type = req.headers.get("content-type") ?? "";
    if (type.includes("application/json")) selection = parseExportSelection(new TextDecoder().decode(await readCappedBody(req, BODY_MAX)));
    else if (type.includes("form")) selection = parseExportSelection((await new Response(new Blob([(await readCappedBody(req, BODY_MAX)) as BlobPart]), { headers: { "content-type": type } }).formData()).get("selection") ?? undefined);
  } catch (e) {
    if (e instanceof BodyTooLarge) return new Response(e.message, { status: 413, headers: { ...NO_STORE, "content-type": "text/plain; charset=utf-8" } });
    if (e instanceof SelectionProblem) return new Response(e.message, { status: 400, headers: { ...NO_STORE, "content-type": "text/plain; charset=utf-8" } });
    throw e;
  }
  let file: Awaited<ReturnType<typeof exportWorkspace>>;
  try {
    file = await exportWorkspace(actor, { sessionStartedAt: await sessionStartedAt(), signal: req.signal, selection });
  } catch (e) {
    if (e instanceof SignInTooOld) return Response.redirect(`${SITE_URL}/settings/export`, 303);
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
