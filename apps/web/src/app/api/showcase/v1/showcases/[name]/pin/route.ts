// POST /api/showcase/v1/showcases/{name}/pin (spec 0102 decisions 16 and 22): pins a Version, so its file is kept past the newest ten
// (at most three pins), and holds the Showcase. Body `{"version": 12}`. 200 with `{held, pinned, job}`.
import { pinShowcaseVersion } from "@ziffr/core/showcase-hold";
import { readJsonObject, showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Pins a Version, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, req, ctx) => {
  const read = await readJsonObject(req, 1024, "1 KB");
  if ("response" in read) return read.response;
  const { version, ...stray } = read.body;
  if (Object.keys(stray).length > 0) return showcaseError(400, "bad_body", "The request may hold only version.");
  return showcaseJson(await pinShowcaseVersion(actor, (await ctx.params).name, version));
});
