// /api/v1/saved-analyses/{id} (ticket #3809; GLOSSARY: Analysis, Widget). PATCH and DELETE: change or delete one of the key's
// creator's own saved analyses (scope analyses:write).
import { changeSavedAnalysisWithKey, deleteSavedAnalysisWithKey } from "@ziffr/core/api-saved-analyses";
import { json, jsonBody, wordedRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { ChangeAnalysis, DeckChanged, idParam, Removed } from "../../schemas";

type Ctx = { params: Promise<{ id: string }> };

/** Changes one. */
export const PATCH = wordedRoute("analyses:write", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  const input = ChangeAnalysis.parse(await jsonBody(req));
  return build(actor, req, "change", "change_saved_analysis", input, async () => ({ status: 200, body: DeckChanged.parse(await changeSavedAnalysisWithKey(actor, id, input)) }));
});

/** Deletes one. */
export const DELETE = wordedRoute("analyses:write", async (actor, req, ctx: Ctx) => {
  const id = idParam.parse((await ctx.params).id);
  return build(actor, req, "change", "delete_saved_analysis", { id }, async () => {
    await deleteSavedAnalysisWithKey(actor, id);
    return { status: 200, body: Removed.parse({ id, removed: true }) };
  });
});
