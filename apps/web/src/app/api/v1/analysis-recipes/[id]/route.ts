// /api/v1/analysis-recipes/{id} (ticket #3809; GLOSSARY: Analysis Recipe). DELETE: remove one (scope analyses:write; a
// program's own key only, Owners and Admins).
import { deleteRecipeWithKey } from "@ziffr/core/api-saved-analyses";
import { sensitiveRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { idParam, Removed } from "../../schemas";

/** Removes one. */
export const DELETE = sensitiveRoute("analyses:write", async (actor, req, ctx: { params: Promise<{ id: string }> }) => {
  const id = idParam.parse((await ctx.params).id);
  return build(actor, req, "change", "delete_analysis_recipe", { id }, async () => {
    await deleteRecipeWithKey(actor, id);
    return { status: 200, body: Removed.parse({ id, removed: true }) };
  });
});
