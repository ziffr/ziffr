// POST /api/showcase/v1/showcases/{name}/apply (spec 0101 decisions 19-21, spec 0102 decision 21): queues the build from the stored file.
// 202 with the job; 409 while another job of this Showcase is not finished, and 409 when the body's `expectLive` (the number of the
// Version the caller saw live, or null for none) is not the live Version: nothing is queued then. The body is optional JSON
// `{"expectLive": 14, "source": {"kind":"git","repository":"owner/name","commit":"9f3c2ab","ref":"main"}}`; a source sent with a key is
// only ever `stated`. With `?dryRun=1` the call changes nothing and answers what an apply would do: the body is then the bundle to look
// at (none: the stored file), and the same two facts come as headers `x-showcase-expect-live` (a number or `none`) and `x-showcase-source`
// (the JSON). A dry run needs only the read scope and counts as a read.
import { dryRunShowcase } from "@ziffr/core/showcase-dry-run";
import { readApplyAsk } from "@ziffr/core/showcase-apply-guard";
import { SHOWCASE_BODY_BYTES } from "@ziffr/core/showcase-api";
import { queueShowcaseJob } from "@ziffr/core/showcase-upload";
import { askFromHeaders, readBytesLimited, showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

type Ctx = { params: Promise<{ name: string }> };

const apply = showcaseRoute<Ctx>("showcase:build", async (actor, req, ctx) => {
  const bytes = await readBytesLimited(req, 4096);
  if (!bytes) return showcaseError(400, "body_too_big", "The request is larger than 4 KB.");
  let parsed: unknown;
  if (bytes.length > 0) {
    try { parsed = JSON.parse(new TextDecoder().decode(bytes)); } catch { return showcaseError(400, "bad_json", "The request is not JSON."); }
    if (parsed === null) return showcaseError(400, "bad_json", "The request is an object.");
  }
  const ask = readApplyAsk(parsed);
  if (!ask.ok) return showcaseError(400, "bad_body", ask.message);
  return showcaseJson({ job: await queueShowcaseJob(actor, (await ctx.params).name, "apply", ask.ask) }, 202);
});

const dryRun = showcaseRoute<Ctx>("showcase:read", async (actor, req, ctx) => {
  const ask = askFromHeaders(req);
  if (!ask.ok) return showcaseError(400, "bad_body", ask.message);
  const body = await readBytesLimited(req, SHOWCASE_BODY_BYTES);
  if (!body) return showcaseError(400, "body_too_big", "The bundle is larger than 5 MB.");
  const sent = body.length > 0 ? { bytes: body, contentType: req.headers.get("content-type") ?? undefined, claimedDigest: req.headers.get("x-showcase-digest") } : null;
  const result = await dryRunShowcase(actor, (await ctx.params).name, sent, ask.ask);
  return result.ok ? showcaseJson(result) : showcaseJson(result.check, 422);
});

/** Queues an apply (key with showcase:build), or with `?dryRun=1` tells what it would do (key with showcase:read; sending a file takes showcase:build too). */
export const POST = (req: Request, ctx: Ctx): Promise<Response> => (new URL(req.url).searchParams.get("dryRun") === "1" ? dryRun(req, ctx) : apply(req, ctx));
