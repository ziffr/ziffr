// Server read of what the extra settings of a new Metric offer (GLOSSARY: Share, Group, Workflow, Offer, Dashboard,
// Feed). Only names and ids the acting person may already see go to the browser.
import { type Actor } from "@ziffr/core/actor";
import { ALLOWED_RANGE_ON_FOR_PEOPLE } from "@ziffr/core/allowed-range-view";
import { feedChoices } from "@ziffr/core/feeds";
import { listOfferTargetsForNew } from "@ziffr/core/offers";
import { getGroups, visibleDashboards } from "@/lib/access";
import { newMetricWorkflows } from "@ziffr/core/new-metric-settings";
import { getProfiles } from "@/lib/data";
import { SOURCES } from "@/sources";
import { teamsOffered } from "@ziffr/core/teams-api";
import { whatsAppPreviewOn } from "@ziffr/core/whatsapp-connection";
import type { ExtraChoices } from "./extra-settings";

/** The choices for `actor`, who is about to make a Metric. */
export async function extraChoices(actor: Actor): Promise<ExtraChoices> {
  const [people, groups, workflows, dashboards, offerTargets, feeds, teams] = await Promise.all([getProfiles(), getGroups(), newMetricWorkflows(actor), visibleDashboards(actor.personId), listOfferTargetsForNew(actor), feedChoices(actor), teamsOffered(actor.workspaceId)]);
  return {
    viewer: actor.personId,
    members: actor.role === "guest" ? [] : people.map((p) => ({ id: p.id, name: p.name, role: p.role })),
    groups: groups.map((g) => ({ id: g.id, name: g.name })),
    workflows,
    offerTargets,
    dashboards: dashboards.filter((d) => !d.archived_at && d.role !== "viewer").map((d) => ({ id: d.id, name: d.name })),
    feeds,
    allowedRange: ALLOWED_RANGE_ON_FOR_PEOPLE,
    // As on the other forms: a Source without a box is a preview, and a new Metric still takes it.
    sources: SOURCES.map((s) => ({ id: s.id, label: s.label, offered: (s.id !== "teams" || teams) && (s.id !== "whatsapp" || whatsAppPreviewOn()) })),
  };
}
