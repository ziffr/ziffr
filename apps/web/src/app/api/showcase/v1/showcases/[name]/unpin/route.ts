// POST /api/showcase/v1/showcases/{name}/unpin (spec 0102 decision 22): takes the pin of one Version (body `{"version": 12}`) or of all (no
// body) away. When no pin is left the hold ends and the newest held Version, if one waits, is applied: 200 with `{held, pinned, job}`.
import { unpinShowcaseVersion } from "@ziffr/core/showcase-hold";
import { readBytesLimited } from "@/lib/limited-body";
import { readJsonObject, showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Ends a pin, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, req, ctx) => {
  const name = (await ctx.params).name;
  const peek = req.clone();
  const bytes = await readBytesLimited(peek, 1024);
  if (!bytes) return showcaseError(400, "body_too_big", "The request is larger than 1 KB.");
  if (bytes.length === 0) return showcaseJson(await unpinShowcaseVersion(actor, name));
  const read = await readJsonObject(req, 1024, "1 KB");
  if ("response" in read) return read.response;
  const { version, ...stray } = read.body;
  if (Object.keys(stray).length > 0) return showcaseError(400, "bad_body", "The request may hold only version.");
  return showcaseJson(await unpinShowcaseVersion(actor, name, version));
});
