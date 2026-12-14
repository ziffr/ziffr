// POST /api/showcase/v1/showcases/{name}/rollback (spec 0102 decision 18): applies the stored file of an older Version again, as a new
// Version. Body `{"version": 12}` and optionally `"expectLive": 14` (as for an apply). 202 with the job; 403 in plain words when that
// Version's file is no longer kept or this server's format no longer accepts it (nothing is changed); 409 while another job runs.
import { rollbackShowcase } from "@ziffr/core/showcase-hold";
import { readJsonObject, showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Queues a rollback, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, req, ctx) => {
  const read = await readJsonObject(req, 1024, "1 KB");
  if ("response" in read) return read.response;
  const { version, expectLive, ...stray } = read.body;
  if (Object.keys(stray).length > 0) return showcaseError(400, "bad_body", "The request may hold only version and expectLive.");
  if (expectLive !== undefined && expectLive !== null && !(typeof expectLive === "number" && Number.isInteger(expectLive) && expectLive >= 1 && expectLive <= 1_000_000_000)) {
    return showcaseError(400, "bad_body", "expectLive is the number of the Version you saw live, or null when none was.");
  }
  return showcaseJson({ job: await rollbackShowcase(actor, (await ctx.params).name, version, expectLive as number | null | undefined) }, 202);
});
