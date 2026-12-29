// /api/v1/saved-analyses (ticket #3809; GLOSSARY: Analysis, Widget). GET: the key's creator's own saved analyses (scope
// metrics:read). POST: save one (scope analyses:write).
import { listSavedAnalysesWithKey, saveAnalysisWithKey } from "@ziffr/core/api-saved-analyses";
import { json, jsonBody, keyRoute, wordedRoute } from "@/lib/api";
import { build } from "@/lib/api-build";
import { ApiSavedAnalysisList, SaveAnalysis, Written } from "../schemas";

/** Lists them. */
export const GET = keyRoute("metrics:read", async (actor) => json(ApiSavedAnalysisList.parse({ saved_analyses: await listSavedAnalysesWithKey(actor) })));

/** Saves one. */
export const POST = wordedRoute("analyses:write", async (actor, req) => {
  const input = SaveAnalysis.parse(await jsonBody(req));
  return build(actor, req, "create", "save_analysis", input, async () => ({ status: 201, body: Written.parse({ ...(await saveAnalysisWithKey(actor, input)), created: true }) }));
});
