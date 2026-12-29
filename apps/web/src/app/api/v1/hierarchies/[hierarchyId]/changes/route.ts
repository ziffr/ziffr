// POST /api/v1/hierarchies/{hierarchyId}/changes (spec 0142; GLOSSARY: Hierarchy, Hierarchy Number): one change to a
// Hierarchy's items or numbers, for an Owner's or Admin's key with workspace:write. A paid feature: the writing is in ee/.
import { changeHierarchyWithKey } from "@ziffr/ee-hierarchies";
import { json, jsonBody, wordedRoute } from "@/lib/api";
import { calledFromMcp } from "@/lib/mcp-context";
import { ChangedHierarchy, PostHierarchyChange } from "../../../schemas";

/** Makes the change. */
export const POST = wordedRoute<{ params: Promise<{ hierarchyId: string }> }>("workspace:write", async (actor, req, ctx) => json(ChangedHierarchy.parse(await changeHierarchyWithKey(actor, (await ctx.params).hierarchyId, PostHierarchyChange.parse(await jsonBody(req)), { assistant: calledFromMcp() }))));
