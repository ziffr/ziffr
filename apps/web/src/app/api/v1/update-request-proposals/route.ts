// POST /api/v1/update-request-proposals (spec 0149; GLOSSARY: Update Request): what getting today's numbers would do, and
// the page where the person sends it. There is deliberately no route here that sends.
import { Forbidden } from "@ziffr/core/actor";
import { proposeUpdateRequestWithKey } from "@ziffr/core/api-update-requests";
import { apiError, json, jsonBody, keyRoute } from "@/lib/api";
import { SITE_URL } from "@/lib/sign-in";
import { ApiUpdateRequestProposal, CreateUpdateRequestProposal } from "../schemas";

/** 200 with the preview and the page; 404 for what the creator may not ask for (the same whether it exists or not). */
export const POST = keyRoute("actions:ask", async (actor, req) => {
  const input = CreateUpdateRequestProposal.parse(await jsonBody(req, 2_000));
  try {
    const { path, ...plan } = await proposeUpdateRequestWithKey(actor, input.metric !== undefined ? { slug: input.metric } : { dashboardId: input.dashboard! }, input.freshDays);
    return json(ApiUpdateRequestProposal.parse({ ...plan, url: `${SITE_URL}${path}` }));
  } catch (e) {
    if (e instanceof Forbidden) return e.message.startsWith("This key") ? apiError("forbidden", e.message) : apiError("not_found", "Not found.");
    throw e;
  }
});
