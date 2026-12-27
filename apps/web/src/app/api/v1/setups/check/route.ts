// /api/v1/setups/check (spec 0135; GLOSSARY: Set-up File, Access Key). POST: checks a Set-up File against the key's
// Workspace and answers what is wrong in it, what a set-up would make and what only a person can do. It changes nothing;
// the file goes in the body, so that names and addresses are in no address and no log of addresses. Only for a key of an
// Owner or Admin with "metrics:read" (packages/core/src/setup-check.ts).
import { Forbidden } from "@ziffr/core/actor";
import { checkSetup } from "@ziffr/core/setup-check";
import { apiError, json, jsonBody, keyRoute } from "@/lib/api";
import { CheckSetup, SetupCheckAnswer } from "../../schemas";

/** The most a request may carry: a Set-up File of 1 MiB and its wrapping. */
const MAX_SETUP_BODY = 1_300_000;

/** Answers the check; 403 for a key whose creator is no Owner or Admin, or in the demo. */
export const POST = keyRoute("metrics:read", async (actor, req) => {
  const { file } = CheckSetup.parse(await jsonBody(req, MAX_SETUP_BODY));
  try {
    return json(SetupCheckAnswer.parse(await checkSetup(actor, file)));
  } catch (e) {
    if (e instanceof Forbidden && e.message !== "Forbidden") return apiError("forbidden", e.message);
    throw e;
  }
});
