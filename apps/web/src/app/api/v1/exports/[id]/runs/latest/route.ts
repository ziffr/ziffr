// GET /api/v1/exports/{id}/runs/latest (spec 0132, ticket #3517; GLOSSARY: Export Run): the newest ready run.
import { apiLatestExportRun } from "@ziffr/core/api-exports";
import { json, keyRoute } from "@/lib/api";
import { ExportRunDetail } from "../../../../schemas";
import { runBody } from "../../../shape";

/** The newest run whose files are still there. */
export const GET = keyRoute<{ params: Promise<{ id: string }> }>("exports:read", async (actor, _req, ctx) =>
  json(ExportRunDetail.parse(runBody(await apiLatestExportRun(actor, (await ctx.params).id)))));
