// What a Locked Kit holds (GLOSSARY: Starter Kit, Kit Trial). A Metric: no value, chart or setting, only the download of its
// values and the way to the kit, where it is removed or an Unlock Code is entered. A Dashboard or Deck: closed.
import Link from "next/link";
import { visibleDashboards, visibleDecks } from "@ziffr/core/access";
import { KIT_LOCKED, lockedKitThings } from "@ziffr/core/kit-lock";
import { LockedBoardDelete } from "@/components/locked-board-delete";
import { DetailPage, PageCard } from "@/components/page-templates";
import { buttonVariants } from "@/components/ui/button";

/** The page of a locked Metric. `mayExport` is false for a Guest, who takes their own values from their account. */
function LockedMetric({ name, slug, mayExport }: { name: string; slug: string; mayExport: boolean }) {
  return (
    <DetailPage title={name}>
      <PageCard title="Locked">
        <p className="mb-3 text-sm">{KIT_LOCKED}</p>
        <div className="flex flex-wrap gap-2">
          {mayExport && <a className={buttonVariants({ className: "min-h-11" })} href={`/metric-values?metric=${encodeURIComponent(slug)}`}>Export values</a>}
          <Link className={buttonVariants({ variant: "outline", className: "min-h-11" })} href="/settings/starter-kits">Starter Kits</Link>
        </div>
      </PageCard>
    </DetailPage>
  );
}

/** The locked page in place of a Metric's own when a Locked Kit holds it, else null. A Guest and the demo get no export here. */
export async function lockedMetricPage(actor: { workspaceId: string; role: string } | null, metric: { id: number; name: string }, slug: string, demo = false) {
  if (!actor || !(await lockedKitThings(actor.workspaceId)).metric.has(metric.id)) return null;
  return <LockedMetric name={metric.name} slug={slug} mayExport={actor.role !== "guest" && !demo} />;
}

/**
 * The closed page in place of every page of a Dashboard or Deck a Locked Kit holds, else null. It names nothing: the
 * person may not have been able to see it. Only its owner is told its name, with the way to delete it.
 */
export async function lockedBoardPage(actor: { workspaceId: string; personId: string }, kind: "dashboard" | "deck", id: number) {
  if (!(await lockedKitThings(actor.workspaceId))[kind].has(id)) return null;
  const visible = kind === "deck" ? visibleDecks : visibleDashboards;
  const own = (await visible(actor.workspaceId, actor.personId, undefined, false, true)).find((b) => b.id === id && b.role === "owner");
  return (
    <DetailPage title={kind === "deck" ? "Deck" : "Dashboard"}>
      <PageCard title="Locked">
        <p className="mb-3 text-sm">{KIT_LOCKED}</p>
        {own && <p className="mb-3 text-sm">{own.name}: you can still delete it.</p>}
        <div className="flex flex-wrap gap-2">
          <Link className={buttonVariants({ variant: "outline", className: "min-h-11" })} href="/settings/starter-kits">Starter Kits</Link>
          {own && <LockedBoardDelete kind={kind} id={id} name={own.name} />}
        </div>
      </PageCard>
    </DetailPage>
  );
}
