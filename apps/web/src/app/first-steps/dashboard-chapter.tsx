// Reads what the chapter "Your first Dashboard" shows (spec 0151; GLOSSARY: First Steps, Dashboard): the person's own
// numbers only, and their values for the previews.
import type { Actor } from "@ziffr/core/actor";
import { firstDashboardMetrics } from "@ziffr/core/first-dashboard";
import { recordingOffer } from "@ziffr/core/record-own-value";
import { getCanvasData } from "@/lib/access";
import { DashboardStep } from "./dashboard-step";

/** The chapter, drawn for this person. */
export async function DashboardChapter({ actor, firstName, addUrl }: { actor: Actor; firstName: string; addUrl: string | null }) {
  const metrics = await firstDashboardMetrics(actor);
  const [data, offer] = await Promise.all([
    getCanvasData(actor.personId, metrics.slice(0, 1)),
    metrics.length ? recordingOffer(actor, metrics[0]) : null,
  ]);
  // The past periods that still hold nothing, newest four, then in the order a spreadsheet lists them.
  const earlier = offer ? offer.periods.filter((p) => p.start < offer.current && p.has === null).slice(0, 4).reverse().map((p) => ({ start: p.start, label: p.label })) : [];
  // Only the Metrics shown go to the browser.
  return <DashboardStep workspaceId={actor.workspaceId} firstName={firstName} metrics={metrics} addUrl={addUrl} earlier={earlier}
    data={{ ...data, metrics: data.metrics.filter((m) => metrics.includes(m.id)), actions: [], threads: [], groups: [] } as typeof data} />;
}
