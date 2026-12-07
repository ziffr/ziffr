// POST /my-data/download (GLOSSARY: Personal Data Download): the signed-in person's own data as one JSON file. Whose data
// is decided by the session alone: the request names nobody. The core checks who asks and when they signed in, records
// and rate-limits it; the file is never cached and never stored.
import { Forbidden } from "@ziffr/core/actor";
import { DataDownloadLimit, DataSignInTooOld, downloadMyData } from "@ziffr/core/personal-data";
import { isDemo, personFor, sessionUser } from "@/lib/auth";
import { ownOrigins } from "@/lib/own-origins";
import { sessionStartedAt } from "@/lib/session-start";
import { SITE_URL } from "@/lib/sign-in";

const NO_STORE = { "cache-control": "no-store, private" };
const TEXT = { ...NO_STORE, "content-type": "text/plain; charset=utf-8" };
const notFound = () => new Response("Not found", { status: 404, headers: NO_STORE });

/** Sends the file. The demo and anyone not signed in get 404; an old sign-in is sent back to the page. */
export async function POST(req: Request) {
  // Only from this site's own page: a page of another site, or of a sibling subdomain, cannot start a download.
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  if ((origin !== null && !ownOrigins(new URL(req.url).origin).has(origin)) || (site && site !== "same-origin")) return new Response("Not from this site.", { status: 403, headers: NO_STORE });
  if (await isDemo()) return notFound();
  const user = await sessionUser();
  if (!user) return notFound();
  try {
    const file = await downloadMyData({ personId: await personFor(user) }, { sessionStartedAt: await sessionStartedAt() });
    return new Response(file.json, {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${file.filename}"`,
        ...NO_STORE,
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof DataSignInTooOld) return Response.redirect(`${SITE_URL}/my-data`, 303);
    if (e instanceof DataDownloadLimit) return new Response(e.message, { status: 429, headers: { ...TEXT, "retry-after": "3600" } });
    if (e instanceof Forbidden) return notFound();
    return new Response("Ziffr could not make your file. Try again.", { status: 500, headers: TEXT });
  }
}
