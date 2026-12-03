// PATCH and DELETE /api/v1/feeds/{id} (ticket #1733; GLOSSARY: Feed): rename or delete a Feed, as in Settings. Scope
// feeds:write, only a program's own Access Key whose creator is an Owner or Admin. A Feed that is missing, deleted or of
// another Workspace is 404. Its Feed Keys are never made here.
import { deleteFeedWithKey, renameFeedWithKey } from "@ziffr/core/api-feeds";
import { json, jsonBody, sensitiveRoute } from "@/lib/api";
import { personIdParam, RemovedFeed, RenamedFeed, RenameFeed } from "../../schemas";

type Ctx = { params: Promise<{ id: string }> };

/** Renames a Feed; its values show the new name. */
export const PATCH = sensitiveRoute("feeds:write", async (actor, req, ctx: Ctx) => {
  const id = personIdParam.parse((await ctx.params).id);
  const { name } = RenameFeed.parse(await jsonBody(req));
  return json(RenamedFeed.parse(await renameFeedWithKey(actor, id, name)));
});

/** Deletes a Feed: its keys stop at once, its values stay. */
export const DELETE = sensitiveRoute("feeds:write", async (actor, _req, ctx: Ctx) => {
  const id = personIdParam.parse((await ctx.params).id);
  return json(RemovedFeed.parse(await deleteFeedWithKey(actor, id)));
});
