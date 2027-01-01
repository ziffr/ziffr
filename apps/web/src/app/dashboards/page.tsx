// The dashboards list (spec 0010, ticket #146; GLOSSARY: Dashboard): every dashboard the person may open, theirs
// first, then those shared with them, and which one is their Main dashboard, as cards or as a compact list (as this browser last
// chose, dashboard-view-switch.tsx). The core decides what is listed. Entering
// Dashboards opens the Main dashboard when the person chose one they may still open (spec 0080); `?all=1` is the list.
import Link from "next/link";
import { redirect } from "next/navigation";
import { LayoutDashboard, Images } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getNumberStyle, getProfileMap } from "@/lib/data";
import { currentActor } from "@/lib/viewer";
import { chosenHomeIdOnce, githubNoticeOnce, pinnedDashboardsOnce, switchableDashboardsOnce } from "@/lib/request-reads";
import { GithubNumbersNotice } from "@/components/github-numbers-notice";
import { isDemo } from "@/lib/auth";
import { can } from "@ziffr/core/actor";
import { PageHeader } from "@/components/page-header";
import type { DashboardAccess } from "@/lib/access";
import { dashboardTemplateChoices } from "@ziffr/core/dashboard-templates";
import { NewDashboardButton } from "@/components/new-dashboard-dialog";
import { DashboardItems } from "@/components/dashboard-items";
import { DashboardViewSwitch } from "@/components/dashboard-view-switch";
import { dashboardsView } from "@/lib/dashboards-view";
import { asOfDay } from "@ziffr/core/provisional-words";
import { dashboardLayouts } from "@ziffr/core/dashboard-layouts";

export default async function DashboardsPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const actor = await currentActor();
  const { all } = await searchParams;
  // Entering Dashboards opens the Main dashboard: decide that first, with only the two reads it needs, so the redirect
  // does not wait for the templates, people and pins the list below would draw.
  const [dashboards, chosen] = await Promise.all([switchableDashboardsOnce(actor), chosenHomeIdOnce(actor)]);
  // Only a dashboard the person chose and may still open: the list is what opens without one. The core's list holds only what they may open.
  // Archived Dashboards are not listed; they still open by address.
  const open = dashboards.filter((d) => !d.archived_at);
  const home = open.find((d) => d.id === chosen) ?? null;
  if (home && !all) redirect(`/dashboards/${home.id}`);
  // One extra read for every card's wireframe and widget count, only for the dashboards listed (the ones the person may open).
  const [people, choices, numberStyle, demo, pinnedList, layouts, github] = await Promise.all([getProfileMap(), dashboardTemplateChoices(actor), getNumberStyle(), isDemo(), pinnedDashboardsOnce(actor), dashboardLayouts(actor, dashboards.map((d) => d.id), dashboards), githubNoticeOnce(actor)]);
  const view = await dashboardsView();
  const pinned = new Set(pinnedList.map((d) => d.id));
  const mine = open.filter((d) => d.role === "owner");
  const shared = open.filter((d) => d.role !== "owner");
  const items = (list: DashboardAccess[]) => (
    <DashboardItems
      view={view}
      demo={demo}
      items={list.map((d) => {
        const layout = layouts.get(d.id);
        return {
          id: d.id,
          name: d.name,
          intro: d.intro.trim(),
          who: d.role === "owner" ? "Yours" : `From ${people[d.owner_id]?.name ?? "someone"}, you ${d.role === "editor" ? "can edit it" : "can look at it"}`,
          widgetCount: layout?.widgetCount ?? 0,
          provisionalAsOf: layout?.provisionalAsOf ? asOfDay(layout.provisionalAsOf) : null,
          main: d.id === home?.id,
          pinned: pinned.has(d.id),
          // The picture's geometry goes to the browser only where a card draws it.
          blocks: view === "cards" ? (layout?.blocks ?? []) : [],
        };
      })}
    />
  );
  return (
    <>
      {/* One primary action: the window offers empty, a template or a Pack; the Gallery is linked below the list. */}
      <PageHeader title="Dashboards">
        {open.length > 0 && <DashboardViewSwitch view={view} />}
        {can(actor, "create") && (
          <NewDashboardButton templates={choices.templates} metrics={choices.metrics} tags={choices.tags} numberStyle={numberStyle} />
        )}
      </PageHeader>
      {github && <GithubNumbersNotice notice={github} />}
      {!open.length ? (
        <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-10 text-center">
          <LayoutDashboard aria-hidden className="mx-auto mb-3 size-7 text-muted-foreground" />
          <p className="font-medium">{can(actor, "create") ? "No dashboards yet" : "Nothing has been shared with you yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{can(actor, "create") ? "Dashboards show numbers side by side. Start from a Starter Kit or build one, or ask a colleague to share theirs with you." : "Ask whoever invited you."}</p>
          <div className="mt-4 flex justify-center"><Link href="/gallery" className={buttonVariants({ variant: "outline", className: "max-sm:min-h-11" })}><Images aria-hidden /> Browse the Gallery</Link></div>
        </div>
      ) : (
        <div className="space-y-8">
          {mine.length > 0 && <section><h2 className="mb-3 text-sm font-medium text-muted-foreground">Mine</h2>{items(mine)}</section>}
          {shared.length > 0 && <section><h2 className="mb-3 text-sm font-medium text-muted-foreground">Shared with me</h2>{items(shared)}</section>}
        </div>
      )}
      {dashboards.length > 0 && <div className="mt-8 flex justify-center"><Link href="/gallery" className={buttonVariants({ variant: "outline", className: "max-sm:min-h-11" })}><Images aria-hidden /> Browse the Gallery</Link></div>}
    </>
  );
}
