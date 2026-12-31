// What the clean slate's screens of First Steps are drawn from (spec 0067, 0093; GLOSSARY: First Steps, Metric Catalog),
// read and picked on the server. The suggestions follow the Owner's own Business Function and the Workspace's industry
// and segment; with none of them they are the general ones. Only the few suggested entries go to the browser, each with
// its name, sentence and how often, the two picks as saved (the Owner's own and their Workspace's) and a yes or no on
// whether About you still asks for the company.
import type { Actor } from "@ziffr/core/actor";
import { myBusinessFunction } from "@ziffr/core/business-function";
import { companyNameOpen } from "@ziffr/core/onboarding";
import { firstStepsMetric } from "@ziffr/core/first-steps-metric";
import { metricCatalog } from "@ziffr/core/page-data";
import type { CatalogMetric } from "@ziffr/core/types";
import { workspaceProfile } from "@ziffr/core/workspace-settings";
import { HOW_OFTEN, suggestMetrics, type Suggestion } from "@/lib/metric-suggestions";
import type { FirstStepsClean, FirstStepsOffer } from "./screens/types";

/** How many suggestions First Steps offers. */
const OFFERED = 5;

const offer = ({ entry, line }: Suggestion): FirstStepsOffer => ({ id: entry.id, name: entry.name, line, often: HOW_OFTEN[entry.period], monthly: entry.period === "month" });

/** The first Metric's name, if there is one, the suggestions, the picks and whether the company is still to be named, for the Workspace's Owner. */
export async function cleanSlate(actor: Actor): Promise<FirstStepsClean> {
  const [metric, catalog, area, profile, askCompany] = await Promise.all([firstStepsMetric(actor), metricCatalog(actor), myBusinessFunction(actor), workspaceProfile(actor), companyNameOpen(actor)]);
  const items = catalog as unknown as CatalogMetric[];
  const offers = suggestMetrics(items, { function: area, industry: profile.industry, segment: profile.segment, team: true }, OFFERED);
  return { metricName: metric?.name ?? null, offers: offers.map(offer), area, industry: profile.industry, askCompany };
}
