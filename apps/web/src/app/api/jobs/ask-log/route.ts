// POST /api/jobs/ask-log (spec 0119, "Privacy"; GLOSSARY: Ask Ziffr): once a day deletes the questions of Ask Ziffr that are past their
// 30 days, and keeps the usage counts. Only with the job secret (lib/jobs.ts); anyone else gets a bare 404. It answers a count only.
import { purgeAskLog } from "@ziffr/core/ask-log-retention";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Deletes the old rows of the Ask Ziffr log. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  try {
    return Response.json({ deleted: await purgeAskLog() }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error(`Ask Ziffr log: ${e instanceof Error ? e.message : "it could not be cleared"} It is tried again tomorrow.`);
    return Response.json({ deleted: 0, failed: true }, { status: 500, headers: { "cache-control": "no-store" } });
  }
}
