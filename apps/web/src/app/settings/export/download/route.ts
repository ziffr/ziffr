// POST /settings/export/download (spec 0040, ticket 8; GLOSSARY: Workspace Export): the Workspace Export as a file, for
// the Workspace's Owner after a sign-in from the last 10 minutes. The core checks who asks and when they signed in,
// records it, and builds the file while it is read; this only streams it, never cached and never stored, and ends the
// response with an error, not a short file, when the core cannot finish it.
import { currentActor } from "@/lib/viewer";
import { Forbidden } from "@ziffr/core/actor";
import { parseExportSelection, SelectionProblem } from "@ziffr/core/workspace-export";
import { BodyTooLarge, readCappedBody } from "@/lib/capped-body";
import { SELECTION_MAX_TEXT } from "@ziffr/core/workspace-export";
import { exportResponse, NO_STORE } from "@/lib/export-response";
import { refuseOtherSites } from "@/lib/own-origins";

/** The most a request body may hold: the selection at its longest, the form field around it and a little room. */
const BODY_MAX = SELECTION_MAX_TEXT + 1024;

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
  return exportResponse(req, actor, "/settings/export", selection);
}
