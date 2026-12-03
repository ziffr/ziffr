// POST /api/v1/workflows/from-template (ticket #1730; GLOSSARY: Workflow Template, Workflow): a Workflow owned by the key's
// creator from a template (scope workflows:write). A template that asks for Approvers also needs workflows:people.
import { createWorkflowFromTemplateWithKey } from "@ziffr/core/api-workflows";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { ApiWorkflowDetail, CreateWorkflowFromTemplate } from "../../schemas";
import { refusedAs422 } from "../refusal";

/** Makes a Workflow from a template. 201 with it; 404 for a template that is not the Workspace's; 422 with the words when its Approvers are refused. */
export const POST = keyRoute("workflows:write", async (actor, req) => {
  const input = CreateWorkflowFromTemplate.parse(await jsonBody(req));
  return refusedAs422(async () => json(ApiWorkflowDetail.parse(await createWorkflowFromTemplateWithKey(actor, input)), 201));
});
