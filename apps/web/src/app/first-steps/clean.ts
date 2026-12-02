// What the clean slate's screens of First Steps are drawn from (spec 0067; GLOSSARY: First Steps, Metric Catalog),
// read and picked on the server. The suggestions for a team follow the Owner's own Business Function and the
// Workspace's industry and segment, when an earlier run or the Profile holds them (First Steps no longer asks); those for
// someone alone are the general ones. Only the few suggested entries go there, each with its name, sentence and how often.
import type { Actor } from "@ziffr/core/actor";
import { myBusinessFunction } from "@ziffr/core/business-function";
import { firstStepsMetric } from "@ziffr/core/first-steps-metric";
import type { FirstStepsAnswers } from "@ziffr/core/first-steps-screens";
import { metricCatalog } from "@ziffr/core/page-data";
import type { CatalogMetric } from "@ziffr/core/types";
import { workspaceProfile } from "@ziffr/core/workspace-settings";
import { HOW_OFTEN, suggestForTopic, suggestMetrics, type Suggestion } from "@/lib/metric-suggestions";
import type { FirstStepsClean, FirstStepsOffer } from "./screens/types";

/** How many suggestions First Steps offers a team. */
const OFFERED = 5;

const offer = ({ entry, line }: Suggestion): FirstStepsOffer => ({ id: entry.id, name: entry.name, line, often: HOW_OFTEN[entry.period], monthly: entry.period === "month" });

/** The first Metric's name, if there is one, and the suggestions, for the Workspace's Owner. */
export async function cleanSlate(actor: Actor, answers: FirstStepsAnswers): Promise<FirstStepsClean> {
  const [metric, catalog, role, profile] = await Promise.all([firstStepsMetric(actor), metricCatalog(actor), myBusinessFunction(actor), workspaceProfile(actor)]);
  const items = catalog as unknown as CatalogMetric[];
  const offers = answers.who === "me"
    ? suggestForTopic(items, "other")
    : suggestMetrics(items, { function: role, industry: profile.industry, segment: profile.segment, team: true }, OFFERED);
  return { metricName: metric?.name ?? null, offers: offers.map(offer) };
}
