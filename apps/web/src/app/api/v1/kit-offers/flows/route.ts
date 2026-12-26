// GET and POST /api/v1/kit-offers/flows (spec 0005; GLOSSARY: Partner Kit, Kit Offer, Access Key). For the release job of a
// repository that offered a kit with flows: GET says whether its offer was accepted, with the accepted flows' hashes and what was
// installed; POST reports what the job did. The job installs into the client's n8n with a key Ziffr never sees.
import { keyKitFlows, reportKitFlows } from "@ziffr/ee-partner-kits";
import { json, jsonBody, sensitiveRoute } from "@/lib/api";
import { KitFlowState, ReportKitFlows } from "../../schemas";

/** The state of this key's offer of the kit version named in the query (pack, version). */
export const GET = sensitiveRoute("kits:offer", async (actor, req) => {
  const query = new URL(req.url).searchParams;
  return json(KitFlowState.parse(await keyKitFlows(actor, { pack: query.get("pack"), version: query.get("version") })));
});

/** Keeps what the job reports: per flow its result, and for an installed one the workflow's id and hash. */
export const POST = sensitiveRoute("kits:offer", async (actor, req) => {
  await reportKitFlows(actor, ReportKitFlows.parse(await jsonBody(req, 64 * 1024)));
  return json({ ok: true });
});
