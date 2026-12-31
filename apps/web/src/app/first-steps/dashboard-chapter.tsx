// Reads what the chapter "Your first Dashboard" shows (spec 0151; GLOSSARY: First Steps, Dashboard): the person's own
// numbers only, and their values for the previews.
import type { Actor } from "@ziffr/core/actor";
import { firstDashboardMetrics } from "@ziffr/core/first-dashboard";
import { getCanvasData } from "@/lib/access";
import { DashboardStep } from "./dashboard-step";

/** The chapter, drawn for this person. */
export async function DashboardChapter({ actor, firstName, addUrl }: { actor: Actor; firstName: string; addUrl: string | null }) {
  const metrics = await firstDashboardMetrics(actor);
  const data = await getCanvasData(actor.personId, metrics.slice(0, 1));
  // Only the Metrics shown go to the browser.
  return <DashboardStep workspaceId={actor.workspaceId} firstName={firstName} metrics={metrics} addUrl={addUrl}
    data={{ ...data, metrics: data.metrics.filter((m) => metrics.includes(m.id)), actions: [], threads: [], groups: [] } as typeof data} />;
}
