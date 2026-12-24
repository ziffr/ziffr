// POST /api/v1/promotions/preview (spec 0136; GLOSSARY: Promotion): what would change in another Workspace of the same
// connection, and the page where the person confirms. It changes nothing and stores nothing; no key applies or undoes.
import { previewPromotionWithKey } from "@ziffr/ee-promotion";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { apiError, errorBody, json, jsonBody, keyRoute } from "@/lib/api";
import { PromotionPreviewResult, PreviewPromotion } from "../../schemas";

/** Previews a Promotion. 422 with the words when it cannot be compared, 403 when the key or its person may not. */
export const POST = keyRoute("promotions:propose", async (actor, req) => {
  const input = PreviewPromotion.parse(await jsonBody(req));
  try {
    const preview = await previewPromotionWithKey(actor, input);
    const url = new URL("/settings/promotions", req.url);
    url.searchParams.set("to", preview.target.id);
    // The page ticks one part from its address; with several, the person ticks them there.
    if (input.parts?.length === 1) {
      url.searchParams.set("kind", input.parts[0].kind);
      url.searchParams.set("part", input.parts[0].id);
    }
    return json(PromotionPreviewResult.parse({ ...preview, url: url.toString() }));
  } catch (e) {
    if (e instanceof Refused) { const { status, body } = errorBody("unprocessable", e.message); return json(body, status); }
    if (e instanceof Forbidden && e.message !== "Forbidden") return apiError("forbidden", e.message);
    throw e;
  }
});
