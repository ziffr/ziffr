// POST /api/jobs/workspace-keys (spec 0028, ticket #247; GLOSSARY: Workspace Key): gives every Workspace a key and seals
// the rows still in clear, a little at a time, for a scheduler to call every few minutes. Only with the job secret
// (lib/jobs.ts); anyone else gets a bare 404. It answers only counts, and `waiting: true` while the Installation has no
// ZIFFR_SECRETS_KEY.
import { reencryptionJob } from "@ziffr/core/workspace-key-job";
import { resealOrganisationModelKeys } from "@ziffr/core/organisation-model-key";
import { finishPendingGoalScrubs } from "@ziffr/core/goal-words-scrub";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

// A run stops by itself after 45 seconds and the next call goes on where it left off.
export const maxDuration = 60;

/** Runs one turn of the re-encryption job. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  const started = Date.now();
  const keys = await reencryptionJob({ seconds: 45 });
  // Also here, with or without a key: an erase for good of a Value Note whose stored Goal words were not all emptied is finished (counts only).
  const goalScrubs = await finishPendingGoalScrubs(20, { seconds: Math.max(1, 55 - (Date.now() - started) / 1000) }).catch(() => ({ finished: 0, failed: 1 }));
  // Organisation Model Keys are sealed with ZIFFR_SECRETS_KEY itself: sealed again here after a rotation, so an unused one survives removing the old key.
  const organisationKeys = await resealOrganisationModelKeys().catch(() => ({ checked: 0, unopenable: 1 }));
  return Response.json({ ...keys, goalScrubs, organisationKeys }, { headers: { "cache-control": "no-store" } });
}
