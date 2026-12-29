// /api/v1/analysis-recipes (ticket #3809; GLOSSARY: Analysis Recipe, View Design). GET: the Workspace's Recipes (scope
// dashboards:read). POST: add one, or for a program change the one with the file's name (scope analyses:write; Owners and Admins).
import { listRecipesWithKey, saveRecipeWithKey } from "@ziffr/core/api-saved-analyses";
import { json, jsonBody, wordedRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { calledFromMcp } from "@/lib/mcp-context";
import { ApiRecipeList, SaveRecipe, Written } from "../schemas";

/** Lists them. */
export const GET = wordedRoute("dashboards:read", async (actor) => json(ApiRecipeList.parse({ analysis_recipes: await listRecipesWithKey(actor) })));

/** Writes one, matched by name. */
export const POST = wordedRoute("analyses:write", async (actor, req) => {
  const input = SaveRecipe.parse(await jsonBody(req));
  return build(actor, req, "create", "save_analysis_recipe", input, async () => ({ status: 200, body: Written.parse(await saveRecipeWithKey(actor, input.file, { assistant: calledFromMcp() })) }));
});
