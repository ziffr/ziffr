// POST /my-data/owned/download (issue #2946; GLOSSARY: Personal Data Download): what the signed-in person owns in one Workspace
// that is going to be deleted, as one JSON file or one CSV per Metric. Whose data is decided by the session alone; the core
// checks the sign-in age, records and rate-limits it. Never cached, never stored.
import { Forbidden, Refused } from "@ziffr/core/actor";
import { DataDownloadLimit, DataSignInTooOld } from "@ziffr/core/personal-data";
import { downloadOwnedInWorkspace } from "@ziffr/core/owned-data-download";
import { isDemo, personFor, sessionUser } from "@/lib/auth";
import { refuseOtherSites } from "@/lib/own-origins";
import { sessionStartedAt } from "@/lib/session-start";
import { SITE_URL } from "@/lib/sign-in";

const NO_STORE = { "cache-control": "no-store, private" };
const TEXT = { ...NO_STORE, "content-type": "text/plain; charset=utf-8" };
const notFound = () => new Response("Not found", { status: 404, headers: NO_STORE });

/** Sends the file. The demo and anyone not signed in get 404; an old sign-in is sent back to the page. */
export async function POST(req: Request) {
  const refused = refuseOtherSites(req, NO_STORE);
  if (refused) return refused;
  if (await isDemo()) return notFound();
  const user = await sessionUser();
  if (!user) return notFound();
  const form = await req.formData().catch(() => null);
  try {
    const file = await downloadOwnedInWorkspace({ personId: await personFor(user) }, { workspaceId: form?.get("workspace"), metricId: form?.get("metric") ?? undefined }, { sessionStartedAt: await sessionStartedAt() });
    return new Response(file.body, { headers: { "content-type": file.contentType, "content-disposition": `attachment; filename="${file.filename.replace(/[^\w.-]/g, "_")}"`, ...NO_STORE, "x-content-type-options": "nosniff" } });
  } catch (e) {
    if (e instanceof DataSignInTooOld) return Response.redirect(`${SITE_URL}/my-data/owned`, 303);
    if (e instanceof DataDownloadLimit) return new Response(e.message, { status: 429, headers: { ...TEXT, "retry-after": "3600" } });
    if (e instanceof Forbidden) return notFound();
    if (e instanceof Refused) return new Response(e.message, { status: 413, headers: TEXT });
    return new Response("Ziffr could not make your file. Try again.", { status: 500, headers: TEXT });
  }
}
