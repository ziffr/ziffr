// GET /api/v1/hierarchies (spec 0131; GLOSSARY: Hierarchy, Hierarchy Item, Item Access): the Hierarchies the key's creator
// may open, each with the items where their view starts. Scope metrics:read. A paid feature: the reading is in ee/.
// POST: make one from a tree file, after its preview (spec 0142; scope workspace:write; Owners and Admins).
import { createHierarchyWithKey, readHierarchiesWithKey } from "@ziffr/ee-hierarchies";
import { json, jsonBody, keyRoute, wordedRoute } from "@/lib/api";
import { HierarchyList, PostHierarchy, WrittenHierarchy } from "../schemas";

/** Lists the Hierarchies the key's creator may open. */
export const GET = keyRoute("metrics:read", async (actor) => json(HierarchyList.parse({ items: await readHierarchiesWithKey(actor) })));

/** The tree file may be 256 KB, which as a JSON string (quotes and line ends escaped) is up to about twice that. */
const MAX_BODY = 600 * 1024;

/** Previews a tree file, or makes what was previewed. */
export const POST = wordedRoute("workspace:write", async (actor, req) => json(WrittenHierarchy.parse(await createHierarchyWithKey(actor, PostHierarchy.parse(await jsonBody(req, MAX_BODY))))));
