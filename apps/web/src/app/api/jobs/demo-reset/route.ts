// POST /api/jobs/demo-reset (ADR 0005, ADR 0016, GLOSSARY: Demo Mode, Demo Reset): seeds the demo again for a scheduler. Its
// made-up history is dated from the day it was seeded, so a public demo seeds it each night to keep its current period
// current; where visitors may change it (spec 0051) the scheduler calls it every 15 minutes and it resets only a changed or
// no longer young demo. Where the demo is not offered it is seeded all the same, closed to visitors, as the source of
// Practice Workspaces (spec 0063), except where only Showcases live. Only with the job secret (lib/jobs.ts); anyone else
// gets the same bare 404 as for any job. It answers only whether it reset.
import { resetDemoWorkspace } from "@ziffr/core/demo-reset";
import { demoChangesInEffect } from "@ziffr/core/demo-reset-decision";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { showcaseOnly } from "@ziffr/core/showcase-switch";
import { demoEnabled } from "@/lib/demo-mode";
import { jobAuthorized, jobNotFound } from "@/lib/jobs";

/** Seeds the demo workspace again; `reset` is false when it was seeded less than a minute ago or, where visitors may change the demo (spec 0051), when it is clean and young. */
export async function POST(req: Request) {
  if (!jobAuthorized(req)) return jobNotFound();
  const offered = await demoEnabled();
  if (!offered && showcaseOnly()) return jobNotFound();
  const visitorsMayChange = offered && demoChangesInEffect(await settingsInEffect());
  return Response.json({ reset: await resetDemoWorkspace({ onlyWhenNeeded: visitorsMayChange, openToVisitors: visitorsMayChange }) }, { headers: { "cache-control": "no-store" } });
}
