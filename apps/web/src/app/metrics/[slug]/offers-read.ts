// What the Settings tab of a Metric reads on its own: its Offers (GLOSSARY: Offer; spec 0088), Feeds, currency and Prompts. Server only; every read is the core's own and checks who asks.
import type { Actor } from "@ziffr/core/actor";
import { offersAreOn } from "@ziffr/core/accepts-offers";
import { listOfferTargets, listOffersOfMetric } from "@ziffr/core/offers";
import { showOfferAnonymousSwitch } from "@ziffr/ee-peer-standing";
import { feedChoices } from "@ziffr/core/feeds";
import { workspaceProfile } from "@ziffr/core/workspace-settings";
import { guestStandIns } from "@ziffr/core/fill-in-offer";
import { nextPromptWays } from "@ziffr/core/prompt-preview";

/** Offers are read only where the Settings tab is open outside the demo (the core returns nothing to anyone who may not see them). The anonymous-view switch of an Offer
 * shows only with the Portfolio grant, or where one is already on (so it can be turned off). */
export async function offersOfMetricPage(actor: Actor, metricId: number, read: boolean) {
  const offersOn = read ? await offersAreOn() : false;
  const offerList = read ? await listOffersOfMetric(actor, metricId) : [];
  const offerTargets = offersOn ? await listOfferTargets(actor, metricId) : [];
  const anonymousSwitch = await showOfferAnonymousSwitch(actor, offerList);
  return { offersOn, offerList, offerTargets, anonymousSwitch };
}

/** What only the Settings tab reads: the Feeds to choose from, the Workspace currency (the unit Edit details proposes for a money Metric, spec 0022), the stand-ins of Guests
 * and where each submitter's next Prompt goes. Empty on every other tab. */
export async function settingsReads(actor: Actor, metricId: number, on: boolean) {
  const [choices, profile, guestStandIn, promptWays] = await Promise.all([
    on ? feedChoices(actor) : ([] as { id: string; name: string }[]),
    on ? workspaceProfile(actor) : null,
    on ? guestStandIns(actor, metricId) : ({} as Record<string, string>),
    on ? nextPromptWays(actor, metricId) : {},
  ]);
  return { choices, profile, guestStandIn, promptWays };
}
