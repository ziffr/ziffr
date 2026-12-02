// The dashboards list (spec 0010, ticket #146; GLOSSARY: Dashboard): every dashboard the person may open, theirs
// first, then those shared with them, and which one is their Main dashboard. The core decides what is listed. Entering
// Dashboards opens the Main dashboard when the person chose one they may still open (spec 0080); `?all=1` is the list.
import Link from "next/link";
import { redirect } from "next/navigation";
import { DashboardFromPack } from "@/components/dashboard-from-pack";
import { Home, LayoutDashboard } from "lucide-react";
import { getNumberStyle, getProfileMap } from "@/lib/data";
import { currentActor } from "@/lib/viewer";
import { chosenHomeIdOnce, pinnedDashboardsOnce, switchableDashboardsOnce } from "@/lib/request-reads";
import { isDemo } from "@/lib/auth";
import { PinButton } from "@/components/pinned-dashboards";
import { can } from "@ziffr/core/actor";
import { newDashboard } from "@/app/home-actions";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DashboardAccess } from "@/lib/access";
import { dashboardTemplateChoices } from "@ziffr/core/dashboard-templates";
import { NewDashboardButton } from "@/components/new-dashboard-dialog";
import { AnsweredForm } from "@/components/answered-form";

export default async function DashboardsPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const actor = await currentActor();
  const { all } = await searchParams;
  // Entering Dashboards opens the Main dashboard: decide that first, with only the two reads it needs, so the redirect
  // does not wait for the templates, people and pins the list below would draw.
  const [dashboards, chosen] = await Promise.all([switchableDashboardsOnce(actor), chosenHomeIdOnce(actor)]);
  // Only a dashboard the person chose and may still open: the list is what opens without one. The core's list holds only what they may open.
  const home = dashboards.find((d) => d.id === chosen) ?? null;
  if (home && !all) redirect(`/dashboards/${home.id}`);
  const [people, choices, numberStyle, demo, pinnedList] = await Promise.all([getProfileMap(), dashboardTemplateChoices(actor), getNumberStyle(), isDemo(), pinnedDashboardsOnce(actor)]);
  const pinned = new Set(pinnedList.map((d) => d.id));
  const mine = dashboards.filter((d) => d.role === "owner");
  const shared = dashboards.filter((d) => d.role !== "owner");
  const card = (d: DashboardAccess) => (
    <li key={d.id} className="relative">
      <Link href={`/dashboards/${d.id}`} className="stock flex items-start gap-3 rounded-[var(--radius-card)] p-4 pr-12 no-underline transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-md">
        <LayoutDashboard aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 font-medium">{d.name}{d.id === home?.id && <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground"><Home aria-hidden className="size-3.5" /> Main dashboard</span>}</div>
          <div className="text-xs text-muted-foreground">{d.role === "owner" ? "Yours" : `From ${people[d.owner_id]?.name ?? "someone"}, you ${d.role === "editor" ? "can edit it" : "can look at it"}`}</div>
        </div>
      </Link>
      <PinButton compact dashboardId={d.id} name={d.name} pinned={pinned.has(d.id)} demo={demo} className="absolute top-3 right-3" />
    </li>
  );
  return (
    <>
      <PageHeader title="Dashboards" sub="Watch your numbers as they come in. Dashboards opens on your Main dashboard; choose it from a dashboard’s ⋯ menu, Set as main dashboard.">
        {can(actor, "create") && (
          <AnsweredForm action={newDashboard} className="flex gap-2 max-md:w-full">
            <Input name="name" required maxLength={120} placeholder="Dashboard name" aria-label="Name of the new dashboard" className="min-w-0 flex-1 md:w-60 md:flex-none" />
            <Button type="submit">New dashboard</Button>
          </AnsweredForm>
        )}
        {can(actor, "create") && (
          <NewDashboardButton templates={choices.templates} metrics={choices.metrics} tags={choices.tags} numberStyle={numberStyle} startWith="template" label="From a template…" variant="outline" />
        )}
        <DashboardFromPack />
        <Link href="/gallery" className={buttonVariants({ variant: "outline" })}>Gallery</Link>
      </PageHeader>
      {!dashboards.length ? (
        <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-10 text-center">
          <LayoutDashboard aria-hidden className="mx-auto mb-3 size-7 text-muted-foreground" />
          <p className="font-medium">{can(actor, "create") ? "No dashboards yet" : "Nothing has been shared with you yet"}</p>
          <p className="mt-1 text-sm text-muted-foreground">{can(actor, "create") ? "Dashboards show numbers side by side. Start from a Pack or build one, or ask a colleague to share theirs with you." : "Ask whoever invited you."}</p>
        </div>
      ) : (
        <div className="space-y-8">
          {mine.length > 0 && <section><h2 className="mb-3 text-sm font-medium text-muted-foreground">Mine</h2><ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{mine.map(card)}</ul></section>}
          {shared.length > 0 && <section><h2 className="mb-3 text-sm font-medium text-muted-foreground">Shared with me</h2><ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{shared.map(card)}</ul></section>}
        </div>
      )}
    </>
  );
}
