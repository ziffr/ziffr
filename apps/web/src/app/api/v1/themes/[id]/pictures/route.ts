// /api/v1/themes/{id}/pictures (spec 0142; GLOSSARY: Theme): the logo and background picture a Theme file does not hold.
// GET reads them (scope dashboards:read). POST sets or removes them (scope workspace:write; Owners and Admins, a
// program's key only), within the key's daily limit of changes.
import { getThemePicturesWithKey, saveThemePicturesWithKey } from "@ziffr/core/api-appearance";
import { apiError, json, jsonBody, wordedRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { calledFromMcp } from "@/lib/mcp-context";
import { ApiThemePictures, PostThemePictures } from "../../../schemas";
import { pathId, type IdCtx } from "../../../path-id";

/** Room for the largest background and logo the core takes, as data URLs. */
const MAX_PICTURES_BODY = 3_600_000;

/** Reads them. */
export const GET = wordedRoute("dashboards:read", async (actor, _req, ctx: IdCtx) => {
  const found = await getThemePicturesWithKey(actor, await pathId(ctx));
  return found ? json(ApiThemePictures.parse(found)) : apiError("not_found", "Not found.");
});

/** Sets or removes them. */
export const POST = wordedRoute("workspace:write", async (actor, req, ctx: IdCtx) => {
  const id = await pathId(ctx);
  const input = PostThemePictures.parse(await jsonBody(req, MAX_PICTURES_BODY));
  return build(actor, req, "change", "save_theme_pictures", { id, ...input }, async () => ({ status: 200, body: ApiThemePictures.parse(await saveThemePicturesWithKey(actor, id, input, { assistant: calledFromMcp() })) }));
});
