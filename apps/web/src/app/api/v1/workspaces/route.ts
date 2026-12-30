// /api/v1/workspaces (spec 0134, ticket #3604; GLOSSARY: Workspace, Access Key). POST: a program's key makes a Workspace its creator
// owns, with a required Idempotency-Key and the rules an assistant has. The key does not reach the new Workspace.
import { Forbidden, Refused } from "@ziffr/core/actor";
import { once, type StoredAnswer } from "@ziffr/core/api-submissions";
import { createWorkspaceByProgram, WorkspacesRateLimited } from "@ziffr/core/assistant-workspace";
import { ApiError, errorBody, jsonBody, keyRoute } from "@/lib/api";
import { idempotencyKey, idempotentAnswer } from "@/lib/api-idempotency";
import { CreatedWorkspace, NewWorkspace } from "../schemas";

/** Creates a Workspace. 201; 403 without the permission; 422 where a rule or limit refuses; 429 past the hourly or daily rate; 409 for a reused Idempotency-Key. */
export const POST = keyRoute("workspaces:create", async (actor, req) => {
  const idem = idempotencyKey(req);
  if (idem === null) throw new ApiError("invalid_request", "Send an Idempotency-Key header, so that a repeated call cannot make a second Workspace.");
  const input = NewWorkspace.parse(await jsonBody(req));
  const answer = async (): Promise<StoredAnswer> => {
    try {
      return { status: 201, body: CreatedWorkspace.parse(await createWorkspaceByProgram(actor, input)) };
    } catch (e) {
      // Too many for now: keyRoute answers 429 with Retry-After, and nothing is kept under the Idempotency-Key.
      if (e instanceof WorkspacesRateLimited) throw e;
      // Refusals are not kept: the same call may work once what stands in its way is gone.
      if (e instanceof Forbidden) return { ...errorBody("forbidden", e.message === "Forbidden" ? "The key's creator may not create a Workspace." : e.message), keep: false };
      if (e instanceof Refused) return { ...errorBody("unprocessable", e.message), keep: false };
      throw e;
    }
  };
  return idempotentAnswer(await once(actor, idem, { endpoint: "create_workspace", ...input }, answer, { items: 1 }), "creation", null);
});
