// POST /my-data/move (GLOSSARY: Person Move): the signed-in person's own settings as one small file. Whose settings is
// decided by the session alone: the request names nobody. The core checks who asks and when they signed in, rate-limits
// and audits it; the file holds no sign-in method, secret or address, is never cached and never stored.
import { Forbidden } from "@ziffr/core/actor";
import { DataDownloadLimit } from "@ziffr/core/personal-data";
import { PersonMoveSignInTooOld, exportPersonMove } from "@ziffr/core/person-move";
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
  try {
    const file = await exportPersonMove({ personId: await personFor(user) }, { sessionStartedAt: await sessionStartedAt() });
    return new Response(file.text, {
      headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${file.filename}"`, ...NO_STORE, "x-content-type-options": "nosniff" },
    });
  } catch (e) {
    if (e instanceof PersonMoveSignInTooOld) return Response.redirect(`${SITE_URL}/settings/profile`, 303);
    if (e instanceof DataDownloadLimit) return new Response(e.message, { status: 429, headers: { ...TEXT, "retry-after": "3600" } });
    if (e instanceof Forbidden) return notFound();
    return new Response("Ziffr could not make your file. Try again.", { status: 500, headers: TEXT });
  }
}
