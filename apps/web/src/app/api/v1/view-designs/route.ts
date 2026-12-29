// /api/v1/view-designs (spec 0142; GLOSSARY: View Design). GET: the Workspace's View Designs (scope dashboards:read).
// POST: change the one with the file's name in place, or add it (scope workspace:write; Owners and Admins).
import { listViewDesignsWithKey, saveViewDesignWithKey } from "@ziffr/core/api-appearance";
import { json, jsonBody, wordedRoute } from "@/lib/api";
import { calledFromMcp } from "@/lib/mcp-context";
import { ApiViewDesignList, PutViewDesign, WrittenViewDesign } from "../schemas";

/** Lists them. */
export const GET = wordedRoute("dashboards:read", async (actor) => json(ApiViewDesignList.parse({ view_designs: await listViewDesignsWithKey(actor) })));

/** Writes one, matched by name. */
export const POST = wordedRoute("workspace:write", async (actor, req) => {
  const { file, replace } = PutViewDesign.parse(await jsonBody(req));
  return json(WrittenViewDesign.parse(await saveViewDesignWithKey(actor, file, { assistant: calledFromMcp(), replace })));
});
