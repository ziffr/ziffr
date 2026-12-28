// /api/v1/themes (spec 0142; GLOSSARY: Theme). GET: the Workspace's Themes (scope dashboards:read).
// POST: change the one with the file's name in place, or add it (scope workspace:write; Owners and Admins).
import { listThemesWithKey, saveThemeWithKey } from "@ziffr/core/api-appearance";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { ApiThemeList, PutTheme, Written } from "../schemas";

/** Lists them. */
export const GET = keyRoute("dashboards:read", async (actor) => json(ApiThemeList.parse({ themes: await listThemesWithKey(actor) })));

/** Writes one, matched by name. */
export const POST = keyRoute("workspace:write", async (actor, req) => json(Written.parse(await saveThemeWithKey(actor, PutTheme.parse(await jsonBody(req)).file))));
