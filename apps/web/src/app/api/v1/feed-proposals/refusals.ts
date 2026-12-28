// The words a Feed Proposal endpoint (spec 0142; GLOSSARY: Feed Proposal) answers a refusal with.
import { Forbidden, Refused } from "@ziffr/core/actor";
import { apiError } from "@/lib/api";

/** Runs a Feed Proposal call: a refusal is said in the core's words; what may not be seen stays 404. */
export async function inWords(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Forbidden) return e.message === "Forbidden" || e.message === "That was not found." ? apiError("not_found", "Not found.") : apiError("forbidden", e.message);
    if (e instanceof Refused) return apiError("unprocessable", e.message);
    throw e;
  }
}
