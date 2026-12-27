/** The job that works out the stored sums of Hierarchies (GLOSSARY: Hierarchy; spec 0131), called by the clock every
 * few seconds. Nothing marked: one query and done. */
import { runHierarchySums, tellCompleteLeads } from "@ziffr/ee-hierarchies";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

// A run starts no new figure after 40 seconds; the next call takes up the rest.
export const maxDuration = 60;

/** Works out what changed. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  const sums = await runHierarchySums();
  return Response.json({ ...sums, told: await tellCompleteLeads() }, { headers: { "cache-control": "no-store" } });
}
