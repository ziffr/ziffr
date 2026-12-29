// POST /closed/download (GLOSSARY: Closed Workspace; spec 0084 decision 4): what an Owner or Admin may still take out of a
// closed Workspace. `kind=export` is the Workspace Export (Owner only, after a recent sign-in), `kind=values` the values
// as CSV (the Metrics that person sees). The core checks membership, role and that the Workspace is closed.
import { Forbidden } from "@ziffr/core/actor";
import { closedWorkspaceActor } from "@ziffr/core/workspace-closed-download";
import { workspaceValuesCsv } from "@ziffr/core/unused-workspaces";
import { BodyTooLarge, readCappedBody } from "@/lib/capped-body";
import { csvFile } from "@/lib/csv-file";
import { exportResponse, NO_STORE } from "@/lib/export-response";
import { refuseOtherSites } from "@/lib/own-origins";
import { viewerId } from "@/lib/viewer";

/** The file, or 404 for anyone who may not have it. */
export async function POST(req: Request) {
  const refused = refuseOtherSites(req, NO_STORE);
  if (refused) return refused;
  const notFound = () => new Response("Not found", { status: 404, headers: NO_STORE });
  // Who asks is settled before the body is read.
  let personId: string;
  try {
    personId = await viewerId();
  } catch {
    return notFound();
  }
  try {
    const form = new URLSearchParams(new TextDecoder().decode(await readCappedBody(req, 1024)));
    const actor = await closedWorkspaceActor(personId, form.get("workspace"));
    if (form.get("kind") === "export") return await exportResponse(req, actor, "/closed");
    return new Response(csvFile(await workspaceValuesCsv(actor)), { headers: { ...NO_STORE, "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="ziffr-values.csv"', "x-content-type-options": "nosniff" } });
  } catch (e) {
    if (e instanceof Forbidden) return notFound();
    if (e instanceof BodyTooLarge) return new Response(e.message, { status: 413, headers: NO_STORE });
    throw e;
  }
}
