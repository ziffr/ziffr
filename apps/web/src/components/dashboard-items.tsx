// One group of the Dashboards list (GLOSSARY: Dashboard, Main dashboard, Pinned Dashboard), as cards with a picture of
// the layout or as compact rows. Both say the same things about a dashboard. The page hands over only dashboards the
// person may open (the core decides), already worded.
import Link from "next/link";
import { Home } from "lucide-react";
import type { ThumbBlock } from "@ziffr/core/dashboard-thumbnail-geometry";
import { DashboardThumbnail } from "@/components/dashboard-thumbnail";
import { PinButton } from "@/components/pinned-dashboards";
import { KindIcon } from "@/app/content/kind";
import type { DashboardsView } from "@/lib/layout-cookie";

/** What the list says about one dashboard. */
export type DashboardItem = {
  id: number; name: string; intro: string;
  /** Whose it is and what the person may do with it. */
  who: string;
  widgetCount: number;
  /** The day of the provisional numbers it includes, already written; null without any. */
  provisionalAsOf: string | null;
  /** The person's Main dashboard. */
  main: boolean;
  pinned: boolean;
  /** The picture's tiles; unused in the list. */
  blocks: ThumbBlock[];
};

/** The dashboards of one group ("Mine" or "Shared with me"). */
export function DashboardItems({ view, items, demo }: { view: DashboardsView; items: DashboardItem[]; demo: boolean }) {
  const list = view === "list";
  return (
    <ul className={list ? "stock divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)]" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
      {items.map((d) => {
        const name = (
          <div className="flex items-start gap-2 font-medium">
            <KindIcon kind="dashboard" coloured />
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 [overflow-wrap:anywhere]">{d.name}{d.main && <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground"><Home aria-hidden className="size-3.5" /> Main dashboard</span>}</div>
          </div>
        );
        const facts = <div className="mt-1 text-xs text-muted-foreground">{d.who} · {d.widgetCount === 1 ? "1 widget" : `${d.widgetCount} widgets`}</div>;
        const provisional = d.provisionalAsOf && <div className="mt-1 text-xs" data-provisional>Includes provisional numbers, as of {d.provisionalAsOf}</div>;
        return (
          <li key={d.id} className="relative">
            {list ? (
              <Link href={`/dashboards/${d.id}`} className="block py-2.5 pr-16 pl-3 no-underline outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
                {name}
                <div className="pl-7">
                  {d.intro && <p className="truncate text-sm text-muted-foreground">{d.intro}</p>}
                  {facts}
                  {provisional}
                </div>
              </Link>
            ) : (
              <Link href={`/dashboards/${d.id}`} className="stock group flex h-full flex-col gap-3 rounded-[var(--radius-card)] p-3 no-underline transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-md">
                <DashboardThumbnail blocks={d.blocks} />
                <div className="min-w-0 flex-1 px-1 pr-11 pb-1">
                  {name}
                  {d.intro && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{d.intro}</p>}
                  {facts}
                  {provisional}
                </div>
              </Link>
            )}
            <PinButton compact dashboardId={d.id} name={d.name} pinned={d.pinned} demo={demo} className={list ? "absolute top-1/2 right-3 -translate-y-1/2 max-md:size-11 pointer-coarse:size-11" : "absolute right-4 bottom-3"} />
          </li>
        );
      })}
    </ul>
  );
}
