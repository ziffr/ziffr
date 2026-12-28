// /api/v1/workflow-templates/files (spec 0142; GLOSSARY: Workflow Template). GET: the team's Templates of this family (scope metrics:read).
// POST: add one from its template file, or change the key creator's own of the same kind and name (scope workflows:write).
import { listTemplateFilesWithKey, saveTemplateFileWithKey } from "@ziffr/core/api-templates";
import { json, jsonBody, wordedRoute } from "@/lib/api";
import { ApiTemplateFileList, PutTemplateFile, TemplateFileWritten } from "../../schemas";

/** Lists them. */
export const GET = wordedRoute("metrics:read", async (actor) => json(ApiTemplateFileList.parse({ items: await listTemplateFilesWithKey(actor, "workflows") })));

/** Writes one from its file. */
export const POST = wordedRoute("workflows:write", async (actor, req) => json(TemplateFileWritten.parse(await saveTemplateFileWithKey(actor, "workflows", PutTemplateFile.parse(await jsonBody(req)).file))));
