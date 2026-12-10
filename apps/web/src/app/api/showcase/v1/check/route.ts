// POST /api/showcase/v1/check (spec 0101 decisions 13, 15 and 16; GLOSSARY: Showcase File): a bundle (a zip or JSON, at most 5 MB)
// is read without trust and stored nowhere. Every mistake comes back at once, each with its path, sentence, allowed values and
// fix: 422 when there is one, 200 when there is none.
import { checkShowcaseBundle, SHOWCASE_BODY_BYTES } from "@ziffr/core/showcase-api";
import { readBytesLimited, showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** The check of the bundle in the body, with a Showcase Key that holds showcase:read. */
export const POST = showcaseRoute("showcase:read", async (actor, req) => {
  const body = await readBytesLimited(req, SHOWCASE_BODY_BYTES);
  if (!body) return showcaseError(400, "body_too_big", "The bundle is larger than 5 MB.");
  const result = await checkShowcaseBundle(actor, body, req.headers.get("content-type") ?? undefined);
  return showcaseJson(result, result.ok ? 200 : 422);
});
