// Trial: counts a started Trial Workspace in the operator's own visitor statistics (a Plausible instance), so the
// conversion from the public demo to a trial can be read next to the page views there. Hosted Ziffr's setting
// (ZIFFR_STATS_URL, the instance's /api/event address): unset, which is every self-hosted Installation, nothing is sent.
// What is sent is only the event's name and this Installation's own address, never a person, a Workspace or an
// address of a visitor.
import { showcaseOnly } from "./showcase-switch";

/** Tells the statistics a trial was started. Never throws and never waits for long: counting must not cost anyone a Workspace. */
export async function countTrialStarted(): Promise<void> {
  const endpoint = process.env.ZIFFR_STATS_URL;
  const site = process.env.ZIFFR_SITE_URL;
  if (!endpoint || !site || showcaseOnly()) return;
  try {
    const domain = new URL(site).hostname;
    await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Ziffr-server" },
      body: JSON.stringify({ name: "Trial Started", url: `${new URL(site).origin}/trial-started`, domain }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // The statistics being down or the address wrong is nobody's problem here.
  }
}
