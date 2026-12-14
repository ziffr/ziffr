// POST /api/showcase/v1/explain (spec 0101 decisions 13, 15 and 16; GLOSSARY: Showcase File): a bundle that passes, read back in
// plain sentences with the to-do list of connections only a person can make; stored nowhere. A bundle with a mistake gets the
// same answer as `check` (422).
import { explainShowcaseBundle, SHOWCASE_BODY_BYTES } from "@ziffr/core/showcase-api";
import { readBytesLimited, showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** The reading of the bundle in the body, with a Showcase Key that holds showcase:read. */
export const POST = showcaseRoute("showcase:read", async (actor, req) => {
  const type = req.headers.get("content-type") ?? undefined;
  const body = await readBytesLimited(req, SHOWCASE_BODY_BYTES);
  if (!body) return showcaseError(400, "body_too_big", "The bundle is larger than 5 MB.");
  const reading = await explainShowcaseBundle(actor, body, type);
  return showcaseJson(reading, reading.ok ? 200 : 422);
});
