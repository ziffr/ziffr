// POST /api/jobs/deliveries (spec 0004, ticket #71; spec 0007, ticket #103): sends the Deliveries that are waiting,
// by email and by Slack, for a scheduler (any cron) to call every few minutes. Only with the job secret
// (lib/jobs.ts). It answers only how many were sent, never what or to whom.
import { purgeExpiredHeldReplies } from "@ziffr/core/held-replies";
import { purgeExpiredKeptMessages } from "@ziffr/core/kept-messages";
import { setupReminderMailJob } from "@ziffr/core/onboarding-reminders";
import { runPracticeAnswers } from "@ziffr/core/practice-responsive";
import { sendAllWaiting } from "@ziffr/core/outbound";
import { healStaleSolutions } from "@ziffr/core/solutions";
import { trialSummaryJob } from "@ziffr/core/trial-summary";
import { finishExpiredUpdateRequests } from "@ziffr/core/update-request-notice";
import { welcomeMailJob } from "@ziffr/core/welcome-mail";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Sends what is waiting. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  // Made-up people of a Practice Workspace answer what they were asked, once their moment has passed.
  await runPracticeAnswers().catch((e) => console.error(`Nordwind Workspace answers: ${(e as Error).message}`));
  // Held replies whose link ran out (ticket #513) go with each run.
  await purgeExpiredHeldReplies();
  // As do Kept Messages older than 7 days (spec 0077).
  await purgeExpiredKeptMessages();
  // And the Welcome Email to people who just joined (ticket #2301), where it is on. Its trouble holds up nothing else.
  await welcomeMailJob().catch((e) => console.error(`Welcome emails: ${(e as Error).message}`));
  // And the two Setup Reminder emails (after 2 and 7 days) to people whose steps are not done, where it is on.
  await setupReminderMailJob().catch((e) => console.error(`Setup reminder emails: ${(e as Error).message}`));
  // Once a day, the Trial Summary to the Installation Admins, where it is on.
  await trialSummaryJob().catch((e) => console.error(`Trial summary: ${(e as Error).message}`));
  // And Kit Solution installs that stopped half way are removed.
  await healStaleSolutions().catch((e) => console.error(`Unfinished Starter Kits: ${(e as Error).message}`));
  // Tells the requester when an Update Request (spec 0149) ran out without every number.
  await finishExpiredUpdateRequests().catch((e) => console.error(`Update Requests: ${(e as Error).message}`));
  return Response.json(await sendAllWaiting(), { headers: { "cache-control": "no-store" } });
}
