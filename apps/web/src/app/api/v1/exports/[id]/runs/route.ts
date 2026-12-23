// GET /api/v1/exports/{id}/runs (spec 0132, ticket #3517; GLOSSARY: Scheduled Export, Export Run): the ready runs of the one
// Scheduled Export the key names. The core decides; every refusal is the same 404.
import { apiListExportRuns } from "@ziffr/core/api-exports";
import { json, keyRoute, query } from "@/lib/api";
import { ExportRunList, exportRunsQuery } from "../../../schemas";
import { runBody } from "../../shape";

/** The runs after `after`, oldest first. */
export const GET = keyRoute<{ params: Promise<{ id: string }> }>("exports:read", async (actor, req, ctx) => {
  const { after } = exportRunsQuery.parse(query(req));
  const runs = await apiListExportRuns(actor, (await ctx.params).id, after);
  return json(ExportRunList.parse({ items: runs.map(runBody) }));
});
