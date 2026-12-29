// GET /api/v1/templates/files/{id} (spec 0142; GLOSSARY: Dashboard, Widget and Deck Template): one of the team's Templates as its template file
// (scope dashboards:read). A file holds no ids and names no Metric and no person. A Guest's key is refused.
import { getTemplateFileWithKey } from "@ziffr/core/api-templates";
import { apiError, json, wordedRoute } from "@/lib/api";
import { ApiTemplateFile } from "../../../schemas";
import { pathId, type IdCtx } from "../../../path-id";

/** Reads one as its file. */
export const GET = wordedRoute("dashboards:read", async (actor, _req, ctx: IdCtx) => {
  const found = await getTemplateFileWithKey(actor, "dashboards", await pathId(ctx));
  return found ? json(ApiTemplateFile.parse(found)) : apiError("not_found", "Not found.");
});
