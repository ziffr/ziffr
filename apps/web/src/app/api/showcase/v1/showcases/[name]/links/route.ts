// POST /api/showcase/v1/showcases/{name}/links (spec 0101 ticket 10, decision 35): a one-time sign-in link, valid ten minutes, for a made-up
// person of the Showcase File. Takes {person, workspace?}; answers {url}. The link is the answer and is kept only as a hash.
import { makePartnerLink } from "@ziffr/core/showcase-word-api";
import { readLimited } from "@/lib/limited-body";
import { showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** Makes the link, with a Showcase Key that holds showcase:build. */
export const POST = showcaseRoute<{ params: Promise<{ name: string }> }>("showcase:build", async (actor, req, ctx) => {
  const text = await readLimited(req, 2048);
  if (text === null) return showcaseError(400, "body_too_big", "The request is larger than 2 KB.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return showcaseError(400, "bad_json", "The request is not JSON.");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) return showcaseError(400, "bad_json", "The request is an object.");
  const b = body as Record<string, unknown>;
  return showcaseJson(await makePartnerLink(actor, (await ctx.params).name, { person: b.person, workspace: b.workspace }), 201);
});
