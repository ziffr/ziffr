"use server";
// A Metric's quick look (GLOSSARY: Quick look): a thin call into the core (@ziffr/core/quick-look and quick-look-timeline), which reads it only
// for a Metric the person sees and sends only what the panel draws.
import { dashboardStatus } from "@ziffr/core/dashboard-status";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { metricQuickLook as coreMetricQuickLook } from "@ziffr/core/quick-look";
import { quickLookTimeline as coreQuickLookTimeline } from "@ziffr/core/quick-look-timeline";

/** The quick look of the Metric with this slug, or a refusal in words when the person may not see it. */
export async function metricQuickLook(slug: string) {
  return attempt(async () => coreMetricQuickLook(await currentActor(), String(slug ?? "")));
}

/** The Timeline of the Metric with this slug, or the periods before `before`; read when the panel opens, not with the page. */
export async function quickLookTimeline(slug: string, before: string | null = null) {
  return attempt(async () => coreQuickLookTimeline(await currentActor(), String(slug ?? ""), before === null ? null : String(before)));
}

/** The status list of a Dashboard for the current person; refused where the Dashboard is not theirs to open. */
export async function dashboardStatusList(dashboardId: number) {
  return attempt(async () => dashboardStatus(await currentActor(), Number(dashboardId)));
}
