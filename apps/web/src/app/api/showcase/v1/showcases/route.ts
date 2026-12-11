// /api/showcase/v1/showcases (spec 0101 decision 13; GLOSSARY: Showcase Partner).
// GET: the Partner's own Showcases and its quota; a key limited to one Showcase sees that one only; another Partner's are never there.
// POST: makes the record of a new, empty Showcase (the spec's table has no create route, so this is the smaller of the two ways: a
// plain POST with the name, and `PUT` keeps meaning "store the file of a Showcase that is there"). The core checks the name, the
// Partner's quota of Showcases and that the key is not limited to one Showcase; the Partner comes from the key, never the body.
import { listShowcasesWithQuota } from "@ziffr/core/showcase-api";
import { createShowcase } from "@ziffr/core/showcase-service";
import { Refused } from "@ziffr/core/actor";
import { showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";
import { readLimited } from "@/lib/limited-body";

/** The Showcases, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute("showcase:read", async (actor) => showcaseJson(await listShowcasesWithQuota(actor)));

/** Makes a Showcase from `{ "name": "..." }`, with a Showcase Key that holds showcase:build; answers 201 with its record. */
export const POST = showcaseRoute("showcase:build", async (actor, req) => {
  const text = await readLimited(req, 1024);
  if (text === null) return showcaseError(400, "body_too_big", "The request is too large.");
  let name: unknown;
  try {
    name = (JSON.parse(text) as { name?: unknown } | null)?.name;
  } catch {
    name = undefined;
  }
  if (typeof name !== "string") return showcaseError(400, "bad_request", 'Send JSON like {"name": "my-showcase"}.');
  try {
    return showcaseJson({ showcase: await createShowcase(actor, name) }, 201);
  } catch (e) {
    // The core's own plain sentences: a name that is not well formed is 400, one that is taken is 409; the rest (quota, key) stay 403.
    const words = e instanceof Error ? e.message : "";
    if (e instanceof Refused && /lower-case/.test(words)) return showcaseError(400, "bad_name", words);
    if (e instanceof Refused && /name taken\?|already/.test(words)) return showcaseError(409, "conflict", words);
    throw e;
  }
});
