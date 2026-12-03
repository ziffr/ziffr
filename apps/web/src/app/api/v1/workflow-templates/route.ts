// GET /api/v1/workflow-templates (ticket #1730; GLOSSARY: Workflow Template): the team's templates by id and name, so a key can
// pick one for POST /workflows/from-template. A template names no person, so nothing more than its words and counts is sent.
import { listWorkflowTemplatesWithKey } from "@ziffr/core/api-workflows";
import { json, keyRoute } from "@/lib/api";
import { WorkflowTemplateList } from "../schemas";

/** Lists the Workflow Templates. */
export const GET = keyRoute("metrics:read", async (actor) => json(WorkflowTemplateList.parse({ items: await listWorkflowTemplatesWithKey(actor) })));
