// GET /api/v1/hierarchies/{hierarchyId} (spec 0142; GLOSSARY: Hierarchy): the whole definition, for an Owner's or Admin's
// key with metrics:read. A paid feature: the reading is in ee/.
import { readHierarchyDefinitionWithKey } from "@ziffr/ee-hierarchies";
import { json, wordedRoute } from "@/lib/api";
import { HierarchyDefinition } from "../../schemas";

/** Reads one definition. */
export const GET = wordedRoute<{ params: Promise<{ hierarchyId: string }> }>("metrics:read", async (actor, _req, ctx) => json(HierarchyDefinition.parse(await readHierarchyDefinitionWithKey(actor, (await ctx.params).hierarchyId))));
