// GET /api/v1/hierarchies (spec 0131; GLOSSARY: Hierarchy, Hierarchy Item, Item Access): the Hierarchies the key's creator
// may open, each with the items where their view starts. Scope metrics:read. A paid feature: the reading is in ee/.
import { readHierarchiesWithKey } from "@ziffr/ee-hierarchies";
import { json, keyRoute } from "@/lib/api";
import { HierarchyList } from "../schemas";

/** Lists the Hierarchies the key's creator may open. */
export const GET = keyRoute("metrics:read", async (actor) => json(HierarchyList.parse({ items: await readHierarchiesWithKey(actor) })));
