// The panel beside the sign-in form (GLOSSARY: Installation, Ziffr Cloud): example screens of Ziffr, on hosted Ziffr
// only. The signal is the one the legal links and trials use (a Ziffr Cloud key), nothing new and nothing about the
// host name. A self-hosted Installation and the demo keep the plain page; the Admin Address has a panel of its own words.
import { hostedByCloud } from "@ziffr/core/installation-days";

/** Whether this sign-in page shows the panel. `demoOnly` is a public demo, `demoVisit` a visit that is in the demo now
 * (the app is drawn around the page then). Installation-wide: it reads no data of anyone. */
export function showSignInPanel(at: { demoOnly: boolean; demoVisit: boolean; adminAddress: boolean }, env: Record<string, string | undefined> = process.env): boolean {
  return !at.demoOnly && !at.demoVisit && !at.adminAddress && hostedByCloud(env);
}
