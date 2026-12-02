// POST /api/v1/tags/merge (spec 0038, spec 0082; GLOSSARY: Tag): merges one Tag into another for the whole Workspace as the
// key's creator, an Owner or Admin who sees both (scope tags:write, a program's key only). The core decides who may.
import { mergeTagsWithKey } from "@ziffr/core/api-tags";
import { Refused } from "@ziffr/core/actor";
import { apiError, json, jsonBody, sensitiveRoute } from "@/lib/api";
import { MergedTags, MergeTags } from "../../schemas";

/** Merges `from` into `into`. 200 with both names and the Metrics the creator saw on the first; 404 for a Tag they do not see; 422 for the same Tag twice. */
export const POST = sensitiveRoute("tags:write", async (actor, req) => {
  const body = MergeTags.parse(await jsonBody(req));
  try {
    return json(MergedTags.parse(await mergeTagsWithKey(actor, body.from, body.into)));
  } catch (e) {
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    throw e;
  }
});
