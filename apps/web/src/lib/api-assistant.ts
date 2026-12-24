// The words of a refusal for the endpoints of a spoken yes (spec 0134; GLOSSARY: Assistant Proposal): what the person can act on is
// answered as it is; what the creator may not see stays "Not found".
import { Forbidden, Refused } from "@ziffr/core/actor";
import { apiError, errorBody, json } from "@/lib/api";

/** Answers the core's refusals in their words: 403 for a permission that is missing, 422 for anything else refused. */
export async function refusals(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof Refused) { const { status, body } = errorBody("unprocessable", e.message); return json(body, status); }
    if (e instanceof Forbidden && !["Forbidden", "That was not found."].includes(e.message)) return apiError("forbidden", e.message);
    // Exactly Error: the core's own words for what a person can act on.
    if (e instanceof Error && Object.getPrototypeOf(e) === Error.prototype && e.message) { const { status, body } = errorBody("unprocessable", e.message); return json(body, status); }
    throw e;
  }
}
