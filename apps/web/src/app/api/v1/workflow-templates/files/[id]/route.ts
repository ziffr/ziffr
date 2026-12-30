// GET /api/v1/workflow-templates/files/{id} (spec 0142; GLOSSARY: Workflow Template): one of the team's Templates as its template file
// (scope metrics:read). A file holds no ids and names no Metric and no person. A Guest's key is refused.
// PATCH renames it or changes its description, DELETE deletes it (scope workflows:write): the key creator's own only, within the daily limit of changes.
import { deleteTemplateWithKey, getTemplateFileWithKey, renameTemplateWithKey } from "@ziffr/core/api-templates";
import { apiError, json, jsonBody, wordedRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { ApiTemplateFile, PatchTemplate, Removed, TemplateFileWritten } from "../../../schemas";
import { pathId, type IdCtx } from "../../../path-id";

/** Reads one as its file. */
export const GET = wordedRoute("metrics:read", async (actor, _req, ctx: IdCtx) => {
  const found = await getTemplateFileWithKey(actor, "workflows", await pathId(ctx));
  return found ? json(ApiTemplateFile.parse(found)) : apiError("not_found", "Not found.");
});

/** Renames one. */
export const PATCH = wordedRoute("workflows:write", async (actor, req, ctx: IdCtx) => {
  const id = await pathId(ctx);
  const input = PatchTemplate.parse(await jsonBody(req));
  return build(actor, req, "change", "rename_workflow_template", { id, ...input }, async () => ({ status: 200, body: TemplateFileWritten.parse(await renameTemplateWithKey(actor, "workflows", id, input)) }));
});

/** Deletes one. */
export const DELETE = wordedRoute("workflows:write", async (actor, req, ctx: IdCtx) => {
  const id = await pathId(ctx);
  return build(actor, req, "change", "delete_workflow_template", { id }, async () => {
    await deleteTemplateWithKey(actor, "workflows", id);
    return { status: 200, body: Removed.parse({ id, removed: true }) };
  });
});
