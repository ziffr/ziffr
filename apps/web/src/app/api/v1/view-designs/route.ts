// /api/v1/view-designs (spec 0142; GLOSSARY: View Design). GET: the Workspace's View Designs (scope dashboards:read).
// POST: change the one with the file's name in place, or add it (scope workspace:write; Owners and Admins).
import { listViewDesignsWithKey, saveViewDesignWithKey } from "@ziffr/core/api-appearance";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { ApiViewDesignList, PutViewDesign, Written } from "../schemas";

/** Lists them. */
export const GET = keyRoute("dashboards:read", async (actor) => json(ApiViewDesignList.parse({ view_designs: await listViewDesignsWithKey(actor) })));

/** Writes one, matched by name. */
export const POST = keyRoute("workspace:write", async (actor, req) => json(Written.parse(await saveViewDesignWithKey(actor, PutViewDesign.parse(await jsonBody(req)).file))));
