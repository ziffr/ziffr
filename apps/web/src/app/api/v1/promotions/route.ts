// GET /api/v1/promotions (spec 0136; GLOSSARY: Promotion): the Workspace's Promotion history and the Workspaces this
// connection can preview into. Scopes promotions:propose, metrics:read, dashboards:read, decks:read. Owners only. There
// is no route to apply or undo: a person does that in Ziffr. A paid feature: the reading is in ee/.
import { readPromotionsWithKey } from "@ziffr/ee-promotion";
import { Forbidden } from "@ziffr/core/actor";
import { apiError, json, keyRoute } from "@/lib/api";
import { PromotionList } from "../schemas";

/** Lists the Promotions into and from the key's Workspace. 403 with the words for a key that may not. */
export const GET = keyRoute("promotions:propose", async (actor, req) => {
  try {
    const { targets, items } = await readPromotionsWithKey(actor);
    return json(PromotionList.parse({ targets, items, url: new URL("/settings/promotions", req.url).toString() }));
  } catch (e) {
    if (e instanceof Forbidden && e.message !== "Forbidden") return apiError("forbidden", e.message);
    throw e;
  }
});
