// GET /api/showcase/v1/showcases/{name}/versions/{seq}/bundle (spec 0102 decision 35): the file of one Version, as it was uploaded.
// It holds the consultant's own names, so only the Partner's own Builders and keys that hold showcase:read for it may read it, and
// nobody at the Installation as such. The answer is the file's bytes, never cached, never run or shown by a browser.
import { getShowcaseVersionBundle } from "@ziffr/core/showcase-versions";
import { showcaseRoute } from "@/lib/showcase-api";

/** The stored file of a Version, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute<{ params: Promise<{ name: string; seq: string }> }>("showcase:read", async (actor, _req, ctx) => {
  const { name, seq } = await ctx.params;
  const file = await getShowcaseVersionBundle(actor, name, seq);
  return new Response(file.bytes as unknown as BodyInit, { status: 200, headers: { "content-type": file.contentType, "cache-control": "no-store", "x-content-type-options": "nosniff", "content-disposition": 'attachment; filename="showcase-version"', "x-showcase-digest": `sha256:${file.digest}` } });
});
