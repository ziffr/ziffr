// /api/v1/templates/files (spec 0142; GLOSSARY: Dashboard, Widget and Deck Template). GET: the team's Templates of this family (scope dashboards:read).
// POST: add one from its template file, or change the key creator's own of the same kind and name (scope dashboards:write), within the key's daily limit of changes.
import { listTemplateFilesWithKey, saveTemplateFileWithKey } from "@ziffr/core/api-templates";
import { json, jsonBody, keyRoute, wordedRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { ApiTemplateFileList, PutTemplateFile, TemplateFileWritten } from "../../schemas";

/** Lists them. */
export const GET = wordedRoute("dashboards:read", async (actor) => json(ApiTemplateFileList.parse({ items: await listTemplateFilesWithKey(actor, "dashboards") })));

/** Writes one from its file. */
export const POST = keyRoute("dashboards:write", async (actor, req) => {
  const input = PutTemplateFile.parse(await jsonBody(req));
  return build(actor, req, "change", "save_template_file", input, async () => ({ status: 200, body: TemplateFileWritten.parse(await saveTemplateFileWithKey(actor, "dashboards", input.file)) }));
});
