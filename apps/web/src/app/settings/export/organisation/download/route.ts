// POST /settings/export/organisation/download (spec 0111, ticket 5; GLOSSARY: Organisation Export): the Organisation of the
// current Workspace as one tar archive (a Workspace Export for each Workspace, then manifest.json), for an Organisation Admin
// who is also Owner of every Workspace in it, signed in within the last 10 minutes. The core checks all of it; this only
// streams, never cached and never stored, and ends the response with an error, not a short archive, when the core fails.
// The Organisation is the one of the current Workspace, never an id from the browser.
import { currentActor } from "@/lib/viewer";
import { Forbidden } from "@ziffr/core/actor";
import { exportOrganisation, OrganisationExportRefused } from "@ziffr/core/organisation-export";
import { organisationOfWorkspace } from "@ziffr/core/organisations";
import { SignInTooOld, WorkspaceExportBusy, WorkspaceExportLimit, WorkspaceExportProblem } from "@ziffr/core/workspace-export";
import { SITE_URL } from "@/lib/sign-in";
import { refuseOtherSites } from "@/lib/own-origins";
import { sessionStartedAt } from "@/lib/session-start";

const NO_STORE = { "cache-control": "no-store, private" };
const TEXT = { "content-type": "text/plain; charset=utf-8" };

/** Streams the archive. Anyone who may not gets 404 (a person who is Admin but not Owner everywhere gets the Workspaces named); an old sign-in is sent back to the page. */
export async function POST(req: Request) {
  const refused = refuseOtherSites(req, NO_STORE);
  if (refused) return refused;
  let file: Awaited<ReturnType<typeof exportOrganisation>>;
  try {
    let actor;
    try {
      actor = await currentActor();
    } catch {
      return new Response("Not found", { status: 404, headers: NO_STORE });
    }
    const org = await organisationOfWorkspace(actor);
    file = await exportOrganisation(actor, org.id, { sessionStartedAt: await sessionStartedAt(), signal: req.signal });
  } catch (e) {
    if (e instanceof SignInTooOld) return Response.redirect(`${SITE_URL}/settings/export`, 303);
    // Only an Organisation Admin is told which Workspaces lack an Owner; the core refuses everyone else with a plain Forbidden first.
    if (e instanceof OrganisationExportRefused) return new Response(e.message, { status: 403, headers: { ...NO_STORE, ...TEXT } });
    if (e instanceof Forbidden) return new Response("Not found", { status: 404, headers: NO_STORE });
    if (e instanceof WorkspaceExportLimit) return new Response(e.message, { status: 429, headers: { ...NO_STORE, "retry-after": "3600", ...TEXT } });
    throw e;
  }
  const bytes = file.stream[Symbol.asyncIterator]();
  // The first Workspace's file is made before the first byte: a busy server or a Workspace over the limit gets a plain answer.
  let first: IteratorResult<Uint8Array>;
  try {
    first = await bytes.next();
  } catch (e) {
    await bytes.return?.(undefined).catch(() => {});
    if (e instanceof WorkspaceExportBusy) return new Response(e.message, { status: 429, headers: { ...NO_STORE, ...TEXT, "retry-after": "300" } });
    if (e instanceof WorkspaceExportProblem) return new Response(e.message, { status: 413, headers: { ...NO_STORE, ...TEXT } });
    if (e instanceof WorkspaceExportLimit) return new Response(e.message, { status: 429, headers: { ...NO_STORE, "retry-after": "3600", ...TEXT } });
    throw e;
  }
  let primed: IteratorResult<Uint8Array> | undefined = first;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = primed ?? (await bytes.next());
      primed = undefined;
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() { await bytes.return?.(undefined); },
  });
  return new Response(body, { headers: { "content-type": "application/x-tar", "content-disposition": `attachment; filename="${file.filename}"`, ...NO_STORE, "x-content-type-options": "nosniff" } });
}
