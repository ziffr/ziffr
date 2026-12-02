// POST /api/v1/tags/rename (spec 0038, spec 0082; GLOSSARY: Tag): renames a Tag for the whole Workspace as the key's
// creator, an Owner or Admin who sees it (scope tags:write, a program's key only). The core decides who may.
import { renameTagWithKey } from "@ziffr/core/api-tags";
import { Refused } from "@ziffr/core/actor";
import { apiError, json, jsonBody, sensitiveRoute } from "@/lib/api";
import { RenamedTag, RenameTag } from "../../schemas";

/** Renames one Tag. 200 with its name now; 403 for a role that may not; 404 for a Tag the creator does not see; 422 for words not allowed. */
export const POST = sensitiveRoute("tags:write", async (actor, req) => {
  const body = RenameTag.parse(await jsonBody(req));
  try {
    return json(RenamedTag.parse(await renameTagWithKey(actor, body.name, body.new_name)));
  } catch (e) {
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    throw e;
  }
});
